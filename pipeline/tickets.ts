import type { Attachments } from './attach.ts'
import { KINDS } from './kinds.ts'
import { buildAdjacency, driveTime, UNREACHED, type Roads } from './network.ts'

const RAMP = KINDS.indexOf('Enlace')

/** Leaving a toll road for up to this many meters and coming back does not end the trip. */
const LONGEST_GAP = 3000

/** Listed prices are for trips along one road, and none is longer. In tenths of a second. */
const LONGEST_TRIP = 6 * 36_000

/**
 * Roads where a toll ticket stays good: toll roads, ramps and plazas, plus the ordinary streets in
 * between that a ticket holder has to cross. Some of those are real junctions and others are
 * stretches that INEGI forgot to mark, and nothing tells which. So this drives every trip that has a
 * price, from the entrance to the exit, and marks the short gaps it finds on the way.
 */
export function findTicketRoads(
  roads: Roads,
  used: Uint8Array,
  { plazas, tariffs }: Attachments,
): Set<number> {
  const tickets = new Set<number>(plazas.map((p) => p.road))
  let nodeCount = 0
  for (let i = 0; i < used.length; i++) {
    if (used[i] && (roads.toll[i] || roads.kind[i] === RAMP)) tickets.add(i)
    nodeCount = Math.max(nodeCount, roads.from[i] + 1, roads.to[i] + 1)
  }

  const roadOf = new Map(plazas.map((p) => [p.id, p.road]))
  const exitsOf = new Map<number, Set<number>>()
  for (const { plaza, entry } of tariffs) {
    const [from, to] = [roadOf.get(entry), roadOf.get(plaza)]
    if (plaza === entry || from === undefined || to === undefined) continue
    if (!used[from] || !used[to]) continue
    const exits = exitsOf.get(from)
    if (exits) exits.add(to)
    else exitsOf.set(from, new Set([to]))
  }

  const graph = buildAdjacency(roads, nodeCount, (row) => used[row] === 1)
  const best = new Uint32Array(nodeCount).fill(UNREACHED)
  const cameBy = new Int32Array(nodeCount)
  const gaps = new Set<number>()
  for (const [entry, exits] of exitsOf) {
    const touched = drive(roads.to[entry], new Set([...exits].map((road) => roads.from[road])))
    for (const exit of exits) {
      // Walk back, collecting ordinary streets until the next piece of toll road.
      let gap: number[] = []
      let meters = 0
      let node = roads.from[exit]
      while (best[node] !== UNREACHED && cameBy[node] >= 0) {
        const road = cameBy[node] >> 1
        if (tickets.has(road)) {
          if (meters <= LONGEST_GAP) for (const street of gap) gaps.add(street)
          gap = []
          meters = 0
        } else {
          gap.push(road)
          meters += roads.meters[road]
        }
        node = cameBy[node] & 1 ? roads.to[road] : roads.from[road]
      }
      if (meters <= LONGEST_GAP) for (const street of gap) gaps.add(street)
    }
    for (const node of touched) best[node] = UNREACHED
  }
  console.log(`${gaps.size} streets keep the ticket between toll roads`)
  for (const road of gaps) tickets.add(road)
  return tickets

  /** Dijkstra over the roads in use, until every target is reached. Returns the nodes it touched. */
  function drive(start: number, targets: Set<number>): number[] {
    const buckets: number[][] = [[start]]
    const touched = [start]
    best[start] = 0
    cameBy[start] = -1
    for (let now = 0; now < buckets.length && now <= LONGEST_TRIP && targets.size; now++) {
      const bucket = buckets[now]
      if (!bucket) continue
      for (const node of bucket) {
        if (best[node] !== now) continue
        targets.delete(node)
        for (let a = graph.first[node]; a < graph.first[node + 1]; a++) {
          const road = graph.road[a] >> 1
          const next = graph.head[a]
          const arrival = now + driveTime(roads.meters[road], roads.speed[road])
          if (arrival >= best[next]) continue
          if (best[next] === UNREACHED) touched.push(next)
          best[next] = arrival
          cameBy[next] = graph.road[a]
          ;(buckets[arrival] ??= []).push(next)
        }
      }
      buckets[now] = undefined as never
    }
    return touched
  }
}
