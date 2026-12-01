// Sala de espera: lista de jugadores, código para compartir e inicio.
import type { Actions, Room } from '../lib/stellar'
import { PLAYER_COLORS, PLAYER_NAMES, myIndex, shortAddr } from '../lib/game'

type Props = {
  room: Room
  me: string
  act: Actions
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>
  onExit: () => void
}

export default function Lobby({ room, me, act, run, onExit }: Props) {
  const idx = myIndex(room, me)
  const isCreator = room.creator === me
  const n = room.players.length

  return (
    <div className="lobby panel">
      <h2>Sala de espera</h2>
      <p className="muted">Comparte este código con tus amigos:</p>
      <button
        className="code"
        title="Copiar"
        onClick={() => navigator.clipboard?.writeText(room.code)}
      >
        {room.code}
      </button>
      <ul className="players">
        {room.players.map((p, i) => (
          <li key={p.addr}>
            <span className="dot" style={{ background: PLAYER_COLORS[i] }} />
            {PLAYER_NAMES[i]} <span className="muted small">{shortAddr(p.addr)}</span>
            {p.addr === room.creator && <span className="tag">anfitrión</span>}
            {p.addr === me && <span className="tag tag-me">tú</span>}
          </li>
        ))}
        {Array.from({ length: 4 - n }).map((_, i) => (
          <li key={`empty${i}`} className="empty">… esperando jugador</li>
        ))}
      </ul>
      <div className="row">
        {idx < 0 && (
          <button className="btn" onClick={() => run('Uniéndote…', () => act.joinRoom(room.code))}>
            Unirme
          </button>
        )}
        {isCreator && (
          <button
            className="btn btn-big"
            disabled={n < 2}
            onClick={() => run('Iniciando partida…', () => act.startGame(room.code))}
          >
            {n < 2 ? 'Faltan jugadores' : '¡Iniciar partida!'}
          </button>
        )}
        {!isCreator && idx >= 0 && (
          <button
            className="btn btn-ghost"
            onClick={async () => {
              await run('Saliendo…', () => act.leaveRoom(room.code))
              onExit()
            }}
          >
            Salir de la sala
          </button>
        )}
        {!isCreator && idx >= 0 && <p className="muted small">Esperando a que el anfitrión inicie…</p>}
      </div>
    </div>
  )
}
