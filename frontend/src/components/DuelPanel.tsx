// Panel del duelo: piedra-papel-tijera con commit-reveal o duelo de dados.
import { useEffect, useRef, useState } from 'react'
import { Buffer } from 'buffer'
import { commitment, newSalt, type Actions, type Duel, type Room } from '../lib/stellar'
import { RPS, RPS_ICONS, loadSecret, myIndex, playerName, saveSecret } from '../lib/game'
import { useCountdown } from '../hooks/useRoom'
import Dice from './Dice'

type Props = {
  room: Room
  me: string
  act: Actions
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>
}

export default function DuelPanel(props: Props) {
  const d = props.room.duel[0]
  return d ? <DuelInner {...props} d={d} /> : null
}

function DuelInner({ room, me, act, run, d }: Props & { d: Duel }) {
  const left = useCountdown(d.deadline)
  const [picked, setPicked] = useState<number | null>(null)

  const idx = myIndex(room, me)
  const side = idx === d.a ? 'a' : idx === d.b ? 'b' : null
  const myCommit = side === 'a' ? d.commit_a : side === 'b' ? d.commit_b : undefined
  const myMove = side === 'a' ? d.move_a : side === 'b' ? d.move_b : 0
  const phase = d.phase.tag
  const rps = d.kind.tag === 'Rps'
  const nameA = playerName(room, d.a)
  const nameB = playerName(room, d.b)
  const penalty = d.reason.tag === 'Six' ? 5 : 3

  async function commit(choice: number) {
    const salt = newSalt()
    // Se guarda antes de firmar: si la página se recarga, igual podemos revelar.
    saveSecret(room.code, me, d.round, choice, salt)
    setPicked(choice)
    await run('Enviando jugada secreta…', async () => act.commitMove(room.code, await commitment(choice, salt)))
  }

  async function reveal() {
    const s = loadSecret(room.code, me, d.round)
    if (!s) return
    await run('Revelando jugada…', () => act.revealMove(room.code, s.choice, Buffer.from(s.salt)))
  }

  const secret = side ? loadSecret(room.code, me, d.round) : null

  // Revelar es automático: apenas los dos se comprometieron, el navegador
  // manda tu jugada y tu sal (con la llave de sesión no abre la wallet).
  const revealed = useRef('')
  const revealKey = `${room.code}:${d.round}`
  useEffect(() => {
    if (!side || !rps || phase !== 'Reveal' || myMove || !secret) return
    if (revealed.current === revealKey) return
    revealed.current = revealKey
    reveal()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side, rps, phase, myMove, revealKey])

  return (
    <div className="panel duel">
      <h3>⚔️ ¡Duelo! {d.round > 1 && <span className="tag">ronda {d.round}</span>}</h3>
      <p>
        <b>{nameA}</b> vs <b>{nameB}</b>
      </p>
      <p className="muted small">
        {rps ? 'Piedra, papel o tijera' : 'Duelo de dados: gana el mayor'} · motivo:{' '}
        {d.reason.tag === 'Six' ? 'sacó 6' : 'casilla ocupada'} · el perdedor retrocede {penalty}
      </p>

      {rps && (
        <div className="duel-status">
          <span>{nameA}: {phase === 'Commit' ? (d.commit_a ? '🔒 listo' : '… pensando') : d.move_a ? `${RPS_ICONS[d.move_a]} ${RPS[d.move_a]}` : '🔒 por revelar'}</span>
          <span>{nameB}: {phase === 'Commit' ? (d.commit_b ? '🔒 listo' : '… pensando') : d.move_b ? `${RPS_ICONS[d.move_b]} ${RPS[d.move_b]}` : '🔒 por revelar'}</span>
        </div>
      )}
      {!rps && (
        <div className="duel-status">
          <span>{nameA}: {d.move_a ? <Dice value={d.move_a} small /> : '🎲 ?'}</span>
          <span>{nameB}: {d.move_b ? <Dice value={d.move_b} small /> : '🎲 ?'}</span>
        </div>
      )}

      {side && rps && phase === 'Commit' && !myCommit && (
        <>
          <p>Escoge en secreto (se envía solo el hash):</p>
          <div className="row">
            {[1, 2, 3].map((c) => (
              <button key={c} className="btn btn-rps" onClick={() => commit(c)}>
                {RPS_ICONS[c]}
                <span>{RPS[c]}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {side && rps && phase === 'Commit' && myCommit && (
        <p className="muted">Jugada enviada{picked ? ` (${RPS[picked]})` : ''}. Esperando al rival…</p>
      )}
      {side && rps && phase === 'Reveal' && !myMove && (
        secret ? (
          <>
            <p className="muted">
              Revelando tu {RPS_ICONS[secret.choice]} {RPS[secret.choice]} automáticamente…
            </p>
            <button className="btn btn-small btn-ghost" onClick={reveal}>
              ¿No avanza? Revelar de nuevo
            </button>
          </>
        ) : (
          <p className="warn">No encontramos tu jugada en este navegador: si no revelas, pierdes el duelo.</p>
        )
      )}
      {side && !rps && !myMove && (
        <button className="btn btn-big" onClick={() => run('Tirando dado de duelo…', () => act.duelRoll(room.code))}>
          🎲 Tirar dado de duelo
        </button>
      )}
      {!side && <p className="muted">Observando el duelo…</p>}

      <p className={left < 0 ? 'warn' : 'muted small'}>
        {left >= 0 ? `Plazo de esta fase: ${left}s` : 'Plazo vencido: cualquiera puede forzar la resolución.'}
      </p>
      {left < 0 && idx >= 0 && (
        <button className="btn btn-ghost" onClick={() => run('Resolviendo duelo…', () => act.autoRoll(room.code))}>
          Forzar resolución
        </button>
      )}
    </div>
  )
}
