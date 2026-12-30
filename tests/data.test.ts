/** Checks the files that the app ships, not the code that makes them. */
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { findTowns, type Town } from '../src/data/load.ts'
import { kmBetween } from '../src/data/geo.ts'
import { CATEGORIES, type Category } from '../src/data/places.ts'
import { suggest } from '../src/data/suggest.ts'
import { Tolls } from '../src/engine/graph.ts'
import { decodeNetwork, FERRY, landmasses, toGraph } from '../src/engine/network.ts'
import { waysTo } from '../src/engine/routes.ts'
import { arrivals, search } from '../src/engine/search.ts'

const read = (name: string) => readFileSync(new URL(`../public/data/${name}`, import.meta.url))
const json = (name: string) => JSON.parse(read(name).toString())
type Row = [string, string, string, number, number, number, number, beyond?: number, boat?: 1]

const network = decodeNetwork(gunzipSync(read('network.bin')))
const sites: Row[] = json('sites.json')
const towns: [string, string, number, number, number][] = json('towns.json').towns
const town = (key: string) => towns.find((t) => t[0] === key)!
const named = (name: string) => sites.filter((s) => s[1] === name)

describe('places', () => {
  it('have the towns people take trips to', () => {
    const wanted = 'San Miguel de Allende|Taxco|Guanajuato|Valle de Bravo|Tepoztlán|Tequila|Bernal'
    for (const name of wanted.split('|')) expect(named(name), name).toHaveLength(1)
  })
  it('stand next to the road they hang from, or say how far it is', () => {
    const lost = sites.filter(([, , , node, lon, lat, , beyond = 0]) => {
      const x = (network.lon[node] / 1e5 - lon) * 111.3 * Math.cos((lat * Math.PI) / 180)
      const y = (network.lat[node] / 1e5 - lat) * 111.3
      return Math.hypot(x, y) > beyond + 6
    })
    expect(lost.map((s) => s[1])).toEqual([])
  })
  it('need a boat when they are islands without roads', () => {
    for (const name of ['Yaxchilán', 'Islas Marietas', 'Archipiélago Espíritu Santo']) {
      expect(named(name).length, name).toBeGreaterThan(0)
      for (const site of named(name)) expect(site[8], name).toBe(1)
    }
    expect(sites.filter((s) => s[8]).length).toBeGreaterThan(20)
  })
  it('have the cities, beaches and wonders that everybody knows', () => {
    const wanted =
      'Mérida|Guadalajara|Acapulco|Puerto Vallarta|Cancún|Puerto Escondido|La Paz|Teotihuacán|' +
      "Chichén Itzá|Monte Albán|Playa Balandra|Sian Ka'an|Tulum|Valle de Guadalupe"
    for (const name of wanted.split('|')) expect(named(name).length, name).toBeGreaterThan(0)
    for (const name of ['Playa Balandra', 'Playa Pichilingue', 'Acapulco'])
      expect(named(name)[0][2], name).toBe('beach')
    // Two official lists, two spellings, one ruin.
    for (const name of ['El Vallecito', 'Boca de Potrerillos']) expect(named(name)).toHaveLength(1)
  })
  it('tell their own story, and not the one of a neighbor with the same name', () => {
    const stories: Record<string, [photo: unknown, es?: string, en?: string]> = json('stories.json')
    for (const [id, name] of sites) {
      const [, es = '', en = ''] = stories[id] ?? []
      expect(`${es} ${en}`, name).not.toMatch(
        /estación del metro|metro station|estadio de|stadium|\bbatalla\b|human settlement|despoblado/i,
      )
    }
  })
  it('are not on the list twice', () => {
    const plain = (name: string) =>
      name
        .normalize('NFD')
        .replace(/[^a-z]/gi, '')
        .toLowerCase()
    const alike = new Map<string, typeof sites>()
    const twice: string[] = []
    for (const site of sites) {
      const [, name, kind, , lon, lat] = site
      const key = `${kind} ${plain(name)}`
      const others = alike.get(key) ?? []
      if (others.some((o) => kmBetween({ lon, lat }, { lon: o[4], lat: o[5] }) < 3))
        twice.push(name)
      alike.set(key, [...others, site])
    }
    expect(twice).toEqual([])
  })
  it('have a name, a kind and an id of their own', () => {
    expect(new Set(sites.map((s) => s[0])).size).toBe(sites.length)
    for (const [id, name, category] of sites) {
      expect(name, id).toMatch(/^[\p{L}\p{N}¿¡"“«]/u)
      expect(name, id).not.toMatch(/<|^N\/D$|cerrad[oa]\b/)
      expect(CATEGORIES).toContain(category)
    }
  })
})

describe('the search box', () => {
  const file = json('towns.json')
  const all = file.towns.map(([key, name, node, lon, lat, people, municipality]: any[]): Town => ({
    key,
    name,
    municipality,
    state: file.states[key.slice(0, 2)],
    node,
    lon,
    lat,
    people: people ?? 0,
    capital: false,
  }))
  it.each([
    ['cdmx', '090150001'],
    ['DF', '090150001'],
    ['ciudad de mexico', '090150001'],
    ['cd juarez', '080370001'],
    ['cd. obregon', '260180001'],
    ['ciudad victoria', '280410001'],
    ['monterrey nl', '190390001'],
    ['Guadalajara, Jalisco', '140390001'],
    ['guadalajara jalisco', '140390001'],
    ['jalapa', '300870001'],
    ['puerto escondido', '203180009'],
    ['san luis', '240280001'],
    ['la paz bcs', '030030001'],
    ['playa del carmen', '230080001'],
    ['merida', '310500001'],
    ['qro', '220140001'],
    ['gdl', '140390001'],
    ['mty', '190390001'],
    ['leon gto', '110200001'],
    ['pto vallarta', '140670001'],
    ['toluca edo. mex.', '151060001'],
    ['monterey', '190390001'],
  ])('understands %s', (typed, key) => {
    expect(findTowns(all, typed)[0]?.key).toBe(key)
  })
})

describe('the road network', () => {
  const tolls = new Tolls(
    json('tolls.json').tariffs.map(([plaza, entry, car]: number[]) => ({ plaza, entry, car })),
  )
  const graph = toGraph(network)
  const fuelPerMeter = 24 / 13000
  const drive = (key: string) =>
    search(graph, tolls, [{ node: town(key)[2], time: 0, meters: 0 }], {
      maxTime: 6 * 36000,
      maxMoney: 2500,
      fuelPerMeter,
      minSaving: 3,
    })
  const from = (key: string, money = 2500) =>
    arrivals(drive(key), network.nodeCount, money, fuelPerMeter, graph.alias).time
  it('takes from Mexico City as long as anyone would expect', () => {
    const time = from('090150001')
    const hours = (key: string) => time[town(key)[2]] / 36000
    expect(hours('211140001')).toBeGreaterThan(1.3) // Puebla
    expect(hours('211140001')).toBeLessThan(2.3)
    expect(hours('220140001')).toBeGreaterThan(2) // Querétaro
    expect(hours('220140001')).toBeLessThan(3)
  })
  it('does not get around the booth of Tepotzotlán', () => {
    const world = { network, graph, plazaNames: json('tolls.json').plazas as string[] }
    const trip = { labels: drive('090150001'), fuelPerMeter }
    const [fastest] = waysTo(world, trip, town('220140001')[2], 5000)
    expect(fastest.plazas.map((p) => p.name).join()).toMatch(/Tepotzotl[aá]n/)
    expect(fastest.toll).toBeGreaterThan(200)
  })
  it('can turn wherever the full network can', () => {
    // The only lane allowed to turn is slower than the one next to it, and was dropped once.
    const katanchel = sites.find((s) => s[0] === 'i3424')!
    expect(from('310500001')[katanchel[3]] / 600).toBeLessThan(35)
  })
  it('crosses to Cozumel in about an hour', () => {
    const boat =
      network.time[
        network.flags.findIndex((flag, i) => (flag & FERRY) !== 0 && network.meters[i] > 15_000)
      ]
    expect(boat / 600).toBeGreaterThan(50)
    expect(boat / 600).toBeLessThan(80)
  })
  it('suggests first what people go to see', () => {
    const places = sites.map(([id, name, category, node, lon, lat, fame, beyond = 0, boat]) => ({
      id,
      name,
      category: category as Category,
      node,
      lon,
      lat,
      fame,
      beyond,
      boat: Boolean(boat),
    }))
    const page = (key: string, hours: number, length: number) => {
      const time = from(key, 750)
      const minutes = Float32Array.from(places, (s) =>
        s.id === `t${key}` ? Infinity : time[s.node] / 600,
      )
      return suggest(places, minutes, hours * 60, () => undefined)
        .slice(0, length)
        .map((i) => places[i].name)
    }
    expect(page('090150001', 3, 10)).toContain('Teotihuacán')
    expect(page('140390001', 4, 5)).toContain('Tequila')
    expect(page('200670001', 4, 10)).toEqual(expect.arrayContaining(['Monte Albán', 'Mitla']))
    expect(page('160530001', 4, 10)).toContain('Pátzcuaro') // From Morelia
    expect(page('071010001', 3, 10)).toContain('Cañón del Sumidero') // From Tuxtla Gutiérrez
    expect(page('010010001', 3, 15)).toContain('Zacatecas') // From Aguascalientes
  })
  it('knows that Cozumel and La Paz are across the water', () => {
    const land = landmasses(network)
    const of = (key: string) => land[town(key)[2]]
    expect(of('230010001')).not.toBe(of('230050001')) // Cozumel, Cancún
    expect(of('090150001')).toBe(of('190390001')) // Mexico City, Monterrey
  })
  it('sends bills that add up, for roads that are as long as they say', () => {
    const world = { network, graph, plazaNames: json('tolls.json').plazas as string[] }
    const [, , start] = town('090150001')
    const labels = drive('090150001')
    const all = sites
      .filter((_, i) => i % 60 === 0)
      .flatMap(([, name, , node]) =>
        waysTo(world, { labels, fuelPerMeter }, node, 5000).map((way) => ({ name, node, way })),
      )
    expect(all.length).toBeGreaterThan(100)
    const at = (node: number) => [network.lon[node] / 1e5, network.lat[node] / 1e5]
    for (const { name, node, way } of all) {
      const paid = way.plazas.reduce((sum, plaza) => sum + plaza.price, 0)
      expect(paid, name).toBeCloseTo(way.toll, 1)
      for (const plaza of way.plazas) expect(plaza.name, name).toBeTruthy()
      expect(way.fuel, name).toBeCloseTo(way.km * 1000 * fuelPerMeter, 3)
      expect(way.path[0], name).toEqual(at(start))
      expect(way.path.at(-1), name).toEqual(at(node))
      const drawn = way.path.slice(1).reduce((km, [lon, lat], i) => {
        const [x, y] = way.path[i]
        const squash = Math.cos((lat * Math.PI) / 180)
        return km + Math.hypot((lon - x) * squash, lat - y) * 111.2
      }, 0)
      // Curves are drawn with fewer bends than they have, so never longer and only a bit shorter.
      expect(drawn / way.km, name).toBeGreaterThan(0.9)
      expect(drawn / way.km, name).toBeLessThan(1.01)
    }
  })
})
