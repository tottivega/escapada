import { expect, it } from 'vitest'
import { readPrices } from '../pipeline/prices.ts'

type Plaza = Parameters<typeof readPrices>[0][number]
const plaza = (id: number, type: Plaza['type'], name = `${id}`, lat = 20): Plaza => ({
  id,
  name,
  stretch: '',
  road: id,
  type,
  lon: -100,
  lat,
})
const price = (list: ReturnType<typeof readPrices>, at: number, from: number) =>
  list.find((t) => t.plaza === at && t.entry === from)?.car

it('charges at the exit what INEGI says was paid at the entrance', () => {
  const list = readPrices(
    [plaza(1, 'entry'), plaza(2, 'exit')],
    [
      { plaza: 1, entry: 2, car: 80 },
      { plaza: 2, entry: 1, car: 0 },
    ],
  )
  expect(price(list, 2, 1)).toBe(80)
})

it('gives back part of what the entrance charged, and never more', () => {
  const plazas = [plaza(1, 'open'), plaza(2, 'open')]
  const refund = { plaza: 2, entry: 1, car: -40 }
  const flat = { plaza: 2, entry: 2, car: 70 }
  expect(price(readPrices(plazas, [{ plaza: 1, entry: 1, car: 100 }, flat, refund]), 2, 1)).toBe(
    -40,
  )
  // Nothing was paid before, so it can only be a discount.
  expect(price(readPrices(plazas, [flat, refund]), 2, 1)).toBe(30)
})

it('shares the exits between two booths of the same entrance, but not with a far one', () => {
  const plazas = [
    plaza(1, 'entry', 'Norte'),
    plaza(2, 'entry', 'Norte', 20.005),
    plaza(3, 'entry', 'Norte', 21),
    plaza(4, 'exit'),
  ]
  const list = readPrices(plazas, [{ plaza: 4, entry: 1, car: 90 }])
  expect(price(list, 4, 2)).toBe(90)
  expect(price(list, 4, 3)).toBeUndefined()
})
