// Convierte la bitácora del contrato en anuncios para mostrar paso a paso.
//
// El contrato juega al Mono Congo en la misma transacción que tu tirada, así
// que todo llega de golpe. Aquí agrupamos los eventos en "escenas" (una por
// tirada o por resultado de duelo) y las mostramos de a una, 3 s cada una,
// con el tablero en el estado de ese momento.
import type { LogEntry, Room, Tile } from './stellar'
import { RPS, RPS_ICONS, playerName, tileLabel } from './game'

export const SCENE_MS = 3000

export type Scene = {
  /** Jugador protagonista (para el color del anuncio). */
  player: number
  lines: string[]
  /** Posiciones después de la escena: índice de jugador -> casilla. */
  moves: [number, number][]
  /** Todas las fichas vuelven a la salida (inicio de partida). */
  reset?: boolean
}

/** Lo que hay que recordar entre una tanda de eventos y la siguiente. */
export type Memory = { lastPlayer: number | null; duelB: number; duelDice: boolean }
export const freshMemory = (): Memory => ({ lastPlayer: null, duelB: -1, duelDice: false })

type Ctx = { room: Room; me: number; tiles: Tile[]; mem: Memory }

function who(c: Ctx, i: number) {
  return i === c.me ? 'Tú' : playerName(c.room, i)
}

function verb(c: Ctx, i: number, tu: string, el: string) {
  return i === c.me ? tu : el
}

function line(c: Ctx, e: LogEntry): string | null {
  const p = e.player
  switch (e.kind.tag) {
    case 'Start':
      return `¡Empieza la aventura con ${e.a} jugadores!`
    case 'Roll':
      if (e.a === 6) return `${who(c, p)} ${verb(c, p, 'sacaste', 'sacó')} 🎲 6: ¡DUELO!`
      return `${who(c, p)} ${verb(c, p, 'sacaste', 'sacó')} 🎲 ${e.a}${e.b && !c.room.players[p]?.bot ? ' (tirada automática)' : ''}`
    case 'Move':
      return e.a === 30
        ? `${verb(c, p, 'Llegas', 'Llega')} a la casilla 30…`
        : `${verb(c, p, 'Avanzas', 'Avanza')} a la casilla ${e.a}.`
    case 'Special':
      return `Casilla ${e.b}: ${tileLabel(c.tiles[e.b]) || 'efecto especial'} → ${verb(c, p, 'quedas', 'queda')} en la ${e.a}.`
    case 'ExtraTurn':
      return `🐸 ${who(c, p)} ${verb(c, p, 'tiras', 'tira')} otra vez.`
    case 'Skip':
      return `🌩️ ${who(c, p)} ${verb(c, p, 'pierdes', 'pierde')} el turno por la tormenta.`
    case 'DuelStart':
      c.mem.duelDice = e.b === 1
      c.mem.duelB = e.a
      return `⚔️ Duelo: ${who(c, p)} vs ${playerName(c.room, e.a)} — ${e.b ? 'duelo de dados' : 'piedra, papel o tijera'}.`
    case 'DuelTie':
      return `¡Empate! Se repite el duelo (ronda ${e.a}).`
    case 'DuelMoves': {
      const b = c.room.duel[0]?.b ?? c.mem.duelB
      const show = (v: number) => (v === 0 ? 'no respondió' : c.mem.duelDice ? `🎲 ${v}` : `${RPS_ICONS[v]} ${RPS[v]}`)
      const nameB = b >= 0 ? who(c, b) : 'Rival'
      return `${who(c, p)}: ${show(e.a)} · ${nameB}: ${show(e.b)}`
    }
    case 'DuelWin':
      return e.player === c.me
        ? `🏆 ¡Ganaste el duelo! ${playerName(c.room, e.a)} retrocede ${e.b}.`
        : e.a === c.me
          ? `💥 Perdiste el duelo contra ${playerName(c.room, p)}: retrocedes ${e.b}.`
          : `${playerName(c.room, p)} gana el duelo; ${playerName(c.room, e.a)} retrocede ${e.b}.`
    case 'Retreat':
      return `${who(c, p)} ${verb(c, p, 'quedas', 'queda')} en la casilla ${e.a}.`
    case 'Win':
      return `🏝️ ¡${who(c, p)} ${verb(c, p, 'encontraste', 'encontró')} el tesoro!`
    default:
      return null
  }
}

/**
 * Agrupa eventos nuevos en escenas. Cada tirada empieza una escena; antes de
 * la tirada de otro jugador se agrega la escena "Turno de …" para dar aviso.
 * `mem` guarda quién jugó la última escena y el duelo en curso; se actualiza.
 */
export function buildScenes(
  room: Room,
  entries: LogEntry[],
  me: number,
  tiles: Tile[],
  mem: Memory,
): Scene[] {
  const c: Ctx = { room, me, tiles, mem }
  const scenes: Scene[] = []
  let cur: Scene | null = null
  for (const e of entries) {
    if (e.kind.tag === 'Start' || e.kind.tag === 'Roll' || e.kind.tag === 'DuelMoves') {
      if (e.kind.tag === 'Roll' && e.player !== me && e.player !== mem.lastPlayer) {
        scenes.push({ player: e.player, lines: [`Turno de ${playerName(room, e.player)}…`], moves: [] })
      }
      cur = { player: e.player, lines: [], moves: [], reset: e.kind.tag === 'Start' }
      scenes.push(cur)
      mem.lastPlayer = e.player
    }
    if (!cur) {
      cur = { player: e.player, lines: [], moves: [] }
      scenes.push(cur)
    }
    const text = line(c, e)
    if (text) cur.lines.push(text)
    if (e.kind.tag === 'Move' || e.kind.tag === 'Special' || e.kind.tag === 'Retreat') {
      cur.moves.push([e.player, e.a])
    }
  }
  return scenes.filter((s) => s.lines.length > 0)
}
