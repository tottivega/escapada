import { ByteReader, ByteWriter } from './bytes.ts'
import type { Graph } from './graph.ts'
import { splitTurns } from './turns.ts'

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

/** A number for each junction, the same for all that roads connect without a ferry. */
export function landmasses(n: Network): Uint32Array {
  const root = Uint32Array.from({ length: n.nodeCount }, (_, i) => i)
  const find = (node: number) => {
    while (root[node] !== node) node = root[node] = root[root[node]]
    return node
  }
  for (let i = 0; i < n.linkCount; i++) if (!(n.flags[i] & FERRY)) root[find(n.a[i])] = find(n.b[i])
  return root.map((_, node) => find(node))
}

/** Meters that burn gas. The car is off on a ferry. */
export const fuelMeters = (n: Network, link: number) => (n.flags[link] & FERRY ? 0 : n.meters[link])

/** Turns links into a graph to search, with forbidden turns applied. */
export function toGraph(n: Network): RoutableGraph {
  const endOf = (heading: number) => (heading & 1 ? n.a : n.b)[heading >> 1]
  const first = new Uint32Array(n.nodeCount + 1)
  for (let i = 0; i < n.linkCount; i++) {
    first[n.a[i] + 1]++
    if (!(n.flags[i] & ONE_WAY)) first[n.b[i] + 1]++
  }
  for (let i = 0; i < n.nodeCount; i++) first[i + 1] += first[i]
  const cursor = first.slice()
  const headings = new Uint32Array(first[n.nodeCount])
  for (let i = 0; i < n.linkCount; i++) {
    headings[cursor[n.a[i]]++] = i * 2
    if (!(n.flags[i] & ONE_WAY)) headings[cursor[n.b[i]]++] = i * 2 + 1
  }
  const bans = Array.from({ length: n.bans.length / 2 }, (_, i): [number, number] => [
    n.bans[i * 2],
    n.bans[i * 2 + 1],
  ])
  const { nodeCount, head, heading, alias, ...split } = splitTurns(
    { nodeCount: n.nodeCount, first, head: Uint32Array.from(headings, endOf), heading: headings },
    bans,
    endOf,
  )
  return {
    nodeCount,
    firstArc: split.first,
    arcHead: head,
    arcTime: Uint32Array.from(heading, (h) => n.time[h >> 1]),
    arcMeters: Uint32Array.from(heading, (h) => fuelMeters(n, h >> 1)),
    arcTicket: Uint8Array.from(heading, (h) => (n.flags[h >> 1] & TICKET ? 1 : 0)),
    arcPlaza: Uint16Array.from(heading, (h) => n.plaza[h >> 1]),
    arcLink: heading,
    alias,
  }
}
