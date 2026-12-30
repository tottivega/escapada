/**
 * Measures accuracy, part two: tolls. Drives from every entrance of a closed toll road to every exit
 * that lists a price for it, and compares what the search charges with INEGI's price.
 *
 *   node pipeline/check-tolls.ts
 */
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Tolls } from '../src/engine/graph.ts'
import { decodeNetwork, toGraph } from '../src/engine/network.ts'
import { search } from '../src/engine/search.ts'

const read = (name: string) => readFileSync(new URL(`../public/data/${name}`, import.meta.url))
const network = decodeNetwork(gunzipSync(read('network.bin')))
const { plazas, tariffs } = JSON.parse(read('tolls.json').toString()) as {
  plazas: string[]
  tariffs: [plaza: number, entry: number, car: number][]
}
const graph = toGraph(network)
const tolls = new Tolls(tariffs.map(([plaza, entry, car]) => ({ plaza, entry, car })))
const linkOf = new Map<number, number>()
network.plaza.forEach((plaza, link) => plaza && linkOf.set(plaza, link))

const byEntry = new Map<number, [plaza: number, price: number][]>()
for (const [plaza, entry, price] of tariffs) {
  if (plaza === entry || !linkOf.has(plaza) || !linkOf.has(entry)) continue
  const list = byEntry.get(entry)
  if (list) list.push([plaza, price])
  else byEntry.set(entry, [[plaza, price]])
}

const HOUR = 36_000
const tally = { right: 0, dearer: 0, cheaper: 0, unreached: 0 }
const wrong: Record<string, string | number>[] = []
for (const [entry, list] of byEntry) {
  const start = network.a[linkOf.get(entry)!]
  // Everybody goes through the entrance.
  const arcTime = graph.arcTime.slice()
  for (let arc = graph.firstArc[start]; arc < graph.firstArc[start + 1]; arc++)
    if (graph.arcPlaza[arc] !== entry) arcTime[arc] = 10 * HOUR
  const labels = search({ ...graph, arcTime }, tolls, [{ node: start, time: 0, meters: 0 }], {
    maxTime: 5 * HOUR,
    maxMoney: 1e6,
    fuelPerMeter: 0,
    // So large that only the fastest way to each place is kept.
    minSaving: 1e7,
  })
  for (const [plaza, listed] of list) {
    const link = linkOf.get(plaza)!
    let paid: number | undefined
    for (let i = 0; i < labels.count; i++) {
      const parent = labels.parent[i]
      if (parent < 0 || graph.alias[labels.node[i]] !== network.b[link]) continue
      if (graph.alias[labels.node[parent]] !== network.a[link]) continue
      paid = labels.toll[i] - labels.toll[parent]
      break
    }
    if (paid === undefined) tally.unreached++
    else if (Math.abs(paid - listed) < 0.5) tally.right++
    else {
      tally[paid > listed ? 'dearer' : 'cheaper']++
      wrong.push({ from: plazas[entry - 1], to: plazas[plaza - 1], entry, plaza, listed, paid })
    }
  }
}
console.log(tally)
if (process.argv.includes('--list')) console.table(wrong)
