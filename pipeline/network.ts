import { loadColumns } from './columns.ts'

export interface Roads extends Record<string, any> {
  from: Uint32Array
  to: Uint32Array
  meters: Float32Array
  /** km/h, as assigned by INEGI for routing. */
  speed: Uint8Array
  kind: Uint8Array
  oneWay: Uint8Array
  toll: Uint8Array
  paved: Uint8Array
  /** 1 (seen from far away) to 5 (only up close). */
  scale: Uint8Array
  id: Uint32Array
  rowOfId: Int32Array
  shapeStart: Uint32Array
  shape: Int32Array
}

export const loadRoads = () => loadColumns<Roads>('roads.bin')

/** Tenths of a second to drive a road, at least 1. */
export const driveTime = (meters: number, speed: number) =>
  Math.max(1, Math.round((meters / 1000 / speed) * 36000))

export interface Adjacency {
  nodeCount: number
  first: Uint32Array
  head: Uint32Array
  /** Row of the road behind each arc, times two, plus one when driven backwards. */
  road: Uint32Array
}

/** Arcs leaving each node, for the roads that pass `keep`. */
export function buildAdjacency(
  roads: Roads,
  nodeCount: number,
  keep: (row: number) => boolean = () => true,
): Adjacency {
  const first = new Uint32Array(nodeCount + 1)
  const n = roads.from.length
  for (let i = 0; i < n; i++) {
    if (!keep(i)) continue
    first[roads.from[i] + 1]++
    if (!roads.oneWay[i]) first[roads.to[i] + 1]++
  }
  for (let i = 0; i < nodeCount; i++) first[i + 1] += first[i]
  const next = first.slice()
  const head = new Uint32Array(first[nodeCount])
  const road = new Uint32Array(first[nodeCount])
  for (let i = 0; i < n; i++) {
    if (!keep(i)) continue
    let at = next[roads.from[i]]++
    head[at] = roads.to[i]
    road[at] = i * 2
    if (!roads.oneWay[i]) {
      at = next[roads.to[i]]++
      head[at] = roads.from[i]
      road[at] = i * 2 + 1
    }
  }
  return { nodeCount, first, head, road }
}

export const UNREACHED = 0xffffffff

/** Plain Dijkstra over arc costs, used to check the simplified network against the full one. */
export function leastCost(
  graph: { nodeCount: number; first: Uint32Array; head: Uint32Array; alias: Uint32Array },
  cost: Uint32Array,
  origin: number,
  limit: number,
): Uint32Array {
  const best = new Uint32Array(graph.nodeCount).fill(UNREACHED)
  const buckets: number[][] = []
  best[origin] = 0
  buckets[0] = [origin]
  for (let now = 0; now < buckets.length && now <= limit; now++) {
    const bucket = buckets[now]
    if (!bucket) continue
    for (let i = 0; i < bucket.length; i++) {
      const node = bucket[i]
      if (best[node] !== now) continue
      for (let a = graph.first[node]; a < graph.first[node + 1]; a++) {
        if (cost[a] === UNREACHED) continue
        const arrival = now + cost[a]
        const next = graph.head[a]
        if (arrival < best[next]) {
          best[next] = arrival
          ;(buckets[arrival] ??= []).push(next)
        }
      }
    }
    buckets[now] = undefined as never
  }
  // Arriving at a copy of a junction is arriving at the junction.
  for (let i = 0; i < graph.nodeCount; i++)
    if (best[i] < best[graph.alias[i]]) best[graph.alias[i]] = best[i]
  return best
}
