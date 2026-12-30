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

/** Plain fastest-route search, used to check the simplified graph against the full one. */
export function fastest(
  graph: Adjacency,
  roads: Roads,
  origin: number,
  maxTime = 36000 * 12,
): Uint32Array {
  const time = new Uint32Array(graph.nodeCount).fill(0xffffffff)
  const buckets: number[][] = []
  time[origin] = 0
  buckets[0] = [origin]
  for (let now = 0; now < buckets.length && now <= maxTime; now++) {
    const bucket = buckets[now]
    if (!bucket) continue
    for (let i = 0; i < bucket.length; i++) {
      const node = bucket[i]
      if (time[node] !== now) continue
      for (let a = graph.first[node]; a < graph.first[node + 1]; a++) {
        const row = graph.road[a] >> 1
        const arrival = now + driveTime(roads.meters[row], roads.speed[row])
        const next = graph.head[a]
        if (arrival < time[next]) {
          time[next] = arrival
          ;(buckets[arrival] ??= []).push(next)
        }
      }
    }
    buckets[now] = undefined as never
  }
  return time
}

/** Nodes of the largest set where every node can reach every other (iterative Tarjan). */
export function largestComponent(graph: Adjacency): Uint8Array {
  const { nodeCount, first, head } = graph
  const index = new Int32Array(nodeCount).fill(-1)
  const low = new Int32Array(nodeCount)
  const open = new Uint8Array(nodeCount)
  const component = new Int32Array(nodeCount).fill(-1)
  const cursor = first.slice(0, nodeCount)
  const stack: number[] = []
  const calls: number[] = []
  let counter = 0
  let components = 0
  let best = -1
  let bestSize = 0
  for (let start = 0; start < nodeCount; start++) {
    if (index[start] !== -1 || first[start] === first[start + 1]) continue
    calls.push(start)
    while (calls.length) {
      const v = calls[calls.length - 1]
      if (index[v] === -1) {
        index[v] = low[v] = counter++
        stack.push(v)
        open[v] = 1
      }
      let descended = false
      while (cursor[v] < first[v + 1]) {
        const w = head[cursor[v]++]
        if (index[w] === -1) {
          calls.push(w)
          descended = true
          break
        }
        if (open[w] && index[w] < low[v]) low[v] = index[w]
      }
      if (descended) continue
      calls.pop()
      if (calls.length) {
        const parent = calls[calls.length - 1]
        if (low[v] < low[parent]) low[parent] = low[v]
      }
      if (low[v] === index[v]) {
        let size = 0
        let w: number
        do {
          w = stack.pop()!
          open[w] = 0
          component[w] = components
          size++
        } while (w !== v)
        if (size > bestSize) {
          bestSize = size
          best = components
        }
        components++
      }
    }
  }
  return Uint8Array.from(component, (c) => (c === best ? 1 : 0))
}
