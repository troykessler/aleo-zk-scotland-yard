import { maxMoves, steps, tickets } from './aleo/moves'
import type { Game } from './aleo/games'
import { Icon } from './map/Icons'
import { revealMoves } from './map/sightings'

export function TravelLog({ game, throughMove }: { game: Game; throughMove?: number }) {
  const player = game.misterx
  const count = throughMove ?? steps(player)
  return <section className="travel-log" aria-label="Mr. X travel log">
    <header><h2>Mr. X travel log</h2><span>{count} / {maxMoves} moves</span></header>
    <ol>{Array.from({ length: maxMoves }, (_, index) => {
      const move = index + 1
      const ticket = index < count ? player.ticket_trace[index] : 0
      const fare = tickets.find(t => t.bit === ticket)
      const reveal = revealMoves.some(n => n === move)
      const station = (reveal || game.status !== 'ongoing') && ticket ? player.position_trace[move] : 0
      const next = game.status === 'ongoing' && index === count
      return <li key={move} data-ticket={ticket || undefined} data-reveal={reveal || undefined}
        aria-current={next ? 'step' : undefined} aria-label={`Move ${move}, ${fare?.name ?? 'unplayed'}${station ? ', station ' + station : reveal ? ', reveal move' : ''}`}>
        <div className="travel-number"><b>{String(move).padStart(2, '0')}</b>
          {fare && <Icon name={fare.name === 'Concealed' ? 'lock' : fare.name} size={14}/>}
          {next && <span>Next</span>}
        </div>
        {fare ? <strong>{fare.name}</strong> : <span className="travel-blank" aria-hidden="true"/>}
        {station || reveal ? <small><Icon name="pin" size={12}/>{station ? 'Stn ' + station : 'Reveal'}</small> : null}
      </li>
    })}</ol>
  </section>
}
