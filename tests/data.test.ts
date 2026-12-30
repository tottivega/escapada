/** Checks the files that the app ships, not the code that makes them. */
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../src/data/places.ts'
import { Tolls } from '../src/engine/graph.ts'
import { decodeNetwork, landmasses, toGraph } from '../src/engine/network.ts'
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
    for (const name of ['Yaxchilán', 'Islas Marietas', 'Isla Espíritu Santo'])
      for (const site of named(name)) expect(site[8], name).toBe(1)
    expect(sites.filter((s) => s[8]).length).toBeGreaterThan(20)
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

describe('the road network', () => {
  const tolls = new Tolls(
    json('tolls.json').tariffs.map(([plaza, entry, car]: number[]) => ({ plaza, entry, car })),
  )
  const graph = toGraph(network)
  const from = (key: string) => {
    const labels = search(graph, tolls, [{ node: town(key)[2], time: 0, meters: 0 }], {
      maxTime: 6 * 36000,
      maxMoney: 5000,
      fuelPerMeter: 24 / 13000,
      minSaving: 3,
    })
    return arrivals(labels, network.nodeCount, 5000, 0, graph.alias).time
  }
  it('takes from Mexico City as long as anyone would expect', () => {
    const time = from('090150001')
    const hours = (key: string) => time[town(key)[2]] / 36000
    expect(hours('211140001')).toBeGreaterThan(1.3) // Puebla
    expect(hours('211140001')).toBeLessThan(2.3)
    expect(hours('220140001')).toBeGreaterThan(2) // Querétaro
    expect(hours('220140001')).toBeLessThan(3)
  })
  it('knows that Cozumel and La Paz are across the water', () => {
    const land = landmasses(network)
    const of = (key: string) => land[town(key)[2]]
    expect(of('230010001')).not.toBe(of('230050001')) // Cozumel, Cancún
    expect(of('090150001')).toBe(of('190390001')) // Mexico City, Monterrey
  })
})
