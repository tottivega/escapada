/**
 * Measures accuracy, part three: what it costs to ignore routes that save less than 3 pesos.
 * Searches from three cities with and without that rule, and compares when each sight can be reached
 * on four budgets.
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
    return BUDGETS.map(
      (budget) =>
        arrivals(labels, network.nodeCount, budget, FUEL_PER_METER, graph.alias)
          .time as Uint32Array,
    )
  })
  BUDGETS.forEach((_, i) => {
    for (const sight of sights) {
      if (exact[i][sight] === UNREACHED) continue
      if (quick[i][sight] === UNREACHED) lost++
      else later.push((quick[i][sight] - exact[i][sight]) / 600)
    }
  })
}
later.sort((a, b) => a - b)
const within = (share: number) => +later[Math.floor(later.length * share)].toFixed(1)
console.log({
  cases: later.length + lost,
  lost,
  'share within a minute': +(later.filter((m) => m < 1).length / later.length).toFixed(3),
  'minutes later, 95 of 100 within': within(0.95),
  '99 of 100 within': within(0.99),
  worst: within(1 - 1 / later.length),
})
