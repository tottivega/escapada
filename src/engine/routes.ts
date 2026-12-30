import { FERRY, UNPAVED, type Network, type RoutableGraph } from './network.ts'
import type { RouteOption } from './protocol.ts'
import { trace, UNREACHED, type Labels } from './search.ts'
import { worthShowing, type Way } from './value.ts'

export const TICKS_PER_MINUTE = 600

export interface World {
  network: Network
  graph: RoutableGraph
  plazaNames: string[]
}

/** Every sensible way to get to a node, from fastest to cheapest. */
export function waysTo(
  world: World,
  trip: { labels: Labels; fuelPerMeter: number },
  node: number,
  budget: number,
): RouteOption[] {
  const { labels, fuelPerMeter } = trip
  const { graph } = world
  const options: Way[] = []
  let cheapest = Infinity
  for (let i = 0; i < labels.count; i++) {
    if (graph.alias[labels.node[i]] !== node) continue
    const cost = labels.toll[i] + labels.meters[i] * fuelPerMeter
    if (cost >= cheapest) continue
    cheapest = cost
    options.push({ label: i, cost, minutes: labels.time[i] / TICKS_PER_MINUTE })
  }
  return worthShowing(options, budget / 2).map((way) => ({
    fastest: way === options[0],
    cheapest: way === options.at(-1),
    ...describe(world, trip.labels, way.label, fuelPerMeter),
  }))
}

function describe(
  { network, graph, plazaNames }: World,
  labels: Labels,
  label: number,
  fuelPerMeter: number,
): Omit<RouteOption, 'fastest' | 'cheapest'> {
  const route = trace(labels, label)
  const path: [number, number][] = []
  const plazas: RouteOption['plazas'] = []
  let unpaved = 0
  let ferry = false
  const { lon, lat, shapeStart, shape, flags, meters, plaza } = network
  const origin = graph.alias[labels.node[route[0]]]
  path.push([lon[origin] / 1e5, lat[origin] / 1e5])
  for (let i = 1; i < route.length; i++) {
    const heading = headingBetween(graph, labels, route[i - 1], route[i])
    const link = heading >> 1
    if (flags[link] & UNPAVED) unpaved += meters[link]
    if (flags[link] & FERRY) ferry = true
    const paid = labels.toll[route[i]] - labels.toll[route[i - 1]]
    if (plaza[link] && paid !== 0) plazas.push({ name: plazaNames[plaza[link] - 1], price: paid })
    const bends: [number, number][] = []
    for (let p = shapeStart[link]; p < shapeStart[link + 1]; p++)
      bends.push([shape[p * 2] / 1e5, shape[p * 2 + 1] / 1e5])
    if (heading & 1) bends.reverse()
    const end = graph.alias[labels.node[route[i]]]
    path.push(...bends, [lon[end] / 1e5, lat[end] / 1e5])
  }
  return {
    minutes: labels.time[label] / TICKS_PER_MINUTE,
    km: labels.meters[label] / 1000,
    toll: labels.toll[label],
    fuel: labels.meters[label] * fuelPerMeter,
    unpavedKm: unpaved / 1000,
    ferry,
    plazas,
    path,
  }
}

/**
 * When the routes that end at these labels get onto each road, by heading: twice the link, plus one
 * against its direction. The earliest route counts.
 */
export function passing(
  graph: RoutableGraph,
  linkCount: number,
  labels: Labels,
  ...ends: Int32Array[]
): Uint32Array {
  const entered = new Uint32Array(linkCount * 2).fill(UNREACHED)
  const seen = new Uint8Array(labels.count)
  for (const list of ends)
    for (let e = 0; e < list.length; e++) {
      // Routes share most of their way, so each one is followed only up to where another went.
      for (let i = list[e]; i >= 0 && !seen[i]; i = labels.parent[i]) {
        seen[i] = 1
        const from = labels.parent[i]
        if (from < 0) break
        const heading = headingBetween(graph, labels, from, i)
        entered[heading] = Math.min(entered[heading], labels.time[from])
      }
    }
  return entered
}

/** The road, and its direction, that took the route from one label to the next. */
function headingBetween(graph: RoutableGraph, labels: Labels, from: number, to: number): number {
  const node = labels.node[from]
  const took = labels.time[to] - labels.time[from]
  const length = labels.meters[to] - labels.meters[from]
  for (let arc = graph.firstArc[node]; arc < graph.firstArc[node + 1]; arc++)
    if (
      graph.arcHead[arc] === labels.node[to] &&
      graph.arcTime[arc] === took &&
      graph.arcMeters[arc] === length
    )
      return graph.arcLink[arc]
  throw new Error('route is not connected')
}
