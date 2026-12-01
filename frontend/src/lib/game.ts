// Utilidades de presentación: nombres de casillas, zonas, textos del log
// y memoria local del commit-reveal.
import type { Room, Tile, LogEntry } from './stellar'

export const GOAL = 30
export const PLAYER_COLORS = ['#e8433a', '#2f7de1', '#f5c518', '#9b4dd6']
export const PLAYER_NAMES = ['Rojo', 'Azul', 'Amarillo', 'Morado']
export const BOT_NAME = 'Mono Congo'

export type Zone = 'salida' | 'playa' | 'palmeras' | 'montaña' | 'volcán' | 'tesoro'

export function zoneOf(i: number): Zone {
  if (i === 0) return 'salida'
  if (i <= 7) return 'playa'
  if (i <= 15) return 'palmeras'
  if (i <= 23) return 'montaña'
  if (i <= 29) return 'volcán'
  return 'tesoro'
}

export function tileLabel(t: Tile | undefined): string {
  if (!t) return ''
  switch (t.tag) {
    case 'Advance':
      return `Avanza ${t.values[0]}`
    case 'Back':
      return `Retrocede ${t.values[0]}`
    case 'Wave':
      return 'Ola: retrocede 2'
    case 'Tunnel':
      return 'Túnel Zurquí: avanza 2'
    case 'Volcano':
      return 'Volcán: vuelve a la montaña'
    case 'Storm':
      return 'Tormenta: pierdes un turno'
    case 'Frog':
      return 'Rana de ojos rojos: tira otra vez'
    default:
      return ''
  }
}

export function shortAddr(a: string): string {
  return `${a.slice(0, 4)}…${a.slice(-4)}`
}

export function playerName(room: Room, i: number): string {
  const p = room.players[i]
  if (!p) return '?'
  return p.bot ? BOT_NAME : PLAYER_NAMES[i]
}

const RPS = ['', 'piedra', 'papel', 'tijera']
export const RPS_ICONS = ['', '🪨', '📄', '✂️']
export { RPS }

/** Texto en español de un evento del log. */
export function describe(room: Room, e: LogEntry, board?: Tile[]): string {
  const who = playerName(room, e.player)
  switch (e.kind.tag) {
    case 'Start':
      return `¡Empieza la aventura con ${e.a} jugadores!`
    case 'Roll':
      return e.a === 6
        ? `${who} sacó 6: ¡DUELO!${e.b ? ' (automático)' : ''}`
        : `${who} sacó ${e.a}${e.b ? ' (automático)' : ''}`
    case 'Move':
      return `${who} llega a la casilla ${e.a}`
    case 'Special': {
      const label = tileLabel(board?.[e.b])
      return `${who} en casilla ${e.b}: ${label || 'efecto'} → ${e.a}`
    }
    case 'Skip':
      return `${who} pierde el turno por la tormenta`
    case 'DuelStart':
      return `Duelo: ${who} vs ${playerName(room, e.a)} (${e.b ? 'dados' : 'piedra, papel o tijera'})`
    case 'DuelTie':
      return `¡Empate! Ronda ${e.a} del duelo`
    case 'DuelWin':
      return `${who} gana el duelo; ${playerName(room, e.a)} retrocede ${e.b}`
    case 'Retreat':
      return `${who} retrocede a la casilla ${e.a}`
    case 'ExtraTurn':
      return `${who} tira otra vez (rana)`
    case 'Win':
      return `¡${who} encontró el tesoro!`
    default:
      return ''
  }
}

// ------------------------------------------------- commit-reveal local
// La jugada y la sal se guardan en localStorage hasta revelar, así se puede
// recargar la página entre commit y reveal sin perder la jugada.

type Secret = { choice: number; salt: number[] }

function key(code: string, me: string, round: number) {
  return `tico:rps:${code}:${me}:${round}`
}

export function saveSecret(code: string, me: string, round: number, choice: number, salt: Uint8Array) {
  localStorage.setItem(key(code, me, round), JSON.stringify({ choice, salt: Array.from(salt) }))
}

export function loadSecret(code: string, me: string, round: number): { choice: number; salt: Uint8Array } | null {
  const raw = localStorage.getItem(key(code, me, round))
  if (!raw) return null
  const s = JSON.parse(raw) as Secret
  return { choice: s.choice, salt: Uint8Array.from(s.salt) }
}

/** Índice del jugador conectado en la sala (o -1). */
export function myIndex(room: Room, me: string | null): number {
  if (!me) return -1
  return room.players.findIndex((p) => !p.bot && p.addr === me)
}
