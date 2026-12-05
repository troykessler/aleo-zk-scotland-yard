import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Board, useMapCamera } from './map/Board'
import { MapToolbar, type MapTool } from './map/MapToolbar'
import { CreateGamePanel, useGameSetup } from './CreateGame'
import { useShield } from './aleo/useShield'
import { shieldEnabled } from './aleo/creation'
import { GameList, GamePage } from './Games'
import { NetworkFooter } from './NetworkFooter'
import './style.css'

function Brand({ connection, games, disabled }: { connection: ReturnType<typeof useShield>; games: boolean; disabled: boolean }) {
  const { address, busy } = connection
  return <header className="topbar"><div className="topbar-inner">
    <a className="brand" href="/" aria-label="ZK Scotland Yard home"><img src="/favicon.svg" width="40" height="40" alt=""/>
      <span><b className="zk-prefix">ZK</b> Scotland <em>Yard</em></span></a>
    <nav aria-label="Game navigation"><a href="/" aria-current={games ? undefined : 'page'}>New game</a>
      <a href="/games" aria-current={games ? 'page' : undefined}>Games</a></nav>
    <div className="wallet-area">
      {shieldEnabled && <button className="wallet-control" disabled={disabled}
        title={address ? 'Disconnect Shield (' + address + ')' : undefined}
        aria-label={address ? 'Disconnect Shield wallet ' + address : undefined}
        onClick={() => void (address ? connection.disconnect() : connection.reconnect())}>
        {busy ? 'Waiting for Shield…' : address ? <>
          <span className="wallet-address">{address.slice(0, 9)}…{address.slice(-6)}</span>
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4H4v16h5m5-13 5 5-5 5m-6-5h11"/></svg>
        </> : 'Connect Shield'}
      </button>}
    </div>
  </div></header>
}

function GameApp({ connection }: { connection: ReturnType<typeof useShield> }) {
  const [path, setPath] = useState(window.location.pathname)
  const gameRoute = /^\/games(?:\/(0|[1-9]\d{0,19}))?\/?$/.exec(path)
  useEffect(() => {
    const changed = () => {
      if (window.location.pathname === '/preview') history.replaceState(null, '', '/')
      setPath(window.location.pathname)
    }
    changed()
    const navigate = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      const link = event.target instanceof Element && event.target.closest('a')
      if (!link || link.target || link.origin !== location.origin) return
      event.preventDefault()
      history.pushState(null, '', link.href)
      changed()
      window.scrollTo(0, 0)
    }
    window.addEventListener('popstate', changed)
    document.addEventListener('click', navigate)
    return () => { window.removeEventListener('popstate', changed); document.removeEventListener('click', navigate) }
  }, [])
  const setup = useGameSetup(!gameRoute, connection)
  const [tool, setTool] = useState<MapTool | null>(null)
  const [mask, setMask] = useState(15)
  const [selected, setSelected] = useState(34)
  const { camera, moveCamera, showStation } = useMapCamera()
  function selectStation(id: number) {
    if (setup.locked || !setup.starts.includes(id)) return
    setup.choose(id)
    setSelected(id)
  }
  function inspect(id: number) {
    setSelected(id)
    showStation(id)
  }
  return <>
    <Brand connection={connection} games={Boolean(gameRoute)} disabled={setup.working}/>
    <main>
      {connection.error && <p role="alert" className="error">{connection.error}</p>}
      {gameRoute ? (gameRoute[1] ? <GamePage key={gameRoute[1]} id={gameRoute[1]} address={setup.maker}/> : <GameList key={setup.maker} address={setup.maker}/>) : <div className="workspace">
        <Board mask={mask} camera={camera} moveCamera={moveCamera} selected={selected}
          positions={[
            ...setup.preview.detectives.map((station, i) => ({ role: 'detective' as const, station, number: i + 1 })),
            ...(setup.station === null ? [] : [{ role: 'misterX' as const, station: setup.station }]),
          ]}
          toolbar={<MapToolbar tool={tool} setTool={setTool} mask={mask} toggle={bit => setMask(current => current ^ bit)} selected={selected}
            inspect={inspect} moving={false} destinations={[]} selectStation={selectStation}/>}
          hint={tool === 'inspector' ? 'Select a station to inspect' : !setup.locked ? `Choose one of ${setup.starts.length} circled hideouts` : undefined}
          showSelected={tool === 'inspector'} starts={tool === 'inspector' ? undefined : setup.locked ? [] : setup.starts}
          moving={null} moves={[]} select={tool === 'inspector' ? inspect : selectStation}/>
        <aside>
          <CreateGamePanel setup={setup}/>
        </aside>
      </div>}
    </main>
    <NetworkFooter/>
    {connection.unlockNotice && <div className="wallet-toast" aria-label="Shield wallet notification">
      <div role="status"><strong>Shield is locked</strong>
        <p>Open the Shield extension and unlock your wallet to continue.</p>
      </div>
      <button className="toast-retry" disabled={setup.working} onClick={() => void setup.reconnect()}>
        {setup.working ? 'Connecting…' : 'Retry connection'}
      </button>
      <button className="toast-close" aria-label="Dismiss notification" onClick={connection.dismissUnlockNotice}>×</button>
    </div>}
  </>
}

function App() {
  const connection = useShield()
  return <GameApp key={connection.session} connection={connection}/>
}

createRoot(document.getElementById('root')!).render(<App/>)
