import { expect, it } from 'vitest'
import type { Labels } from '../src/engine/search.ts'
import { bestValue, worthShowing, type Way } from '../src/engine/value.ts'

const ways = (...pairs: [minutes: number, cost: number][]): Way[] =>
  pairs.map(([minutes, cost], label) => ({ label, minutes, cost }))
const shown = (all: Way[], budget: number) => worthShowing(all, budget).map((w) => w.label)

it('does not offer to pay a lot more to arrive a little earlier', () => {
  expect(shown(ways([85, 350], [90, 144]), 600)).toEqual([1])
})

it('offers the fastest, the recommended and the cheapest', () => {
  expect(shown(ways([60, 900], [90, 500], [93, 400], [180, 100]), 600)).toEqual([0, 2, 3])
})

it('does not offer a much slower road to save a few coins', () => {
  expect(shown(ways([95, 336], [110, 238], [145, 230]), 600)).toEqual([0, 1])
})

it('has something to show when nothing is affordable', () => {
  expect(shown(ways([60, 900], [90, 500]), 100)).toEqual([0, 1])
  expect(shown([], 100)).toEqual([])
})

it('recommends in the list what it recommends on the page', () => {
  let seed = 3
  const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n
  for (let round = 0; round < 500; round++) {
    const all: Way[] = []
    let [minutes, cost] = [30, 1000]
    for (let label = 0; label < 1 + random(12) && cost > 0; label++) {
      all.push({ label, minutes, cost })
      minutes += 1 + random(9)
      cost -= 1 + random(200)
    }
    const budget = random(1100)
    const labels = {
      count: all.length,
      node: new Uint32Array(all.length),
      time: Uint32Array.from(all, (w) => w.minutes),
    } as Labels
    const fastest = all.findIndex((w) => w.cost <= budget)
    const [listed] = bestValue(
      labels,
      Int32Array.of(fastest),
      Uint32Array.of(0),
      (i) => all[i].cost,
      5,
    )
    const onPage = worthShowing(all, budget).find((w) => w.cost <= budget)
    expect(onPage?.label ?? -1).toBe(listed)
  }
})
