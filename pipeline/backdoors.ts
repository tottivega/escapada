import type { Attachments } from './attach.ts'
import { KINDS } from './kinds.ts'
import { buildAdjacency, driveTime, type Roads } from './network.ts'

const RAMP = KINDS.indexOf('Enlace')
const HIGHWAY = KINDS.indexOf('Carretera')
/** How far up and down the toll road to look for a way around the booth, in meters. */
const STRETCH = 10_000
/** Longer ways around are not a trick to skip the booth, but another road. In tenths of a second. */
const LONGEST_DETOUR = 15 * 600

/**
 * INEGI draws some streets straight onto the lanes of a toll road, with no ramp. Most of the time it
 * makes no difference, but next to a booth it does: the cheapest route leaves the toll road, crosses a
 * few blocks and gets back on just after paying nothing. No toll road works like that, so this finds
 * the streets that make it possible, and forbids the turn onto the toll road away from the booth.
 * Getting back on by a real ramp or by another highway is fine.
 */
export function findBackDoors(roads: Roads, plazas: Attachments['plazas']): Attachments['bans'] {
  let nodeCount = 0
  for (let i = 0; i < roads.from.length; i++)
    nodeCount = Math.max(nodeCount, roads.from[i] + 1, roads.to[i] + 1)
  const tollRoads = buildAdjacency(roads, nodeCount, (row) => roads.toll[row] === 1)
  const freeRoads = buildAdjacency(roads, nodeCount, (row) => roads.toll[row] === 0)
  const booths = new Set(plazas.map((p) => p.road))
  // The same toll roads, against traffic.
  const backwards = new Map<number, number[]>()
  for (let node = 0; node < nodeCount; node++)
    for (let a = tollRoads.first[node]; a < tollRoads.first[node + 1]; a++) {
      const list = backwards.get(tollRoads.head[a])
      if (list) list.push(node, tollRoads.road[a])
      else backwards.set(tollRoads.head[a], [node, tollRoads.road[a]])
    }

  const found = new Map<string, Attachments['bans'][number]>()
  for (const plaza of plazas) {
    const row = plaza.road
    if (!roads.toll[row]) continue
    const directions = [[roads.from[row], roads.to[row]]]
    if (!roads.oneWay[row]) directions.push([roads.to[row], roads.from[row]])
    for (const [start, end] of directions) {
      const after = along(end, (node, visit) => {
        for (let a = tollRoads.first[node]; a < tollRoads.first[node + 1]; a++)
          visit(tollRoads.head[a], tollRoads.road[a] >> 1)
      })
      const before = along(start, (node, visit) => {
        const list = backwards.get(node) ?? []
        for (let i = 0; i < list.length; i += 2) visit(list[i], list[i + 1] >> 1)
      })
      for (const node of before.keys()) after.delete(node)
      for (const [node, street] of detours(before, after))
        if (isStreet(street) && backwards.has(node))
          for (let a = tollRoads.first[node]; a < tollRoads.first[node + 1]; a++) {
            const lane = tollRoads.road[a] >> 1
            if ((after.get(tollRoads.head[a]) ?? 0) > after.get(node)!)
              found.set(`${street} ${lane}`, { node, from: street, to: lane })
          }
    }
  }
  return [...found.values()]

  /** Major roads do join some toll roads without a ramp, mostly in the north. */
  function isStreet(row: number) {
    if (roads.kind[row] === RAMP) return false
    return roads.kind[row] !== HIGHWAY && roads.scale[row] > 2
  }

  /** Junctions of the toll road on one side of the booth. */
  function along(
    start: number,
    next: (node: number, visit: (node: number, row: number) => void) => void,
  ): Map<number, number> {
    const meters = new Map([[start, 0]])
    // A set in order of discovery is enough: toll roads hardly branch.
    for (const [node, driven] of meters)
      next(node, (other, row) => {
        const total = driven + roads.meters[row]
        if (!booths.has(row) && !meters.has(other) && total <= STRETCH) meters.set(other, total)
      })
    return meters
  }

  /** Every way back to the toll road over free roads, as junction and last road. */
  function detours(starts: Map<number, number>, goals: Map<number, number>): [number, number][] {
    const best = new Map<number, number>()
    const buckets: number[][] = [[...starts.keys()]]
    for (const node of starts.keys()) best.set(node, 0)
    const result: [number, number][] = []
    for (let now = 0; now < buckets.length; now++) {
      for (const node of buckets[now] ?? []) {
        if (best.get(node) !== now) continue
        if (goals.has(node)) continue
        for (let a = freeRoads.first[node]; a < freeRoads.first[node + 1]; a++) {
          const row = freeRoads.road[a] >> 1
          const next = freeRoads.head[a]
          const arrival = now + driveTime(roads.meters[row], roads.speed[row])
          if (arrival > LONGEST_DETOUR) continue
          if (goals.has(next)) result.push([next, row])
          if (arrival >= (best.get(next) ?? Infinity)) continue
          best.set(next, arrival)
          ;(buckets[arrival] ??= []).push(next)
        }
      }
    }
    return result
  }
}
