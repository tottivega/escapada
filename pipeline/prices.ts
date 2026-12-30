import { kmBetween } from '../src/data/geo.ts'
import type { Attachments } from './attach.ts'

/**
 * Makes sense of INEGI's list of tolls. Each row has the plaza that charges, the one where the driver
 * got on, and the price. Three things in it cannot be taken literally:
 *
 * - Drivers who said at the entrance how far they are going pay there, and the exit lists a zero.
 *   Moving the charge to the exit gives the same total without having to guess the future.
 * - Some entrances have two plazas in a row, and each lists the exits that the other one forgot. Their
 *   tickets are good for the same trips.
 * - Refunds are negative, and give back part of what the entrance charged. Where it charged nothing,
 *   the only reading that makes sense is a discount on the flat price.
 */
export function readPrices(
  plazas: Attachments['plazas'],
  tariffs: Attachments['tariffs'],
): Attachments['tariffs'] {
  const all = [...tariffs]
  const listed = new Map(all.map((t) => [`${t.plaza} ${t.entry}`, t.car]))
  const priceOf = (plaza: number, entry: number) => listed.get(`${plaza} ${entry}`) ?? 0

  for (const a of plazas)
    for (const b of plazas) {
      if (a === b || a.type !== 'entry' || b.type !== 'entry' || a.name !== b.name) continue
      if (kmBetween(a, b) > 1) continue
      for (const { plaza, entry, car } of [...all]) {
        if (entry !== a.id || plaza === a.id || listed.has(`${plaza} ${b.id}`)) continue
        listed.set(`${plaza} ${b.id}`, car)
        all.push({ plaza, entry: b.id, car })
      }
    }

  return all.map(({ plaza, entry, car }) => {
    if (car === 0 && plaza !== entry) return { plaza, entry, car: priceOf(entry, plaza) }
    if (car >= 0) return { plaza, entry, car }
    if (plaza === entry) return { plaza, entry, car: 0 }
    const isRefund = priceOf(entry, entry) >= -car
    return { plaza, entry, car: isRefund ? car : Math.max(0, priceOf(plaza, plaza) + car) }
  })
}
