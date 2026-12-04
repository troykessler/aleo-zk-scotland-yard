import { createGameQueries, type CreationPreview } from './games'

export const testnet = 'https://api.explorer.provable.com/v1/testnet'
export const localNode = 'http://127.0.0.1:3030/testnet'
export const endpoint = (import.meta.env.VITE_ALEO_ENDPOINT || testnet).replace(/\/+$/, '')
export const programId = import.meta.env.VITE_ALEO_PROGRAM_ID || 'scotlandyard.aleo'
export const shieldEnabled = endpoint === testnet
export const api = createGameQueries({ endpoint, programId })

// A labeled, non-submittable example for when the node is unavailable.
// detective_start_positions(0u64) from the checked-in Leo contract.
export const firstSetup: CreationPreview = {
  id: '0', starts: [13, 26, 29, 34, 50, 53, 91, 94, 103, 112, 117, 132, 138, 141, 155, 174, 197, 198],
  detectives: [132, 155, 13, 112],
}

export function validOpponent(address: string, maker: string) {
  return /^aleo1[023456789acdefghjklmnpqrstuvwxyz]{58}$/.test(address) && address !== maker
}
