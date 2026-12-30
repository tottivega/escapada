/**
 * Douglas-Peucker. Takes a line as x, y pairs and returns the numbers of the bends worth keeping,
 * without the two ends.
 */
export function straighten(line: ArrayLike<number>, tolerance: number): number[] {
  const last = line.length / 2 - 1
  const keep = new Uint8Array(last + 1)
  const pending: [number, number][] = [[0, last]]
  while (pending.length) {
    const [from, to] = pending.pop()!
    const ax = line[from * 2]
    const ay = line[from * 2 + 1]
    const dx = line[to * 2] - ax
    const dy = line[to * 2 + 1] - ay
    const length = dx * dx + dy * dy
    let worst = tolerance
    let split = -1
    for (let i = from + 1; i < to; i++) {
      const px = line[i * 2] - ax
      const py = line[i * 2 + 1] - ay
      const t = length ? Math.min(1, Math.max(0, (px * dx + py * dy) / length)) : 0
      const d = Math.hypot(px - t * dx, py - t * dy)
      if (d > worst) {
        worst = d
        split = i
      }
    }
    if (split < 0) continue
    keep[split] = 1
    pending.push([from, split], [split, to])
  }
  const kept: number[] = []
  for (let i = 1; i < last; i++) if (keep[i]) kept.push(i)
  return kept
}
