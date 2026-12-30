/**
 * What a trip costs, in whole pesos. Everything on screen comes from here, so that the rows of a bill
 * add up and going there and back is twice the way there.
 */
import type { RouteOption } from './protocol.ts'

export const roundTrip = (oneWay: number) => 2 * Math.round(oneWay)

export function billOf(way: Pick<RouteOption, 'toll' | 'fuel' | 'plazas'>) {
  const oneWay = Math.round(way.toll + way.fuel)
  const tolls = way.plazas.map((plaza) => Math.round(plaza.price))
  // A few tolls have cents. Gas is the estimate here, so it takes what rounding leaves.
  const fuel = oneWay - tolls.reduce((sum, price) => sum + price, 0)
  return { tolls, fuel, oneWay, roundTrip: 2 * oneWay }
}
