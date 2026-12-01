// Dado pixel art hecho con CSS grid.
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

export default function Dice({ value, rolling, small }: { value: number; rolling?: boolean; small?: boolean }) {
  const pips = PIPS[value] ?? []
  return (
    <span className={`dice ${small ? 'dice-small' : ''} ${rolling ? 'rolling' : ''} ${value === 6 ? 'six' : ''}`}>
      {Array.from({ length: 9 }).map((_, i) => (
        <i key={i} className={pips.includes(i) ? 'pip' : ''} />
      ))}
    </span>
  )
}
