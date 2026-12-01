// Sprites pixel art dibujados a mano como mapas de caracteres.
// Cada carácter es un píxel; '.' es transparente. La paleta traduce
// caracteres a colores, así el mismo sprite sirve para varios jugadores.

export type Sprite = string[]
export type Palette = Record<string, string>

export function drawSprite(
  ctx: CanvasRenderingContext2D,
  sprite: Sprite,
  x: number,
  y: number,
  palette: Palette,
  scale = 1,
  flip = false,
) {
  const w = sprite[0].length
  for (let row = 0; row < sprite.length; row++) {
    const line = sprite[row]
    for (let col = 0; col < w; col++) {
      const ch = line[col]
      if (ch === '.' || ch === ' ') continue
      const color = palette[ch]
      if (!color) continue
      ctx.fillStyle = color
      const px = flip ? w - 1 - col : col
      ctx.fillRect(x + px * scale, y + row * scale, scale, scale)
    }
  }
}

// ------------------------------------------------------------ jugadores
// c = color del jugador, d = color oscuro, k = contorno, s = piel, h = sombrero, w = blanco
export const EXPLORER: Sprite = [
  '...hhhh...',
  '..hhhhhh..',
  '.hhhhhhhh.',
  '...ssss...',
  '...swsw...',
  '...ssss...',
  '..cccccc..',
  '.sccccccs.',
  '.sccccccs.',
  '..dddddd..',
  '..dd..dd..',
  '..kk..kk..',
]

// Mono congo (rival automático del modo práctica).
export const MONKEY: Sprite = [
  '..kkkkkk..',
  '.kbbbbbbk.',
  'kbbffffbbk',
  'kbfwkkwfbk',
  'kbffffffbk',
  '.kbfkkfbk.',
  '..kbbbbk..',
  '.kbbbbbbk.',
  'kbbbbbbbbk',
  '.kbbbbbbk.',
  '..kb..bk..',
  '..kk..kk..',
]
export const MONKEY_PALETTE: Palette = { k: '#1d1208', b: '#4a2c14', f: '#c98d5a', w: '#ffffff' }

export function explorerPalette(color: string): Palette {
  return {
    h: '#d9b36c',
    s: '#f1c27d',
    w: '#1d1d1d',
    c: color,
    d: shade(color, -0.35),
    k: '#2b1d0e',
  }
}

/** Aclara (amt > 0) u oscurece (amt < 0) un color #rrggbb. */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
    Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt))),
  )
  return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('')
}

// ------------------------------------------------------------ íconos de casillas (8x8)
export const ICONS: Record<string, { sprite: Sprite; palette: Palette }> = {
  Advance: {
    sprite: ['...gg...', '..gggg..', '.gggggg.', 'gggggggg', '..gggg..', '..gggg..', '..gggg..', '........'],
    palette: { g: '#2ecc40' },
  },
  Back: {
    sprite: ['..rrrr..', '..rrrr..', '..rrrr..', 'rrrrrrrr', '.rrrrrr.', '..rrrr..', '...rr...', '........'],
    palette: { r: '#e8433a' },
  },
  Wave: {
    sprite: ['........', '..bbb...', '.bwwbb..', 'bw..bbb.', '.....bbb', 'bbb...bb', 'bbbbbbbb', '........'],
    palette: { b: '#1e88e5', w: '#e3f2fd' },
  },
  Tunnel: {
    sprite: ['..ssss..', '.ssssss.', 'sskkkkss', 'skkkkkks', 'skkkkkks', 'skkkkkks', 'skkkkkks', '........'],
    palette: { s: '#8d8d8d', k: '#151515' },
  },
  Volcano: {
    sprite: ['..r..o..', '...ro...', '...kk...', '..kkkk..', '.kkrrkk.', '.kkkkkk.', 'kkkkkkkk', '........'],
    palette: { k: '#4e342e', r: '#ff5722', o: '#ffc107' },
  },
  Storm: {
    sprite: ['..ggg...', '.ggggggg', 'gggggggg', '.gggggg.', '...yy...', '..yy....', '...yy...', '....y...'],
    palette: { g: '#607d8b', y: '#ffeb3b' },
  },
  Frog: {
    sprite: ['.r....r.', 'rkr..rkr', 'gggggggg', 'gggggggg', '.gyyyyg.', 'gg.gg.gg', 'o......o', '........'],
    palette: { g: '#43a047', r: '#e53935', k: '#111111', y: '#c5e1a5', o: '#ff9800' },
  },
}

// ------------------------------------------------------------ decoración
export const PALM: Sprite = [
  '....gggg......',
  '..gggggggg....',
  '.gg..gggggg...',
  'g....gtgg.ggg.',
  '....gg.t...gg.',
  '...g...t....g.',
  '.......t......',
  '.......tt.....',
  '........t.....',
  '........t.....',
  '........t.....',
  '.......ttt....',
]
export const PALM_PALETTE: Palette = { g: '#2e7d32', t: '#795548' }

export const BUSH: Sprite = ['..gggg..', '.gglggg.', 'gggggglg', 'gglggggg', '.gggggg.']
export const BUSH_PALETTE: Palette = { g: '#388e3c', l: '#66bb6a' }

export const CHEST: Sprite = [
  '.kkkkkkkkkk.',
  'kyyyyyyyyyyk',
  'kybbbbbbbbyk',
  'kkkkkkkkkkkk',
  'kybbbyybbbyk',
  'kybbbkkbbbyk',
  'kybbbbbbbbyk',
  'kkkkkkkkkkkk',
]
export const CHEST_PALETTE: Palette = { k: '#3e2723', y: '#ffd54f', b: '#8d6e63' }

export const MOUNTAIN: Sprite = [
  '.......ww.......',
  '......wwww......',
  '.....wwmmww.....',
  '....mmmmmmmm....',
  '...mmmmdmmmmm...',
  '..mmmmddmmmmmm..',
  '.mmmmdddmmmmmmm.',
  'mmmmddddmmmmmmmm',
]
export const MOUNTAIN_PALETTE: Palette = { w: '#eceff1', m: '#78909c', d: '#546e7a' }

export const CLOUD: Sprite = ['...wwww.....', '.wwwwwwww...', 'wwwwwwwwwww.', '.wwwwwwwwwww']
export const CLOUD_PALETTE: Palette = { w: '#ffffffcc' }

// Dígitos de 3x5 para numerar casillas sin texto borroso.
const DIGITS: Record<string, Sprite> = {
  '0': ['xxx', 'x.x', 'x.x', 'x.x', 'xxx'],
  '1': ['.x.', 'xx.', '.x.', '.x.', 'xxx'],
  '2': ['xxx', '..x', 'xxx', 'x..', 'xxx'],
  '3': ['xxx', '..x', '.xx', '..x', 'xxx'],
  '4': ['x.x', 'x.x', 'xxx', '..x', '..x'],
  '5': ['xxx', 'x..', 'xxx', '..x', 'xxx'],
  '6': ['xxx', 'x..', 'xxx', 'x.x', 'xxx'],
  '7': ['xxx', '..x', '.x.', '.x.', '.x.'],
  '8': ['xxx', 'x.x', 'xxx', 'x.x', 'xxx'],
  '9': ['xxx', 'x.x', 'xxx', '..x', 'xxx'],
}

export function drawNumber(ctx: CanvasRenderingContext2D, n: number, x: number, y: number, color: string) {
  const s = String(n)
  s.split('').forEach((d, i) => drawSprite(ctx, DIGITS[d], x + i * 4, y, { x: color }))
}
