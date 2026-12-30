/**
 * Measures accuracy, part three: what it costs to ignore routes that save less than 3 pesos.
 * Searches from three cities with and without that rule, and compares when each sight can be reached
 * on four budgets, and the price of the cheapest way to get there. The rule applies at every junction,
 * so along a route the price error can add up to more than 3 pesos.
 *
 *   node pipeline/check-shortcut.ts
 */
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Tolls } from '../src/engine/graph.ts'
import { decodeNetwork, toGraph } from '../src/engine/network.ts'
import { arrivals, search, UNREACHED } from '../src/engine/search.ts'

const CITIES = { '090150001': 'Mexico City', '140390001': 'Guadalajara', '200670001': 'Oaxaca' }
/** Pesos, one way. */
const BUDGETS = [150, 300, 600, 1000]
const FUEL_PER_METER = 24 / 13 / 1000

const read = (name: string) => readFileSync(new URL(`../public/data/${name}`, import.meta.url))
const json = (name: string) => JSON.parse(read(name).toString())
const network = decodeNetwork(gunzipSync(read('network.bin')))
const graph = toGraph(network)
const tolls = new Tolls(
  json('tolls.json').tariffs.map(([plaza, entry, car]: number[]) => ({ plaza, entry, car })),
)
const sights: number[] = json('sites.json').map((site: unknown[]) => site[3])

const later: number[] = []
const dearer: number[] = []
let lost = 0
for (const [key, name] of Object.entries(CITIES)) {
  const node = json('towns.json').towns.find((town: unknown[]) => town[0] === key)[2]
  const [exact, quick] = [0, 3].map((minSaving) => {
    const start = performance.now()
    const labels = search(graph, tolls, [{ node, time: 0, meters: 0 }], {
      maxTime: 8 * 36_000,
      maxMoney: 2500,
      fuelPerMeter: FUEL_PER_METER,
      minSaving,
    })
    const seconds = ((performance.now() - start) / 1000).toFixed(1)
    console.log(`${name}, saving ${minSaving}: ${labels.count} routes in ${seconds} s`)
    const times = BUDGETS.map(
      (budget) => arrivals(labels, network.nodeCount, budget, FUEL_PER_METER, graph.alias).time,
    )
    const cheapest = new Float64Array(network.nodeCount).fill(Infinity)
    for (let i = 0; i < labels.count; i++) {
      const at = graph.alias[labels.node[i]]
      cheapest[at] = Math.min(cheapest[at], labels.toll[i] + labels.meters[i] * FUEL_PER_METER)
    }
    return { times, cheapest }
  })
  for (const sight of sights)
    if (quick.cheapest[sight] < Infinity) dearer.push(quick.cheapest[sight] - exact.cheapest[sight])
  BUDGETS.forEach((_, i) => {
    for (const sight of sights) {
      if (exact.times[i][sight] === UNREACHED) continue
      if (quick.times[i][sight] === UNREACHED) lost++
      else later.push((quick.times[i][sight] - exact.times[i][sight]) / 600)
    }
  })
}
later.sort((a, b) => a - b)
dearer.sort((a, b) => a - b)
const at = (list: number[], share: number) =>
  +list[Math.floor((list.length - 1) * share)].toFixed(1)
console.log({
  cases: later.length + lost,
  lost,
  'share within a minute': +(later.filter((m) => m < 1).length / later.length).toFixed(3),
  'minutes later, 95 of 100 within': at(later, 0.95),
  '99 of 100 within': at(later, 0.99),
  worst: at(later, 1),
  'pesos more for the cheapest way, half within': at(dearer, 0.5),
  '95 of 100': at(dearer, 0.95),
  'worst price': at(dearer, 1),
})
