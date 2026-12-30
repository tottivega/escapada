import { readFileSync } from 'node:fs'
import type { Attachments } from './attach.ts'
import { splitTurns } from '../src/engine/turns.ts'
import { CACHE } from './columns.ts'
import { buildAdjacency, driveTime, loadRoads, type Adjacency, type Roads } from './network.ts'

export const loadAttachments = (): Attachments =>
  JSON.parse(readFileSync(new URL('attachments.json', CACHE), 'utf8'))

/** Applies forbidden turns, which INEGI lists as junction, road in and road out. */
export function applyBans(
  graph: Adjacency,
  roads: Roads,
  bans: Attachments['bans'],
): Adjacency & { alias: Uint32Array } {
  const split = splitTurns(
    { ...graph, heading: graph.road },
    bans.map(({ node, from, to }) => [
      from * 2 + (roads.to[from] === node ? 0 : 1),
      to * 2 + (roads.from[to] === node ? 0 : 1),
    ]),
    (heading) => (heading & 1 ? roads.from : roads.to)[heading >> 1],
  )
  return { ...split, road: split.heading }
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
