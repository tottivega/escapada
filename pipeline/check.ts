/**
 * Step 7. How much did simplifying cost?
 *
 * Compares trips on the network the browser gets with the same trips on INEGI's full one. Two of the
 * four attitudes to money were not used to choose the roads, so those are a fair test.
 *
 *   node pipeline/check.ts [origins]
 */
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { decodeNetwork, toGraph, TOLL_ROAD } from '../src/engine/network.ts'
import { leastCost, UNREACHED } from './network.ts'
import { loadRoutable, PESOS_PER_METER } from './routable.ts'

const [count = 200, part, parts = 1] = process.argv.slice(2).map(Number)
if (part === undefined) await summarize(3)
else compare()

interface Result {
  style: string
  /** Trips that exist on INEGI's network and not on ours. */
  lost: number
  /** How much longer (or dearer) each trip is, in percent. */
  extra: number[]
}

/** Splits the work among processes, because each one needs the whole network in memory. */
async function summarize(processes: number) {
  const outputs = await Promise.all(
    Array.from({ length: processes }, async (_, i) => {
      const { stdout } = await promisify(execFile)(
        process.execPath,
        [
          '--max-old-space-size=4000',
          fileURLToPath(import.meta.url),
          `${count}`,
          `${i}`,
          `${processes}`,
        ],
        { maxBuffer: 1 << 28 },
      )
      return stdout.trim().split('\n').filter(Boolean)
    }),
  )
  const styles = new Map<string, Result>()
  for (const line of outputs.flat()) {
    const { style, lost, extra }: Result = JSON.parse(line)
    const sum = styles.get(style) ?? { style, lost: 0, extra: [] }
    sum.lost += lost
    for (const x of extra) sum.extra.push(x)
    styles.set(style, sum)
  }
  console.table(
    [...styles.values()].map(({ style, lost, extra }) => {
      extra.sort((a, b) => a - b)
      const at = (share: number) => `${extra[Math.floor(share * (extra.length - 1))].toFixed(1)}%`
      const same = extra.filter((x) => x < 1).length / extra.length
      return {
        style,
        trips: extra.length,
        'less than 1% worse': `${(same * 100).toFixed(1)}%`,
        '95 of 100 within': at(0.95),
        '99 of 100 within': at(0.99),
        worst: at(1),
        lost,
      }
    }),
  )
}

function compare() {
  const read = (name: string) => readFileSync(new URL(`../public/data/${name}`, import.meta.url))

  const { roads, extras, graph: full, time } = loadRoutable()
  const network = decodeNetwork(gunzipSync(read('network.bin')))
  const small = toGraph(network)
  const smallNode = new Map<string, number>(
    JSON.parse(read('towns.json').toString()).towns.map((t: [string, string, number]) => [
      t[0],
      t[2],
    ]),
  )

  // Same middle price per plaza on both sides, so that only the roads differ.
  const prices = new Map<number, number[]>()
  for (const t of extras.tariffs) prices.set(t.plaza, [...(prices.get(t.plaza) ?? []), t.car])
  const middle = (id: number) => {
    const list = (prices.get(id) ?? [0]).sort((a, b) => a - b)
    return Math.max(0, list[list.length >> 1])
  }
  const priceOfRoad = new Map(extras.plazas.map((p) => [p.road, middle(p.id)]))
  const priceOfIndex = extras.plazas.map((p) => middle(p.id))

  const styles: [name: string, ticksPerPeso: number | 'free'][] = [
    ['fastest', 0],
    ['no tolls', 'free'],
    ['unseen: 120 pesos/h', 300],
    ['unseen: 500 pesos/h', 72],
  ]
  const HOURS = 8

  const towns = extras.towns
  // Spread over the list, which is ordered by state, so every region gets tested.
  const origins = Array.from(
    { length: count },
    (_, i) => towns[Math.floor(((i + 0.5) / count) * towns.length)],
  ).filter((_, i) => i % parts === part)

  for (const [name, style] of styles) {
    const price = (
      ticks: number,
      meters: number,
      toll: number | undefined,
      isTollRoad: boolean,
    ) => {
      if (style === 'free') return isTollRoad || toll !== undefined ? UNREACHED : ticks
      return ticks + Math.round(((toll ?? 0) + meters * PESOS_PER_METER) * style)
    }
    const fullCost = Uint32Array.from(full.road, (heading) => {
      const row = heading >> 1
      return price(time[row], roads.meters[row], priceOfRoad.get(row), Boolean(roads.toll[row]))
    })
    const smallCost = Uint32Array.from(small.arcLink, (heading) => {
      const link = heading >> 1
      const plaza = network.plaza[link]
      return price(
        network.time[link],
        network.meters[link],
        plaza ? priceOfIndex[plaza - 1] : undefined,
        Boolean(network.flags[link] & TOLL_ROAD),
      )
    })
    // Money raises the cost, so the limit in ticks grows with it.
    const limit = HOURS * 36000 * (style === 'free' ? 1 : 1 + style / 250)
    for (const origin of origins) {
      const start = smallNode.get(origin.key)
      if (start === undefined) {
        console.log(JSON.stringify({ style: name, lost: towns.length, extra: [] }))
        continue
      }
      const truth = leastCost(full, fullCost, origin.node, limit)
      const ours = leastCost(
        {
          nodeCount: small.nodeCount,
          first: small.firstArc,
          head: small.arcHead,
          alias: small.alias,
        },
        smallCost,
        start,
        limit * 1.5,
      )
      const extra: number[] = []
      let lost = 0
      for (const town of extras.towns) {
        const exact = truth[town.node]
        if (exact === UNREACHED || exact < 18000) continue
        const node = smallNode.get(town.key)
        const found = node === undefined ? UNREACHED : ours[node]
        if (found === UNREACHED) lost++
        else extra.push(((found - exact) / exact) * 100)
      }
      console.log(JSON.stringify({ style: name, lost, extra: extra.map((x) => +x.toFixed(2)) }))
    }
  }
}
