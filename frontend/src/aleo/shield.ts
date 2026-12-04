import { Network, type RecordEnvelope } from '@provablehq/aleo-types'
import { ShieldWalletAdapter } from '@provablehq/aleo-wallet-adapter-shield'
import { WalletDecryptPermission } from '@provablehq/aleo-wallet-standard'
import { api, programId, shieldEnabled } from './creation'
import { steps } from './moves'
import { londonMapId, type Game } from './games'

export const wallet = new ShieldWalletAdapter({ remote: false, appName: 'Scotland Yard' })

// The injected provider owns its password prompt. Some versions reject a
// locked request immediately, including requests made by a connected account.
export const shieldSession = new EventTarget()
export function handleShieldLock(error: unknown, requester?: string) {
  const message = error instanceof Error ? error.name + ' ' + error.message : String(error)
  if (!/\bNotUnlocked\b|\bUnlock Shield\b/i.test(message)) return false
  // A request from a previous account can finish after the wallet switches.
  if (!requester || wallet.account?.address === requester) shieldSession.dispatchEvent(new Event('locked'))
  return true
}

export async function connectShield() {
  if (!shieldEnabled) throw new Error('Shield requires the public testnet.')
  return wallet.connect(Network.TESTNET, WalletDecryptPermission.UponRequest, [programId], {
    recordAccess: { level: 'byProgram', programs: [{ program: programId,
      records: [{ recordname: 'MisterXTrace', fields: [{ name: 'game_id' }, { name: 'position_trace' }] }],
    }] },
  })
}

export function createWithShield(maker: string, id: string, station: number, opponent: string) {
  if (!shieldEnabled || wallet.account?.address !== maker || wallet.network !== Network.TESTNET) {
    throw new Error('Reconnect the Mr. X account in Shield on testnet.')
  }
  return wallet.executeTransaction({
    program: programId, function: 'create_game', privateFee: false,
    inputs: [id + 'u64', station + 'u8', londonMapId + 'u64', opponent],
  })
}

export async function readTrace(game: Game) {
  const owner = game.misterx.addr
  requireAccount(owner)
  const records = await wallet.requestRecords(programId, true, 'unspent')
  requireAccount(owner)
  for (const raw of records) {
    if (!raw || typeof raw !== 'object') continue
    const record = raw as RecordEnvelope
    if ((record.programName && record.programName !== programId) || (record.recordName && record.recordName !== 'MisterXTrace')) continue
    const literal = record.recordPlaintext ?? record.plaintext
    const fields = record.recordView?.fields
    if (!fields && (typeof literal !== 'string' || /\bowner:\s*(aleo1[a-z0-9]+)/.exec(literal)?.[1] !== owner)) continue
    const id = fields?.game_id ?? /\bgame_id:\s*(\d+u64)/.exec(String(literal))?.[1]
    const positions = fields?.position_trace ?? /\bposition_trace:\s*(\[[^\]]+\])/.exec(String(literal))?.[1]
    if (id?.replace(/\.private$/, '') !== game.id + 'u64' || typeof positions !== 'string') continue
    const clean = positions.replace(/\.private\b/g, '').trim()
    if (!/^\[\s*\d+u8(?:\s*,\s*\d+u8){24}\s*\]$/.test(clean)) continue
    const trace = Array.from(clean.matchAll(/(\d+)u8/g), m => Number(m[1]))
    const index = steps(game.misterx)
    if (trace.every((n, i) => (i <= index ? n >= 1 && n <= 199 : n === 0) &&
        (!game.misterx.position_trace[i] || game.misterx.position_trace[i] === n))) {
      return { station: trace[index], uid: record.uid }
    }
  }
  throw new Error('Shield has no current trace for this game. Check wallet sync and record permissions, then try again.')
}

function requireAccount(address: string) {
  if (!shieldEnabled || wallet.account?.address !== address || wallet.network !== Network.TESTNET)
    throw new Error('Reconnect the player’s testnet account in Shield.')
}

export async function submitTurn(game: Game, moves: string[], double: boolean, uid?: string) {
  const fresh = await api.getGame(game.id, AbortSignal.timeout(12000))
  if (!fresh || fresh.status !== 'ongoing' || fresh.map_id !== londonMapId || fresh.plaintext !== game.plaintext)
    throw new Error('The board changed. Review the current turn before submitting.')
  const x = fresh.turn === 'misterx'
  requireAccount(x ? fresh.misterx.addr : fresh.detectives[0].addr)
  const id = game.id + 'u64'
  const moveArray = '[' + moves.join(', ') + ']'
  return wallet.executeTransaction({
    program: programId, function: x ? 'move_misterx' : 'move_detectives', privateFee: false,
    inputs: x ? [id, fresh.plaintext, { type: 'record', program: programId, recordname: 'MisterXTrace',
      ...(uid ? { uid } : { filters: { game_id: { eq: id } } }) }, moveArray, String(double)] : [id, fresh.plaintext, moveArray],
  })
}
