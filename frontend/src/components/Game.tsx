// Pantalla de partida: tablero, jugadores, dado, turno, duelo y bitácora.
import { useState } from 'react'
import type { Actions, Room, Tile } from '../lib/stellar'
import {
  PLAYER_COLORS, describe, myIndex, playerName, shortAddr, tileLabel, zoneOf,
} from '../lib/game'
import { useCountdown } from '../hooks/useRoom'
import { useReplay } from '../hooks/useReplay'
import BoardCanvas from './BoardCanvas'
import DuelPanel from './DuelPanel'
import Dice from './Dice'

type Props = {
  room: Room
  tiles: Tile[]
  me: string
  act: Actions
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>
  busy: boolean
  onExit: () => void
}

export default function Game({ room, tiles, me, act, run, busy, onExit }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const left = useCountdown(room.deadline)
  const idx = myIndex(room, me)
  const status = room.status.tag
  const myTurn = idx >= 0 && idx === room.turn
  const finished = status === 'Finished'
  const winnerIdx = room.players.findIndex((p) => p.addr === room.winner)
  const expired = left < 0
  // Anuncios de 3 s: mientras se muestran, nadie del lado de este jugador actúa.
  const replay = useReplay(room, idx, tiles)
  const shownPlayers = room.players.map((p, i) => ({ ...p, pos: replay.positions[i] ?? p.pos }))
  const scene = replay.scene

  return (
    <div className="game">
      <div className="board-wrap">
        <BoardCanvas
          tiles={tiles}
          players={shownPlayers}
          turn={scene ? scene.player : room.turn}
          active={!finished || !!scene}
          onHover={setHover}
        />
        <div className="hover-info">
          {hover !== null
            ? `Casilla ${hover} · ${zoneOf(hover)}${tileLabel(tiles[hover]) ? ' · ' + tileLabel(tiles[hover]) : ''}`
            : `Sala ${room.code}${room.practice ? ' · práctica' : ''} · pasa el mouse por una casilla`}
        </div>
        {scene && (
          <div className="announce" style={{ borderColor: PLAYER_COLORS[scene.player] }}>
            {scene.lines.map((l, i) => (
              <p key={i}>{l}</p>
            ))}
          </div>
        )}
        {finished && !replay.playing && (
          <div className="overlay">
            <div className="panel win">
              <h2>🏆 ¡Tesoro encontrado!</h2>
              <p>
                Ganó <b style={{ color: PLAYER_COLORS[winnerIdx] }}>{playerName(room, winnerIdx)}</b>
                {winnerIdx === idx && ' (¡tú!)'}
              </p>
              {!room.recorded && idx >= 0 && (
                <>
                  <p className="muted small">
                    Guarda el resultado en el perfil de todos los jugadores (estadísticas y ranking).
                  </p>
                  <button className="btn btn-big" onClick={() => run('Guardando resultado…', () => act.recordResult(room.code))}>
                    Guardar resultado
                  </button>
                </>
              )}
              {room.recorded && <p className="muted small">Resultado guardado ✔</p>}
              <button className="btn btn-ghost" onClick={onExit}>Volver al inicio</button>
            </div>
          </div>
        )}
      </div>

      <aside className="side">
        <div className="panel">
          <ul className="players">
            {room.players.map((p, i) => (
              <li key={i} className={i === room.turn && !finished ? 'turn' : ''}>
                <span className="dot" style={{ background: p.bot ? '#6d4c41' : PLAYER_COLORS[i] }} />
                <span className="pname">
                  {playerName(room, i)}
                  {i === idx && <span className="tag tag-me">tú</span>}
                </span>
                <span className="pos">📍{p.pos}</span>
                {p.skip > 0 && <span title="Pierde turno">🌩️</span>}
                {p.missed > 0 && <span className="muted small" title="Turnos automáticos seguidos">⏱{p.missed}</span>}
                {!p.bot && <span className="muted small addr">{shortAddr(p.addr)}</span>}
              </li>
            ))}
          </ul>
        </div>

        {replay.playing && (
          <div className="panel waitbox">⏳ Mira lo que pasó en el tablero…</div>
        )}

        {!replay.playing && status === 'Dueling' && <DuelPanel room={room} me={me} act={act} run={run} />}

        {!replay.playing && (status === 'Playing' || status === 'ChoosingRival') && (
          <div className="panel turnbox">
            <div className="row center">
              <Dice value={room.last_roll || 1} rolling={busy && myTurn} />
              <div>
                <p>
                  Turno de <b style={{ color: PLAYER_COLORS[room.turn] }}>{playerName(room, room.turn)}</b>
                  {myTurn && ' (¡tú!)'}
                </p>
                <p className={expired ? 'warn' : 'muted small'}>
                  {expired ? 'Plazo vencido' : `Quedan ${left}s`}
                </p>
              </div>
            </div>
            {status === 'Playing' && myTurn && (
              <button className="btn btn-big" disabled={busy} onClick={() => run('Tirando el dado…', () => act.roll(room.code))}>
                🎲 Tirar dado
              </button>
            )}
            {status === 'ChoosingRival' && myTurn && (
              <>
                <p>¡Sacaste 6! Escoge a quién retar:</p>
                <div className="row wrap">
                  {room.players.map((p, i) =>
                    i === idx ? null : (
                      <button
                        key={i}
                        className="btn"
                        style={{ borderColor: PLAYER_COLORS[i] }}
                        onClick={() => run('Lanzando el reto…', () => act.chooseRival(room.code, i))}
                      >
                        {playerName(room, i)} (📍{p.pos})
                      </button>
                    ),
                  )}
                </div>
              </>
            )}
            {status === 'ChoosingRival' && !myTurn && (
              <p className="muted">{playerName(room, room.turn)} sacó 6 y está escogiendo rival…</p>
            )}
            {expired && idx >= 0 && !myTurn && (
              <button className="btn btn-ghost" onClick={() => run('Tirada automática…', () => act.autoRoll(room.code))}>
                ⏱ Forzar tirada automática
              </button>
            )}
          </div>
        )}

        <div className="panel log">
          <h3>Bitácora</h3>
          <ol>
            {[...room.log].reverse().map((e) => (
              <li key={e.seq} className={`log-${e.kind.tag}`}>
                <span className="dot" style={{ background: PLAYER_COLORS[e.player] }} />
                {describe(room, e, tiles)}
              </li>
            ))}
          </ol>
        </div>
        <button className="btn btn-ghost" onClick={onExit}>Salir al inicio</button>
      </aside>
    </div>
  )
}
