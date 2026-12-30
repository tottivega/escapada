import { FERRY, MAJOR, TOLL_ROAD, type Network } from './network.ts'
import type { RoadPieces } from './protocol.ts'
import { straighten } from './straighten.ts'

/** Pieces per block. The map skips the blocks that are out of view. */
const BLOCK = 1024

/** Links cut into straight pieces, and where along its link each piece starts and ends. */
export interface Cut {
  pieces: RoadPieces
  link: Uint32Array
  span: Float32Array
}

const mercatorX = (lon: number) => lon / 360 + 0.5
const mercatorY = (lat: number) =>
  0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)

/**
 * Cuts every link into straight pieces for drawing, major roads first. Bends smaller than
 * `tolerance`, a fraction of the world's width, are left out, and so are links shorter than half of
 * it.
 */
export function cutPieces(network: Network, tolerance = 0): Cut {
  const { linkCount, shapeStart, shape, lon, lat, a, b, flags } = network
  const most = shapeStart[linkCount] + linkCount
  const ends = new Float32Array(most * 4)
  const rank = new Uint8Array(most)
  const pieceLink = new Uint32Array(most)
  const span = new Float32Array(most * 2)
  let count = 0
  let majorCount = 0
  for (const major of [true, false]) {
    for (let link = 0; link < linkCount; link++) {
      const flag = flags[link]
      if (Boolean(flag & (MAJOR | TOLL_ROAD)) !== major) continue
      const line = [mercatorX(lon[a[link]] / 1e5), mercatorY(lat[a[link]] / 1e5)]
      for (let p = shapeStart[link]; p < shapeStart[link + 1]; p++)
        line.push(mercatorX(shape[p * 2] / 1e5), mercatorY(shape[p * 2 + 1] / 1e5))
      line.push(mercatorX(lon[b[link]] / 1e5), mercatorY(lat[b[link]] / 1e5))

      const last = line.length / 2 - 1
      const along = [0]
      for (let i = 1; i <= last; i++)
        along.push(
          along[i - 1] +
            Math.hypot(line[i * 2] - line[i * 2 - 2], line[i * 2 + 1] - line[i * 2 - 1]),
        )
      const total = along[last]
      if (total < tolerance / 2) continue
      const stops = tolerance ? [0, ...straighten(line, tolerance), last] : along.map((_, i) => i)
      for (let s = 1; s < stops.length; s++) {
        const from = stops[s - 1]
        const to = stops[s]
        ends.set([line[from * 2], line[from * 2 + 1], line[to * 2], line[to * 2 + 1]], count * 4)
        rank[count] = flag & FERRY ? 3 : flag & TOLL_ROAD ? 2 : major ? 1 : 0
        pieceLink[count] = link
        span[count * 2] = total ? along[from] / total : 0
        span[count * 2 + 1] = total ? along[to] / total : 1
        count++
      }
    }
    if (major) majorCount = count
  }
  const pieces = {
    count,
    majorCount,
    ends: ends.slice(0, count * 4),
    rank: rank.slice(0, count),
    ...blocksOf(ends, count, majorCount),
  }
  return { pieces, link: pieceLink.slice(0, count), span: span.slice(0, count * 2) }
}

/** Links are stored along a space-filling curve, so consecutive pieces are close to each other. */
function blocksOf(ends: Float32Array, count: number, majorCount: number) {
  const starts: number[] = []
  for (let i = 0; i < majorCount; i += BLOCK) starts.push(i)
  for (let i = majorCount; i < count; i += BLOCK) starts.push(i)
  const boxes = new Float32Array(starts.length * 4)
  starts.forEach((start, block) => {
    let [west, north, east, south] = [Infinity, Infinity, -Infinity, -Infinity]
    for (let i = start * 4; i < (starts[block + 1] ?? count) * 4; i += 2) {
      west = Math.min(west, ends[i])
      east = Math.max(east, ends[i])
      north = Math.min(north, ends[i + 1])
      south = Math.max(south, ends[i + 1])
    }
    boxes.set([west, north, east, south], block * 4)
  })
  return { blockStart: Uint32Array.from([...starts, count]), boxes }
}

/** Minutes at both ends of each piece, from the minutes it takes to reach each node. */
export function timesAlong(
  { link, span }: Cut,
  network: Network,
  reached: Float32Array,
  ticksPerMinute: number,
): Float32Array {
  const times = new Float32Array(span.length)
  for (let i = 0; i < span.length; i++) {
    const l = link[i >> 1]
    const across = network.time[l] / ticksPerMinute
    // A road lights up from whichever end is reached first, or from both.
    times[i] = Math.min(
      reached[network.a[l]] + across * span[i],
      reached[network.b[l]] + across * (1 - span[i]),
      1e6,
    )
  }
  return times
}

/** People who meet have to wait for the last one: the largest number at each position. */
export function largest(all: Float32Array[]): Float32Array {
  const [first, ...rest] = all
  for (const other of rest)
    for (let i = 0; i < first.length; i++) if (other[i] > first[i]) first[i] = other[i]
  return first
}
