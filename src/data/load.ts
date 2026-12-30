import type { TownForecast } from './forecast.ts'
import type { Category } from './places.ts'

export interface Town {
  /** INEGI key: state, municipality and locality. */
  key: string
  name: string
  /** Municipality, when it says something the name does not. */
  municipality: string
  state: string
  node: number
  lon: number
  lat: number
  /** People in the municipality, for municipal seats. 0 for other towns. */
  people: number
  capital: boolean
}

export interface Site {
  id: string
  name: string
  category: Category
  node: number
  lon: number
  lat: number
  /** Wikipedias with an article about it. */
  fame: number
  /** Kilometers from the end of the road to the place, when it is at least one. */
  beyond: number
  /** Those kilometers are over water. */
  boat: boolean
}

export interface Photo {
  small: string
  large: string
  /** The page on Wikimedia Commons. */
  page: string
  author: string
  license: string
}

export interface Story {
  photo?: Photo
  es: string
  en: string
  /** Article in the Spanish Wikipedia. */
  article?: string
}

const BASE = import.meta.env.BASE_URL

async function json<T>(path: string): Promise<T> {
  const response = await fetch(BASE + path)
  if (!response.ok) throw new Error(`${path} answered ${response.status}`)
  return response.json()
}

export async function loadPlaces(): Promise<{ towns: Town[]; sites: Site[] }> {
  const [towns, sites] = await Promise.all([
    json<{
      states: Record<string, string>
      capitals: string[]
      towns: [string, string, number, number, number, number, string][]
    }>('data/towns.json'),
    json<[string, string, Category, number, number, number, number, beyond?: number, boat?: 1][]>(
      'data/sites.json',
    ),
  ])
  const capitals = new Set(towns.capitals)
  return {
    towns: towns.towns.map(([key, name, node, lon, lat, people, municipality]) => ({
      key,
      name,
      node,
      lon,
      lat,
      people,
      municipality,
      capital: capitals.has(key),
      state: towns.states[key.slice(0, 2)],
    })),
    sites: sites.map(([id, name, category, node, lon, lat, fame, beyond = 0, boat]) => ({
      id,
      name,
      category,
      node,
      lon,
      lat,
      fame,
      beyond,
      boat: boat === 1,
    })),
  }
}

export type Stories = ReadonlyMap<string, Story>

export async function loadStories(): Promise<Stories> {
  type Packed = [
    picture: [file: string, folder: string, author: string, license: string] | null,
    es: string,
    en: string,
    article: string,
  ]
  const packed = await json<Record<string, Packed>>('data/stories.json')
  return new Map(
    Object.entries(packed).map(([id, [picture, es, en, article]]) => [
      id,
      {
        photo: picture ? photoOf(...picture) : undefined,
        es,
        en,
        article: article
          ? `https://es.wikipedia.org/wiki/${encodeURIComponent(article.replaceAll(' ', '_'))}`
          : undefined,
      },
    ]),
  )
}

function photoOf(file: string, folder: string, author: string, license: string): Photo {
  const name = encodeURIComponent(file)
  // Commons only serves a few widths, and these are two of them.
  const at = (width: number) =>
    `https://upload.wikimedia.org/wikipedia/commons/thumb/${folder[0]}/${folder}/${name}/${width}px-${name}`
  return {
    small: at(250),
    large: at(960),
    page: `https://commons.wikimedia.org/wiki/File:${name}`,
    author,
    license,
  }
}

export async function loadForecast(): Promise<TownForecast[]> {
  const { towns } = await json<{ towns: TownForecast[] }>('api/weather')
  // A cached forecast can still list yesterday.
  const now = new Date()
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-')
  const current = towns
    .map((t) => ({ ...t, days: t.days.filter((d) => d.date >= today) }))
    .filter((t) => t.days.length > 0)
  if (!current.length) throw new Error('the forecast is out of date')
  return current
}

/** The page about a place in the culture ministry's catalog, if it came from there. */
export function sicPage(site: Site): string | undefined {
  const table = { z: 'zona_arqueologica', m: 'museo' }[site.id[0]]
  return table && `https://sic.cultura.gob.mx/ficha.php?table=${table}&table_id=${site.id.slice(1)}`
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** What people type instead of the official words. */
const SHORT = new Map(
  Object.entries({
    cd: 'ciudad',
    sta: 'santa',
    sto: 'santo',
    sn: 'san',
    gpe: 'guadalupe',
    jalapa: 'xalapa',
    nl: 'nuevo leon',
    bc: 'baja california',
    bcs: 'baja california sur',
    slp: 'san luis potosi',
    qroo: 'quintana roo',
    edomex: 'estado de mexico',
    edo: 'estado',
    gto: 'guanajuato',
    qro: 'queretaro',
    ags: 'aguascalientes',
    hgo: 'hidalgo',
    gro: 'guerrero',
    dgo: 'durango',
    tamps: 'tamaulipas',
    pto: 'puerto',
    gdl: 'guadalajara',
    mty: 'monterrey',
    tj: 'tijuana',
  }),
)
const CAPITAL = /^(cdmx|d\.?f\.?|mexico d\.?f\.?|mexico city|distrito federal)$/

/** Every way to read what was typed: as it is, and with the short words spelled out. */
function readings(typed: string): string[][] {
  const query = fold(typed.trim())
  if (CAPITAL.test(query)) return [['ciudad', 'de', 'mexico']]
  const words = query.split(/[\s,.]+/).filter(Boolean)
  return [words, words.flatMap((word) => (SHORT.get(word) ?? word).split(' '))]
}

/** Towns that match what was typed: bigger ones first, then those that start with it. */
export function findTowns(towns: Town[], typed: string, limit = 8): Town[] {
  if (!typed.trim()) return [...towns].sort((a, b) => b.people - a.people).slice(0, limit)
  const queries = readings(typed)
  const found = towns
    .map((town) => {
      const name = fold(town.name)
      const inName = name.split(/[\s,()-]+/)
      const around = fold(`${town.municipality} ${town.state}`).split(' ')
      const scoreOf = (words: string[]) => {
        if (name.startsWith(words.join(' '))) return 3
        const starts = (list: string[]) => (word: string) => list.some((w) => w.startsWith(word))
        // Every word has to be somewhere: "monterrey nuevo leon", "guadalajara jalisco".
        if (!words.every(starts([...inName, ...around]))) return 0
        return words.every(starts(inName)) ? 2 : starts(inName)(words[0]) ? 1.5 : 1
      }
      const score = Math.max(...queries.map(scoreOf))
      return { town, score: score && score + Math.log10(town.people + 10) / 4 }
    })
    .filter((t) => t.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((t) => t.town)
  return found.length ? found : similarTowns(towns, fold(typed.trim())).slice(0, limit)
}

/** Towns one or two letters away from what was typed: monterey, teposotlan. */
function similarTowns(towns: Town[], typed: string): Town[] {
  if (typed.length < 5) return []
  const allowed = typed.length < 8 ? 1 : 2
  return towns
    .map((town) => ({ town, mistakes: distance(typed, fold(town.name)) }))
    .filter((t) => t.mistakes <= allowed)
    .sort((a, b) => a.mistakes - b.mistakes || b.town.people - a.town.people)
    .map((t) => t.town)
}

/** Letters to add, drop or change to turn one word into the other (Levenshtein). */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

/** In degrees, about 100 km. Whoever is further from every town is not in Mexico. */
const NOT_HERE = 0.9

export function nearestTown(towns: Town[], lon: number, lat: number): Town | undefined {
  const squash = Math.cos((lat * Math.PI) / 180)
  const distance = (t: Town) => Math.hypot((t.lon - lon) * squash, t.lat - lat)
  const nearest = towns.reduce((best, t) => (distance(t) < distance(best) ? t : best))
  return distance(nearest) < NOT_HERE ? nearest : undefined
}
