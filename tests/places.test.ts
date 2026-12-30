import { describe, expect, it } from 'vitest'
import {
  categorize,
  isBuilding,
  isOpen,
  sameName,
  samePlace,
  similarName,
  tidyAuthor,
  tidyBooth,
  tidyName,
  usefulWords,
} from '../pipeline/sights.ts'
import { compactForecast } from '../api/weather.ts'
import { niceness, type DayForecast } from '../src/data/forecast.ts'
import { findTowns, nearestTown, type Site, type Town } from '../src/data/load.ts'
import type { Category } from '../src/data/places.ts'
import { matchForecast, suggest } from '../src/data/suggest.ts'
import { duration, pesos } from '../src/i18n.ts'

const town = (name: string, people: number, more: Partial<Town> = {}): Town => ({
  key: name,
  name,
  municipality: '',
  state: 'Jalisco',
  node: 0,
  lon: -103,
  lat: 20,
  people,
  capital: false,
  ...more,
})
const site = (category: Category, fame = 0, more: Partial<Site> = {}): Site => ({
  id: 'x',
  name: 'x',
  category,
  node: 0,
  lon: -103,
  lat: 20,
  fame,
  beyond: 0,
  boat: false,
  ...more,
})
const clear: DayForecast = {
  date: '2026-12-30',
  min: 10,
  max: 25,
  rain: 0,
  gust: 10,
  sky: 'Despejado',
}

describe('names', () => {
  it('ignores accents, plurals and words every place has', () => {
    expect(similarName('Barrancas del Cobre', 'Barranca del Cobre')).toBe(1)
    expect(similarName('Zona arqueológica de Palenque', 'PALENQUE')).toBe(1)
    expect(sameName('Museo Regional de Cholula', 'Cholula')).toBe(true)
  })
  it('keeps different places apart', () => {
    expect(similarName('Catedral de Puebla', 'Catedral de Mérida')).toBe(0)
    expect(similarName('Museo', 'Museo de Arte Moderno')).toBe(0)
  })
  it('knows a place by its other name, but not its neighbor', () => {
    expect(samePlace('Volcán Nevado de Colima', 'Nevado de Colima')).toBe(true)
    expect(samePlace('Laguna de Bacalar', 'Lago de Bacalar')).toBe(true)
    expect(samePlace('Nevado de Colima', 'Volcán de Colima')).toBe(false)
    expect(samePlace('Tohcok', 'Toh Cok')).toBe(true)
  })
  it('fixes the names the catalogs get wrong', () => {
    expect(tidyName('Zona Arqueológica de Chichén ltzá')).toBe('Chichén Itzá')
    expect(tidyName('Zona Arqueológica de Tula')).toBe('Tula')
    expect(tidyName('Sala Tepeyanco<br> (abierto de acuerdo a programación)')).toBe(
      'Sala Tepeyanco',
    )
    expect(tidyName('Hotel Balneario La Cascada, S.A. de C.V.')).toBe('Hotel Balneario La Cascada')
    expect(isOpen('Museo del Valle de Xico (cerrado temporalmente)')).toBe(false)
    expect(isOpen('N/D')).toBe(false)
  })
  it('keeps only descriptions that tell something', () => {
    expect(usefulWords('localidad del municipio de Tonalá, en Chiapas', 'es')).toBeUndefined()
    expect(usefulWords('museo en Mérida', 'es')).toBeUndefined()
    expect(usefulWords('Museo de arte en la Ciudad de México, México', 'es')).toBeUndefined()
    expect(
      usefulWords('archaeological site in the Mexican state of Guerrero', 'en'),
    ).toBeUndefined()
    expect(usefulWords('museo del cacao en México', 'es')).toBe('museo del cacao en México')
    expect(usefulWords('human settlement in Oaxaca, Mexico, near Mitla', 'en')).toBeUndefined()
    expect(usefulWords('one of the great pyramids of the Maya', 'es')).toBeUndefined()
    expect(usefulWords('Iglesia barroca del siglo XVIII en Taxco.', 'es')).toBe(
      'Iglesia barroca del siglo XVIII en Taxco',
    )
  })
  it('tells a hotel from the mountain it is on', () => {
    expect(isBuilding('Hotel Amatlán')).toBe(true)
    expect(isBuilding('Mirador Torre del Caballero')).toBe(false)
    expect(isBuilding('Volcán Paricutín')).toBe(false)
  })
  it('finds beaches among the football fields', () => {
    expect(categorize('Lugar de Esparcimiento', '', 'Playa Balandra')).toBe('beach')
    expect(categorize('Lugar de Esparcimiento', '', 'Campo Playa Azul')).toBeUndefined()
  })
})

describe('forecast', () => {
  const row = {
    lat: '20.6',
    lon: '-103.3',
    ides: '14',
    idmun: '39',
    dloc: '20261231T00',
    tmax: '24.6',
    tmin: '9.2',
    probprec: '10',
    raf: '20',
    desciel: 'Despejado',
  }
  it('groups days by town, in order', () => {
    const [guadalajara] = compactForecast([row, { ...row, dloc: '20261230T00' }])
    expect(guadalajara.days.map((d) => d.date)).toEqual(['2026-12-30', '2026-12-31'])
    expect(guadalajara.days[0].max).toBe(25)
  })
  it('leaves out towns with missing numbers', () => {
    expect(compactForecast([{ ...row, tmax: '' }])).toEqual([])
    expect(compactForecast([{ ...row, lat: 'NA' }])).toEqual([])
  })
  it('prefers a dry mild day', () => {
    expect(niceness(clear)).toBeCloseTo(1)
    expect(niceness({ ...clear, rain: 90 })).toBeLessThan(0.5)
    expect(niceness({ ...clear, max: 41 })).toBeLessThan(niceness(clear))
  })
  it('does not borrow the weather of a faraway town', () => {
    const towns = [{ lat: 20.1, lon: -103, days: [clear] }]
    expect([...matchForecast([site('town'), site('beach', 0, { lat: 25 })], towns)]).toEqual([
      0, -1,
    ])
  })
})

describe('photo credits', () => {
  it.each([
    ['No machine-readable author provided. Diablote~commonswiki as', 'Diablote'],
    ['https://www.flickr.com/photos/eltb/', 'eltb, Flickr'],
    ['User:Gengiskanhg', 'Gengiskanhg'],
    ['self.', 'Wikimedia Commons'],
    ['Unknown author Unknown author', 'Wikimedia Commons'],
    ['Photograph by Mike Peel ( www.mikepeel.net ).', 'Mike Peel'],
    [
      'Bernardo García Alonso Persona que aparece en la foto=Eliseo',
      'Bernardo García Alonso Persona que aparece en la…',
    ],
    ['Adavyd', 'Adavyd'],
  ])('%s is %s', (raw, tidy) => expect(tidyAuthor(raw)).toBe(tidy))
})

describe('suggestions', () => {
  const sunny = () => clear
  it('leaves out what is too far', () => {
    expect(
      suggest([site('ruins'), site('ruins')], new Float32Array([50, 200]), 120, sunny),
    ).toEqual([0])
  })
  it('puts famous places first', () => {
    const order = suggest(
      [site('ruins'), site('ruins', 80)],
      new Float32Array([90, 90]),
      120,
      sunny,
    )
    expect(order).toEqual([1, 0])
  })
  it('prefers the dry side of the mountain', () => {
    const sites = [site('nature', 5), site('nature', 5)]
    const sky = (i: number) => (i === 0 ? { ...clear, rain: 95 } : clear)
    expect(suggest(sites, new Float32Array([90, 90]), 120, sky)).toEqual([1, 0])
  })
  it('puts an island behind a place with a road', () => {
    const sites = [site('beach', 20, { boat: true, beyond: 9 }), site('beach', 15)]
    expect(suggest(sites, new Float32Array([90, 90]), 120, sunny)).toEqual([1, 0])
  })
  it('does not take silence about the weather for good weather', () => {
    // Apart, or being the same trip would decide instead of the weather.
    const sites = [site('ruins', 30), site('ruins', 60, { lat: 21 }), site('beach', 0, { lat: 22 })]
    const sky = (i: number) => (i === 0 ? undefined : { ...clear, rain: 70 })
    expect(suggest(sites, new Float32Array([90, 90, 90]), 120, sky)[0]).toBe(1)
  })
  it('does not call an hour and a quarter too close, however long the day', () => {
    const sites = [site('ruins', 60), site('ruins', 40)]
    expect(suggest(sites, new Float32Array([75, 350]), 360, sunny)[0]).toBe(0)
  })
  it('prefers the shorter drive to the same thing', () => {
    const sites = [site('town', 30), site('town', 30, { lat: 21 })]
    expect(suggest(sites, new Float32Array([340, 100]), 360, sunny)[0]).toBe(1)
  })
  it('never hides a wonder of the world for being close', () => {
    const sites = [site('ruins', 60), site('ruins', 20), site('museum', 60)]
    const order = suggest(sites, new Float32Array([12, 80, 12]), 300, sunny)
    expect(order).toEqual([0, 1, 2])
  })
  it('does not fill the list with one spot', () => {
    const sites = [site('ruins', 60), site('water', 30), site('water', 5, { lat: 21 })]
    expect(suggest(sites, new Float32Array(3).fill(90), 120, sunny)).toEqual([0, 2, 1])
  })
  it('takes turns between kinds', () => {
    const apart = (kind: Category, fame: number, i: number) => site(kind, fame, { lat: 20 + i })
    const sites = [
      ...Array.from({ length: 6 }, (_, i) => apart('ruins', 60, i)),
      apart('beach', 20, 6),
      apart('nature', 20, 7),
    ]
    const top = suggest(sites, new Float32Array(8).fill(90), 120, sunny).slice(0, 5)
    expect(new Set(top.map((i) => sites[i].category)).size).toBe(3)
  })
})

describe('towns', () => {
  const towns = [
    town('León', 1_700_000),
    town('Nuevo León', 0),
    town('Mérida', 990_000, { state: 'Yucatán', lon: -89.6, lat: 21 }),
  ]
  it('finds towns without accents, the big ones first', () => {
    expect(findTowns(towns, 'leon').map((t) => t.name)).toEqual(['León', 'Nuevo León'])
    expect(findTowns(towns, 'yuca')[0].name).toBe('Mérida')
    expect(findTowns(towns, 'zzz')).toEqual([])
    expect(findTowns(towns, 'constructor')).toEqual([])
    expect(findTowns(towns, 'leon guanajuato zzz')).toEqual([])
  })
  it('forgives a typo', () => {
    expect(findTowns(towns, 'meridda').map((t) => t.name)).toEqual(['Mérida'])
    expect(findTowns(towns, 'nuevo lion').map((t) => t.name)).toEqual(['Nuevo León'])
  })
  it('finds the nearest one', () => {
    expect(nearestTown(towns, -89, 20.5)?.name).toBe('Mérida')
  })
  it('finds none for somebody abroad', () => {
    expect(nearestTown(towns, -3.7, 40.4)).toBeUndefined()
  })
})

it.each([
  ['Huitzo (79)', 'Huitzo'],
  ['Cuitláhuac A2', 'Cuitláhuac'],
  ['La Cuchilla P.C. 163', 'La Cuchilla'],
  ['No. 21 "Ojo de Agua"', 'Ojo de Agua'],
  ['Tampico (Directa)', 'Tampico (Directa)'],
  ['Zona 4 a Cancún', 'Zona 4 a Cancún'],
  ['N/D', 'Sayula - Cd. Guzmán'],
])('calls the booth %s %s', (name, tidy) => {
  expect(tidyBooth(name, 'Sayula - Cd. Guzmán')).toBe(tidy)
})

it('writes time and money the way people say them', () => {
  expect(duration(42)).toBe('42 min')
  expect(duration(118)).toBe('2 h')
  expect(duration(127)).toBe('2 h 05')
  expect(pesos(1234.4)).toBe('$1,234')
  expect(pesos(-35)).toBe('−$35')
})
