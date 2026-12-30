import { ByteReader, ByteWriter } from './bytes.ts'
import type { Graph } from './graph.ts'

/**
 * The simplified road network, as shipped to the browser. A link is a stretch of road between two
 * junctions, whatever the number of bends and side streets along the way.
 */
export interface Network {
  nodeCount: number
  linkCount: number
  /** Hundred-thousandths of a degree: about a meter. */
  lon: Int32Array
  lat: Int32Array
  a: Uint32Array
  b: Uint32Array
  /** Tenths of a second from `a` to `b`. */
  time: Uint32Array
  meters: Uint32Array
  flags: Uint8Array
  /** Position in the plaza list plus one, or 0. */
  plaza: Uint16Array
  /** Bends between the ends: `shape[2 * shapeStart[i] ..]` holds lon, lat pairs. */
  shapeStart: Uint32Array
  shape: Int32Array
  /** Forbidden turns, as pairs of `link * 2 + backwards`: after the first, never the second. */
  bans: Uint32Array
}

export const ONE_WAY = 1
/** Toll roads and their ramps, where a toll ticket stays good. */
export const TICKET = 2
export const TOLL_ROAD = 4
export const UNPAVED = 8
/** Links that matter when looking at the whole country. */
export const MAJOR = 16
export const FERRY = 32

export function encodeNetwork(n: Network): Uint8Array {
  const out = new ByteWriter()
  out.uint(n.nodeCount)
  out.uint(n.linkCount)
  out.uint(n.bans.length)
  // Column by column, not link by link: similar values side by side compress better.
  let previous = 0
  for (const v of n.lon) (out.int(v - previous), (previous = v))
  previous = 0
  for (const v of n.lat) (out.int(v - previous), (previous = v))
  previous = 0
  for (const v of n.a) (out.int(v - previous), (previous = v))
  for (let i = 0; i < n.linkCount; i++) out.int(n.b[i] - n.a[i])
  for (const v of n.time) out.uint(v)
  for (const v of n.meters) out.uint(v)
  for (const v of n.flags) out.uint(v)
  for (const v of n.plaza) out.uint(v)
  for (let i = 0; i < n.linkCount; i++) out.uint(n.shapeStart[i + 1] - n.shapeStart[i])
  for (let i = 0; i < n.linkCount; i++) {
    let x = n.lon[n.a[i]]
    let y = n.lat[n.a[i]]
    for (let p = n.shapeStart[i]; p < n.shapeStart[i + 1]; p++) {
      out.int(n.shape[p * 2] - x)
      out.int(n.shape[p * 2 + 1] - y)
      x = n.shape[p * 2]
      y = n.shape[p * 2 + 1]
    }
  }
  for (const v of n.bans) out.uint(v)
  return out.done()
}

export function decodeNetwork(bytes: Uint8Array): Network {
  const input = new ByteReader(bytes)
  const nodeCount = input.uint()
  const linkCount = input.uint()
  const banCount = input.uint()
  const running = (length: number) => {
    const column = new Int32Array(length)
    let value = 0
    for (let i = 0; i < length; i++) column[i] = value += input.int()
    return column
  }
  const lon = running(nodeCount)
  const lat = running(nodeCount)
  const a = Uint32Array.from(running(linkCount))
  const b = new Uint32Array(linkCount)
  for (let i = 0; i < linkCount; i++) b[i] = a[i] + input.int()
  const time = new Uint32Array(linkCount)
  for (let i = 0; i < linkCount; i++) time[i] = input.uint()
  const meters = new Uint32Array(linkCount)
  for (let i = 0; i < linkCount; i++) meters[i] = input.uint()
  const flags = new Uint8Array(linkCount)
  for (let i = 0; i < linkCount; i++) flags[i] = input.uint()
  const plaza = new Uint16Array(linkCount)
  for (let i = 0; i < linkCount; i++) plaza[i] = input.uint()
  const shapeStart = new Uint32Array(linkCount + 1)
  for (let i = 0; i < linkCount; i++) shapeStart[i + 1] = shapeStart[i] + input.uint()
  const shape = new Int32Array(shapeStart[linkCount] * 2)
  for (let i = 0; i < linkCount; i++) {
    let x = lon[a[i]]
    let y = lat[a[i]]
    for (let p = shapeStart[i]; p < shapeStart[i + 1]; p++) {
      shape[p * 2] = x += input.int()
      shape[p * 2 + 1] = y += input.int()
    }
  }
  const bans = new Uint32Array(banCount)
  for (let i = 0; i < banCount; i++) bans[i] = input.uint()
  return {
    nodeCount,
    linkCount,
    lon,
    lat,
    a,
    b,
    time,
    meters,
    flags,
    plaza,
    shapeStart,
    shape,
    bans,
  }
}

export interface RoutableGraph extends Graph {
  /** Junction behind each node. Differs from the node itself only for the copies made for bans. */
  alias: Uint32Array
  /** `link * 2 + backwards` for each arc. */
  arcLink: Uint32Array
}

/**
 * Turns links into a graph to search.
 *
 * Banned turns are applied by splitting nodes. If turning from road A into road B is forbidden, A is
 * rerouted to a copy of the junction whose exits are the same minus B. The search then respects the
 * ban without knowing that bans exist.
 */
export function toGraph(n: Network): RoutableGraph {
  const banned = new Map<number, Set<number>>()
  for (let i = 0; i < n.bans.length; i += 2) {
    const exits = banned.get(n.bans[i])
    if (exits) exits.add(n.bans[i + 1])
    else banned.set(n.bans[i], new Set([n.bans[i + 1]]))
  }
  const endOf = (way: number) => (way & 1 ? n.a[way >> 1] : n.b[way >> 1])

  const exitsOf: number[] = new Array(n.nodeCount).fill(0)
  for (let i = 0; i < n.linkCount; i++) {
    exitsOf[n.a[i]]++
    if (!(n.flags[i] & ONE_WAY)) exitsOf[n.b[i]]++
  }
  const nodeCount = n.nodeCount + banned.size
  const alias = new Uint32Array(nodeCount)
  for (let i = 0; i < n.nodeCount; i++) alias[i] = i

  const first = new Uint32Array(n.nodeCount + 1)
  for (let i = 0; i < n.nodeCount; i++) first[i + 1] = first[i] + exitsOf[i]
  const cursor = first.slice()
  const ways: number[] = new Array(first[n.nodeCount])
  for (let i = 0; i < n.linkCount; i++) {
    ways[cursor[n.a[i]]++] = i * 2
    if (!(n.flags[i] & ONE_WAY)) ways[cursor[n.b[i]]++] = i * 2 + 1
  }

  const firstArc = new Uint32Array(nodeCount + 1)
  firstArc.set(first)
  const copyFor = new Map<number, number>()
  let copy = n.nodeCount
  for (const [way, exits] of banned) {
    const node = endOf(way)
    copyFor.set(way, copy)
    alias[copy] = node
    for (let k = first[node]; k < first[node + 1]; k++) if (!exits.has(ways[k])) ways.push(ways[k])
    firstArc[++copy] = ways.length
  }

  const count = ways.length
  const graph: RoutableGraph = {
    nodeCount,
    firstArc,
    arcHead: new Uint32Array(count),
    arcTime: new Uint32Array(count),
    arcMeters: new Uint32Array(count),
    arcTicket: new Uint8Array(count),
    arcPlaza: new Uint16Array(count),
    arcLink: Uint32Array.from(ways),
    alias,
  }
  for (let k = 0; k < count; k++) {
    const way = ways[k]
    const link = way >> 1
    graph.arcHead[k] = copyFor.get(way) ?? endOf(way)
    graph.arcTime[k] = n.time[link]
    graph.arcMeters[k] = n.meters[link]
    graph.arcTicket[k] = n.flags[link] & TICKET ? 1 : 0
    graph.arcPlaza[k] = n.plaza[link]
  }
  return graph
}
