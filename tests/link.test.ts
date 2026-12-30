import { expect, it } from 'vitest'
import { readLink } from '../src/ui/link.ts'

it('starts in Mexico City with nothing in the link', () => {
  expect(readLink('')).toEqual({
    town: '090150001',
    friend: undefined,
    hours: 3,
    budget: 1200,
    car: { kmPerLiter: 13, pesosPerLiter: 24 },
    site: undefined,
  })
})

it('reads what a shared link says', () => {
  const link = '?desde=140390001&con=090150001&horas=4.5&pesos=2500&kml=18&litro=25.5&lugar=z68'
  expect(readLink(link)).toEqual({
    town: '140390001',
    friend: '090150001',
    hours: 4.5,
    budget: 2500,
    car: { kmPerLiter: 18, pesosPerLiter: 25.5 },
    site: 'z68',
  })
})

it('ignores what makes no sense', () => {
  const { hours, budget, car } = readLink('?horas=&pesos=mucho&kml=0')
  expect([hours, budget, car.kmPerLiter]).toEqual([3, 1200, 3])
  expect(readLink('?horas=99&pesos=1').hours).toBe(8)
  expect(readLink('?horas=99&pesos=1').budget).toBe(100)
})

it('stays on the steps of the sliders', () => {
  expect(readLink('?horas=1.999&pesos=1234')).toMatchObject({ hours: 2, budget: 1250 })
})

it('does not send two people from the same town to meet', () => {
  expect(readLink('?desde=140390001&con=140390001').friend).toBeUndefined()
})
