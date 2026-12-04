import { useCallback, useEffect, useRef, useState } from 'react'
import { Network } from '@provablehq/aleo-types'
import { WalletReadyState } from '@provablehq/aleo-wallet-standard'
import { shieldEnabled } from './creation'
import { connectShield, handleShieldLock, shieldSession, wallet } from './shield'

const reconnectKey = 'zk-scotlandyard:shield:testnet'
function remember(connected: boolean) {
  try {
    if (connected) localStorage.setItem(reconnectKey, '1')
    else localStorage.removeItem(reconnectKey)
  } catch { /* The connection still works when storage is disabled. */ }
}

export function useShield() {
  const [identity, setIdentity] = useState({ address: '', session: 0 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unlockNotice, setUnlockNotice] = useState(false)
  const wanted = useRef(false)
  const authorizing = useRef(false)
  const revision = useRef(0)

  const clearIdentity = useCallback(() => {
    revision.current++
    setIdentity(previous => previous.address ? { address: '', session: previous.session + 1 } : previous)
  }, [])

  const authorize = useCallback(async () => {
    if (authorizing.current || !wanted.current) return
    authorizing.current = true
    setBusy(true)
    setError('')
    try {
      while (wanted.current) {
        const started = revision.current
        try {
          const account = await connectShield()
          if (started !== revision.current) continue
          setIdentity(previous => ({ ...previous, address: account.address }))
          setUnlockNotice(false)
          remember(true)
        } catch (cause) {
          if (started !== revision.current) continue
          wanted.current = false
          if (!handleShieldLock(cause)) {
            remember(false)
            setUnlockNotice(false)
            setError(cause instanceof Error ? cause.message : 'Shield connection failed.')
          }
        }
        break
      }
    } finally {
      authorizing.current = false
      setBusy(false)
    }
  }, [])

  const reconnect = useCallback(() => {
    wanted.current = true
    return authorize()
  }, [authorize])

  useEffect(() => {
    if (!shieldEnabled) return
    try { wanted.current = localStorage.getItem(reconnectKey) === '1' } catch { /* Storage is optional. */ }
    const restore = (state: WalletReadyState) => {
      if (state === WalletReadyState.INSTALLED && wanted.current) void authorize()
    }
    const changed = () => {
      if (!wanted.current) return
      clearIdentity()
      // The adapter invalidates its account and emits an event without an address.
      queueMicrotask(() => void authorize())
    }
    const disconnected = () => {
      wanted.current = false
      clearIdentity()
      remember(false)
      setUnlockNotice(false)
      setError('')
    }
    const networkChanged = (network: Network) => {
      if (network !== Network.TESTNET && wanted.current) {
        disconnected()
        setError('Switch Shield to testnet and reconnect to play.')
      }
    }
    const locked = () => {
      wanted.current = false
      clearIdentity()
      setError('')
      setUnlockNotice(true)
    }
    wallet.on('readyStateChange', restore)
    wallet.on('accountChange', changed)
    wallet.on('disconnect', disconnected)
    wallet.on('networkChange', networkChanged)
    shieldSession.addEventListener('locked', locked)
    restore(wallet.readyState)
    return () => {
      wallet.off('readyStateChange', restore)
      wallet.off('accountChange', changed)
      wallet.off('disconnect', disconnected)
      wallet.off('networkChange', networkChanged)
      shieldSession.removeEventListener('locked', locked)
      wanted.current = false
      revision.current++
    }
  }, [authorize, clearIdentity])

  useEffect(() => {
    if (!unlockNotice) return
    const returned = () => { void reconnect() }
    window.addEventListener('focus', returned, { once: true })
    return () => window.removeEventListener('focus', returned)
  }, [unlockNotice, reconnect])

  async function disconnect() {
    if (busy) return
    wanted.current = false
    clearIdentity()
    remember(false)
    setBusy(true)
    setError('')
    try {
      await wallet.disconnect()
    } catch (cause) {
      if (!handleShieldLock(cause)) setError(cause instanceof Error ? cause.message : 'Shield disconnect failed.')
    } finally {
      setBusy(false)
    }
  }

  return { ...identity, busy, error, unlockNotice, dismissUnlockNotice: () => setUnlockNotice(false), reconnect, disconnect }
}
