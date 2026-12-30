import { readFileSync } from 'node:fs'
import type { Attachments } from './attach.ts'
import { CACHE } from './columns.ts'
import { buildAdjacency, driveTime, loadRoads, type Adjacency, type Roads } from './network.ts'

export const loadAttachments = (): Attachments =>
  JSON.parse(readFileSync(new URL('attachments.json', CACHE), 'utf8'))

/**
 * Applies banned turns by splitting nodes. If turning from road A into road B is forbidden at a
 * junction, road A is rerouted to a copy of the junction whose exits are the same minus B. Searches
 * then respect the ban without knowing bans exist. `alias` maps each copy back to its junction.
 */
export function applyBans(
  graph: Adjacency,
  roads: Roads,
  bans: Attachments['bans'],
): Adjacency & { alias: Uint32Array } {
  // Arc by which a road enters or leaves a node, as `row * 2 + backwards`.
  const entering = (row: number, node: number) => row * 2 + (roads.to[row] === node ? 0 : 1)
  const leaving = (row: number, node: number) => row * 2 + (roads.from[row] === node ? 0 : 1)

  const banned = new Map<number, { node: number; exits: Set<number> }>()
  for (const { node, from, to } of bans) {
    const key = entering(from, node)
    let entry = banned.get(key)
    if (!entry) banned.set(key, (entry = { node, exits: new Set() }))
    entry.exits.add(leaving(to, node))
  }

  const copies = [...banned.entries()]
  const copyOf = new Map(copies.map(([key], i) => [key, graph.nodeCount + i]))
  const nodeCount = graph.nodeCount + copies.length
  const alias = new Uint32Array(nodeCount)
  for (let i = 0; i < graph.nodeCount; i++) alias[i] = i

  const head = graph.head.slice()
  for (let a = 0; a < head.length; a++) {
    const copy = copyOf.get(graph.road[a])
    if (copy !== undefined) head[a] = copy
  }

  const extraHead: number[] = []
  const extraRoad: number[] = []
  const first = new Uint32Array(nodeCount + 1)
  first.set(graph.first)
  copies.forEach(([, { node, exits }], i) => {
    alias[graph.nodeCount + i] = node
    for (let a = graph.first[node]; a < graph.first[node + 1]; a++) {
      if (exits.has(graph.road[a])) continue
      extraHead.push(head[a])
      extraRoad.push(graph.road[a])
    }
    first[graph.nodeCount + i + 1] = head.length + extraHead.length
  })

  return {
    nodeCount,
    first,
    head: concat(head, extraHead),
    road: concat(graph.road, extraRoad),
    alias,
  }
}

function concat(a: Uint32Array, b: number[]) {
  const c = new Uint32Array(a.length + b.length)
  c.set(a)
  c.set(b, a.length)
  return c
}

/** What driving costs in fuel when choosing which roads to keep: 24 pesos a liter, 13 km a liter. */
export const PESOS_PER_METER = 24 / 13 / 1000

/** The whole country, ready to search: every road, with banned turns applied. */
export function loadRoutable() {
  const roads = loadRoads()
  const extras = loadAttachments()
  let highest = 0
  for (let i = 0; i < roads.from.length; i++)
    highest = Math.max(highest, roads.from[i], roads.to[i])
  const graph = applyBans(buildAdjacency(roads, highest + 1), roads, extras.bans)
  const time = new Uint32Array(roads.from.length)
  for (let i = 0; i < time.length; i++) time[i] = driveTime(roads.meters[i], roads.speed[i])
  return { roads, extras, graph, time }
}
