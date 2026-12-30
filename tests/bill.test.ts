import { expect, test } from 'vitest'
import { billOf, roundTrip } from '../src/engine/bill.ts'

test('a bill adds up, and there and back is twice the way there', () => {
  for (const [prices, fuel] of [
    [[116], 87.4],
    [[], 235.5],
    [[140.13, 91.59, 47.55], 0.2],
    [[347, -96], 118.72],
  ] as const) {
    const plazas = prices.map((price) => ({ name: '', price }))
    const toll = prices.reduce((sum: number, price) => sum + price, 0)
    const bill = billOf({ toll, fuel, plazas })
    expect(bill.tolls.reduce((sum, price) => sum + price, 0) + bill.fuel).toBe(bill.oneWay)
    expect(bill.roundTrip).toBe(2 * bill.oneWay)
    expect(bill.roundTrip).toBe(roundTrip(toll + fuel))
  }
})

test('what fits the budget never shows more than the budget', () => {
  for (let budget = 100; budget <= 5000; budget += 50)
    expect(roundTrip(budget / 2)).toBeLessThanOrEqual(budget)
})
