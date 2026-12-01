// Reproduce los eventos nuevos de la sala como escenas de 3 s.
//
// - Los eventos se identifican por `seq` (sube de a 1 en el contrato), así
//   que el polling de 2,5 s nunca repite ni salta anuncios: solo se encolan
//   los eventos con seq mayor al último encolado.
// - Mientras hay escenas pendientes, el tablero muestra las posiciones de ese
//   momento (no las finales) y el jugador no puede actuar.
// - Si se perdieron eventos (la bitácora guarda los últimos 16), se salta
//   directo al estado actual sin inventar anuncios.
import { useEffect, useRef, useState } from 'react'
import type { Room, Tile } from '../lib/stellar'
import { SCENE_MS, buildScenes, freshMemory, type Scene } from '../lib/announce'

export type Replay = {
  /** Posición a dibujar de cada jugador. */
  positions: number[]
  /** Escena en pantalla (null si no hay anuncio). */
  scene: Scene | null
  /** Hay anuncios pendientes: no se puede actuar todavía. */
  playing: boolean
}

export function useReplay(room: Room | null, me: number, tiles: Tile[]): Replay {
  const [view, setView] = useState<Replay>({ positions: [], scene: null, playing: false })
  const code = useRef<string | null>(null)
  const lastSeq = useRef(0)
  const queue = useRef<Scene[]>([])
  const timer = useRef<number | null>(null)
  const pos = useRef<number[]>([])
  const mem = useRef(freshMemory())
  const latest = useRef<Room | null>(null)
  latest.current = room

  function next() {
    const scene = queue.current.shift()
    if (!scene) {
      timer.current = null
      // Fin de la cola: el tablero queda igual al estado real.
      pos.current = latest.current ? latest.current.players.map((p) => p.pos) : pos.current
      setView({ positions: [...pos.current], scene: null, playing: false })
      return
    }
    if (scene.reset) pos.current = pos.current.map(() => 0)
    for (const [i, p] of scene.moves) pos.current[i] = p
    setView({ positions: [...pos.current], scene, playing: true })
    timer.current = window.setTimeout(next, SCENE_MS)
  }

  useEffect(() => {
    if (!room) return
    // Sala nueva (o primera carga): se muestra tal cual, sin repetir el pasado.
    if (code.current !== room.code) {
      code.current = room.code
      lastSeq.current = room.seq
      queue.current = []
      mem.current = freshMemory()
      if (timer.current) window.clearTimeout(timer.current)
      timer.current = null
      pos.current = room.players.map((p) => p.pos)
      setView({ positions: [...pos.current], scene: null, playing: false })
      return
    }
    // Llegó alguien nuevo a la sala (lobby): ajusta el largo.
    while (pos.current.length < room.players.length) pos.current.push(0)

    const fresh = room.log.filter((e) => e.seq > lastSeq.current)
    if (fresh.length === 0) {
      if (!timer.current) setView({ positions: room.players.map((p) => p.pos), scene: null, playing: false })
      return
    }
    if (fresh[0].seq !== lastSeq.current + 1) {
      // Se perdieron eventos: saltar al estado actual.
      lastSeq.current = room.seq
      queue.current = []
      if (timer.current) window.clearTimeout(timer.current)
      timer.current = null
      pos.current = room.players.map((p) => p.pos)
      setView({ positions: [...pos.current], scene: null, playing: false })
      return
    }
    lastSeq.current = fresh[fresh.length - 1].seq
    queue.current.push(...buildScenes(room, fresh, me, tiles, mem.current))
    if (!timer.current) next()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room])

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current)
  }, [])

  return view
}
