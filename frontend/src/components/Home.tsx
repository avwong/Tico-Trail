// Pantalla inicial: crear sala, unirse con código, modo práctica, perfil y ranking.
import { useEffect, useState } from 'react'
import { getRanking, getStats, type Actions, type PlayerStats, type RankEntry } from '../lib/stellar'
import { shortAddr } from '../lib/game'

type Props = {
  address: string
  act: Actions
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>
  onEnter: (code: string) => void
}

export default function Home({ address, act, run, onEnter }: Props) {
  const [code, setCode] = useState('')
  const [stats, setStats] = useState<PlayerStats | null>(null)
  const [ranking, setRanking] = useState<RankEntry[]>([])

  useEffect(() => {
    getStats(address).then(setStats).catch(() => setStats(null))
    getRanking().then(setRanking).catch(() => setRanking([]))
  }, [address])

  async function create() {
    const c = await run('Creando sala…', act.createRoom)
    if (c) onEnter(c)
  }
  async function practice() {
    const c = await run('Preparando la práctica…', act.createPractice)
    if (c) onEnter(c)
  }
  async function join() {
    const c = code.trim().toUpperCase()
    if (c.length !== 4) return
    const ok = await run('Uniéndote…', async () => {
      await act.joinRoom(c)
      return true
    })
    if (ok) onEnter(c)
  }

  return (
    <div className="home">
      <section className="panel">
        <h2>¡A la aventura!</h2>
        <p className="muted">
          Corre por playas, palmeras, montañas y volcanes hasta el tesoro de la casilla 30.
        </p>
        <div className="stack">
          <button className="btn btn-big" onClick={create}>Crear sala</button>
          <div className="row">
            <input
              className="input"
              placeholder="CÓDIGO"
              maxLength={4}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
              onKeyDown={(e) => e.key === 'Enter' && join()}
            />
            <button className="btn" onClick={join} disabled={code.length !== 4}>Unirse</button>
          </div>
          <button className="btn btn-green" onClick={practice}>Práctica vs Mono Congo</button>
          <button className="btn btn-ghost" onClick={() => onEnter(prompt('Código de la sala a observar o retomar:')?.toUpperCase() ?? '')}>
            Retomar / ver sala
          </button>
        </div>
      </section>

      <section className="panel">
        <h2>Tu perfil</h2>
        <p className="muted small">{shortAddr(address)}</p>
        {stats ? (
          <ul className="stats">
            <li><span>Partidas</span><b>{stats.games}</b></li>
            <li><span>Victorias</span><b>{stats.wins}</b></li>
            <li><span>Tesoros</span><b>{stats.treasures}</b></li>
            <li><span>Duelos ganados</span><b>{stats.duels_won}</b></li>
          </ul>
        ) : (
          <p className="muted">Cargando…</p>
        )}
        <h2>Ranking</h2>
        {ranking.length === 0 ? (
          <p className="muted small">Nadie ha ganado una partida multijugador todavía.</p>
        ) : (
          <ol className="ranking">
            {ranking.map((r, i) => (
              <li key={r.player} className={r.player === address ? 'me' : ''}>
                <span>{i + 1}. {shortAddr(r.player)}</span>
                <b>{r.wins} 🏆</b>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="panel rules">
        <h2>Cómo se juega</h2>
        <ul>
          <li>2 a 4 jugadores. El creador inicia la partida.</li>
          <li>Dado 1-5: avanzas. Dado 6: ¡duelo contra el rival que escojas!</li>
          <li>Si caes donde hay otro jugador, también hay duelo (máx. 2 por casilla).</li>
          <li>Duelo: piedra-papel-tijera (commit-reveal) o dados. Pierdes: retrocedes 5 (por 6) o 3 (por choque).</li>
          <li>Tienes 15 s para tirar; si no, cualquiera puede forzar tu tirada.</li>
          <li>🐸 tira otra vez · 🌩️ pierdes turno · 🌊 retrocede 2 · 🚇 Túnel Zurquí avanza 2 · 🌋 vuelves a la montaña.</li>
        </ul>
      </section>
    </div>
  )
}
