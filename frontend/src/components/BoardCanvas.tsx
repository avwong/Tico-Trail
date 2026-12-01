// Tablero en pixel art (vista top-down de tres cuartos) dibujado en canvas.
// Resolución lógica 384x320, escalada con image-rendering: pixelated.
import { useEffect, useRef } from 'react'
import type { Player, Tile } from '../lib/stellar'
import { GOAL, PLAYER_COLORS, zoneOf, type Zone } from '../lib/game'
import {
  BUSH, BUSH_PALETTE, CHEST, CHEST_PALETTE, CLOUD, CLOUD_PALETTE, EXPLORER, ICONS, MONKEY,
  MONKEY_PALETTE, MOUNTAIN, MOUNTAIN_PALETTE, PALM, PALM_PALETTE, drawNumber, drawSprite,
  explorerPalette, shade,
} from './sprites'

export const W = 384
export const H = 320
const CELL = 32

/** Celda (columna, fila) de cada casilla: un camino en zigzag de abajo hacia arriba. */
export function tileCell(i: number): [number, number] {
  if (i <= 7) return [2 + i, 8] // playa: izquierda -> derecha
  if (i === 8) return [9, 7]
  if (i <= 16) return [9 - (i - 9), 6] // palmeras: derecha -> izquierda
  if (i === 17) return [2, 5]
  if (i <= 25) return [2 + (i - 18), 4] // montaña: izquierda -> derecha
  if (i === 26) return [9, 3]
  return [9 - (i - 27), 2] // volcán hasta el tesoro
}

function tileCenter(f: number): [number, number] {
  const a = Math.max(0, Math.min(GOAL, Math.floor(f)))
  const b = Math.min(GOAL, a + 1)
  const t = f - a
  const [ax, ay] = tileCell(a)
  const [bx, by] = tileCell(b)
  return [(ax + (bx - ax) * t) * CELL + 16, (ay + (by - ay) * t) * CELL + 16]
}

const ZONE_COLORS: Record<Zone, [string, string]> = {
  salida: ['#ffffff', '#b0bec5'],
  playa: ['#ffe29a', '#d4a94f'],
  palmeras: ['#8bd450', '#4f8f2a'],
  montaña: ['#b7a58f', '#7a6a58'],
  volcán: ['#8a5a4a', '#4e2f25'],
  tesoro: ['#ffd54f', '#c79a00'],
}

function drawBackground(ctx: CanvasRenderingContext2D, t: number) {
  // Franjas de terreno de arriba (volcán) hacia abajo (mar).
  const bands: [number, number, string][] = [
    [0, 2, '#7b5e57'],
    [2, 4, '#88a070'],
    [4, 5, '#6fa058'],
    [5, 7, '#4caf50'],
    [7, 9, '#f2d68a'],
  ]
  for (const [a, b, c] of bands) {
    ctx.fillStyle = c
    ctx.fillRect(0, a * CELL, W, (b - a) * CELL)
  }
  // Textura: puntitos fijos para que no se vea plano.
  for (let i = 0; i < 260; i++) {
    const x = (i * 97) % W
    const y = (i * 61) % (9 * CELL)
    ctx.fillStyle = y < 64 ? '#6a4f48' : y < 224 ? '#3e8e41' : '#e3c06d'
    ctx.fillRect(x, y, 2, 2)
  }
  // Mar animado.
  ctx.fillStyle = '#1e88e5'
  ctx.fillRect(0, 9 * CELL, W, CELL)
  ctx.fillStyle = '#4fc3f7'
  for (let x = 0; x < W; x += 16) {
    const off = Math.floor((t / 220 + x / 16) % 4)
    ctx.fillRect(x + off * 2, 9 * CELL + 6 + (x % 32 === 0 ? 0 : 10), 8, 2)
  }
  // Espuma de la orilla.
  ctx.fillStyle = '#ffffff'
  for (let x = 0; x < W; x += 6) {
    const h = Math.sin(t / 400 + x / 20) > 0 ? 2 : 1
    ctx.fillRect(x, 9 * CELL - h, 4, h)
  }
}

function drawVolcano(ctx: CanvasRenderingContext2D, t: number) {
  // Volcán grande en escalones (esquina superior izquierda).
  const baseY = 70
  for (let row = 0; row < 14; row++) {
    const half = 8 + row * 5
    const y = 4 + row * 5
    ctx.fillStyle = row < 3 ? '#4e342e' : row % 2 ? '#5d4037' : '#6d4c41'
    ctx.fillRect(70 - half, y, half * 2, 5)
  }
  ctx.fillStyle = '#3e2723'
  ctx.fillRect(0, baseY, 150, 4)
  // Lava que brilla.
  const glow = Math.sin(t / 300) > 0 ? '#ff7043' : '#ffab00'
  ctx.fillStyle = glow
  ctx.fillRect(62, 4, 16, 4)
  ctx.fillRect(66, 8, 4, 18)
  ctx.fillRect(70, 14, 4, 26)
  ctx.fillRect(60, 28, 4, 14)
  // Humo.
  for (let i = 0; i < 4; i++) {
    const p = ((t / 900 + i / 4) % 1)
    const s = 4 + Math.floor(p * 8)
    ctx.fillStyle = `rgba(200,200,200,${0.7 - p * 0.6})`
    ctx.fillRect(Math.round(72 + p * 48 - s / 2), Math.round(4 - p * 4 + Math.sin(p * 6 + i) * 2), s, s)
  }
}

function drawDecor(ctx: CanvasRenderingContext2D, t: number) {
  drawVolcano(ctx, t)
  drawSprite(ctx, MOUNTAIN, 296, 52, MOUNTAIN_PALETTE, 2)
  drawSprite(ctx, MOUNTAIN, 330, 98, MOUNTAIN_PALETTE, 2)
  drawSprite(ctx, MOUNTAIN, 4, 120, MOUNTAIN_PALETTE, 1)
  const palms: [number, number][] = [[6, 168], [340, 160], [322, 212], [20, 220], [356, 236], [40, 250]]
  for (const [x, y] of palms) drawSprite(ctx, PALM, x, y, PALM_PALETTE, 2)
  const bushes: [number, number][] = [[200, 170], [120, 232], [280, 186], [60, 140], [250, 120], [150, 106]]
  for (const [x, y] of bushes) drawSprite(ctx, BUSH, x, y, BUSH_PALETTE, 1)
  // Nubes que pasan.
  for (let i = 0; i < 2; i++) {
    const x = ((t / 60 + i * 200) % (W + 60)) - 60
    drawSprite(ctx, CLOUD, x, 14 + i * 30, CLOUD_PALETTE, 2)
  }
}

function drawTile(ctx: CanvasRenderingContext2D, i: number, tile: Tile | undefined, hover: boolean) {
  const [cx, cy] = tileCell(i)
  const x = cx * CELL + 2
  const y = cy * CELL + 4
  const [top, side] = ZONE_COLORS[zoneOf(i)]
  // Sombra, cara frontal (efecto 3/4) y cara superior.
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  ctx.fillRect(x + 2, y + 6, 28, 24)
  ctx.fillStyle = side
  ctx.fillRect(x, y + 18, 28, 8)
  ctx.fillStyle = hover ? shade(top, 0.4) : top
  ctx.fillRect(x, y, 28, 20)
  ctx.fillStyle = shade(top, 0.35)
  ctx.fillRect(x, y, 28, 2)
  ctx.fillStyle = shade(side, -0.3)
  ctx.fillRect(x, y + 25, 28, 1)
  drawNumber(ctx, i, x + 2, y + 2, shade(side, -0.4))
  if (i === GOAL) {
    drawSprite(ctx, CHEST, x + 8, y + 7, CHEST_PALETTE, 1)
  } else if (i === 0) {
    ctx.fillStyle = '#e8433a'
    ctx.fillRect(x + 18, y + 4, 2, 12)
    ctx.fillRect(x + 20, y + 4, 6, 4)
  } else if (tile && tile.tag !== 'Normal') {
    const icon = ICONS[tile.tag]
    if (icon) drawSprite(ctx, icon.sprite, x + 15, y + 8, icon.palette, 1)
    if (tile.tag === 'Advance' || tile.tag === 'Back') {
      drawNumber(ctx, tile.values[0], x + 10, y + 12, '#ffffff')
    }
  }
}

type Props = {
  tiles: Tile[]
  players: Player[]
  turn: number
  active: boolean
  onHover?: (tile: number | null) => void
}

export default function BoardCanvas({ tiles, players, turn, active, onHover }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const state = useRef({ tiles, players, turn, active, hover: -1, shown: [] as number[] })
  state.current.tiles = tiles
  state.current.players = players
  state.current.turn = turn
  state.current.active = active

  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    let raf = 0
    let last = performance.now()
    const frame = (t: number) => {
      const dt = t - last
      last = t
      const s = state.current
      // Los muñecos caminan casilla por casilla hacia su posición real.
      s.shown = s.players.map((p, i) => {
        const cur = s.shown[i] ?? p.pos
        const diff = p.pos - cur
        if (Math.abs(diff) < 0.01) return p.pos
        const step = Math.sign(diff) * Math.min(Math.abs(diff), dt / 170)
        return cur + step
      })
      drawBackground(ctx, t)
      drawDecor(ctx, t)
      for (let i = 0; i <= GOAL; i++) drawTile(ctx, i, s.tiles[i], i === s.hover)
      // Agrupa por casilla para que no se encimen.
      const groups = new Map<number, number[]>()
      s.shown.forEach((f, i) => {
        const k = Math.round(f)
        groups.set(k, [...(groups.get(k) ?? []), i])
      })
      const offsets = [[-6, 0], [6, 0], [-6, -7], [6, -7]]
      const order = s.players.map((_, i) => i).sort((a, b) => tileCenter(s.shown[a])[1] - tileCenter(s.shown[b])[1])
      for (const i of order) {
        const p = s.players[i]
        const g = groups.get(Math.round(s.shown[i])) ?? [i]
        const [ox, oy] = g.length > 1 ? offsets[g.indexOf(i) % 4] : [0, 0]
        const [px, py] = tileCenter(s.shown[i])
        const walking = Math.abs(s.shown[i] - p.pos) > 0.01
        const bob = walking ? (Math.floor(t / 90) % 2) : 0
        const x = Math.round(px - 5 + ox)
        const y = Math.round(py - 14 + oy - bob)
        ctx.fillStyle = 'rgba(0,0,0,0.3)'
        ctx.fillRect(x + 1, Math.round(py + oy - 2), 8, 2)
        if (p.bot) drawSprite(ctx, MONKEY, x, y, MONKEY_PALETTE)
        else drawSprite(ctx, EXPLORER, x, y, explorerPalette(PLAYER_COLORS[i]))
        if (s.active && i === s.turn) {
          const ay = y - 8 - (Math.floor(t / 250) % 2) * 2
          ctx.fillStyle = '#ffeb3b'
          ctx.fillRect(x + 2, ay, 6, 2)
          ctx.fillRect(x + 3, ay + 2, 4, 2)
          ctx.fillRect(x + 4, ay + 4, 2, 2)
        }
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  function handleMove(e: React.MouseEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const lx = ((e.clientX - r.left) / r.width) * W
    const ly = ((e.clientY - r.top) / r.height) * H
    let found = -1
    for (let i = 0; i <= GOAL; i++) {
      const [cx, cy] = tileCell(i)
      if (lx >= cx * CELL && lx < cx * CELL + CELL && ly >= cy * CELL && ly < cy * CELL + CELL) found = i
    }
    if (found !== state.current.hover) {
      state.current.hover = found
      onHover?.(found >= 0 ? found : null)
    }
  }

  return (
    <canvas
      ref={canvas}
      width={W}
      height={H}
      className="board"
      onMouseMove={handleMove}
      onMouseLeave={() => {
        state.current.hover = -1
        onHover?.(null)
      }}
    />
  )
}
