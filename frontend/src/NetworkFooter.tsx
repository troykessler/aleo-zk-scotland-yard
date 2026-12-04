import { useEffect, useState } from 'react'
import { endpoint, localNode, programId, testnet } from './aleo/creation'

export function NetworkFooter() {
  const [block, setBlock] = useState<number | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function readHeight() {
      try {
        const response = await fetch(endpoint + '/block/height/latest', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        })
        if (!response.ok) throw new Error()
        const height = await response.json()
        if (!Number.isSafeInteger(height) || height < 0) throw new Error()
        if (controller.signal.aborted) return
        setBlock(height)
        setUnavailable(false)
      } catch {
        if (controller.signal.aborted) return
        setUnavailable(true)
      }
      timer = setTimeout(readHeight, 30000)
    }
    void readHeight()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [])

  const publicTestnet = endpoint === testnet
  return <footer className="network-footer">
    <div className="network-strip">
      <strong><i className={unavailable || block === null ? '' : 'online'}/>{publicTestnet ? 'Aleo testnet' : endpoint === localNode ? 'Local Aleo node' : 'Custom Aleo node'}</strong>
      <span>{unavailable ? 'Node unavailable' : block === null ? 'Checking node…' : 'Block ' + block.toLocaleString()}</span>
      {publicTestnet ? <a href={'https://testnet.explorer.provable.com/program/' + encodeURIComponent(programId)} target="_blank" rel="noreferrer">{programId} ↗</a> : <span>{programId}</span>}
      <span className="node-endpoint">{endpoint}</span>
    </div>
    <div className="map-credit">Station positions from <a href="https://github.com/AlexElvers/scotland-yard-data">frog32 and Alex Elvers</a></div>
  </footer>
}
