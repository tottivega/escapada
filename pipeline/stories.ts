/**
 * INEGI knows where places are, but not which ones people dream about. Wikidata has photos,
 * descriptions and a decent measure of fame: how many languages have an article about the place.
 */
import { readFileSync } from 'node:fs'
import type { Category } from '../src/data/places.ts'
import { NAMES, NOT_PLACES, NOT_THEIR_STORY, WORTH_ADDING } from './edits.ts'
import { similarName } from './sights.ts'

export interface Story {
  /** Wikipedias with an article about it. */
  fame: number
  /** File name on Wikimedia Commons. */
  photo: string
  es?: string
  en?: string
  /** Title of the article in the Spanish Wikipedia. */
  article?: string
}

interface Place {
  id: string
  lon: number
  lat: number
  names: string[]
  types: string[]
  story: Story
}

interface Known {
  key?: string
  name: string
  category: Category
  lon: number
  lat: number
}

type Row = Record<string, { value: string } | undefined>
const rows = (name: string): Row[] =>
  JSON.parse(readFileSync(new URL(`../data/raw/wikidata-${name}.json`, import.meta.url), 'utf8'))
    .results.bindings
const idOf = (row: Row) => row.item!.value.split('/').at(-1)!
const fileOf = (url: string) => decodeURIComponent(url.split('/').at(-1)!).replaceAll('_', ' ')

/** Locality, municipality, human settlement, city, town, state, big city, borough, village. */
const SETTLEMENT =
  /^(Q20202352|Q1952852|Q486972|Q515|Q3957|Q15149663|Q1549591|Q4119149|Q1637706|Q532|Q3301053)$/

/** Querétaro is also a state. */
const STATE = 'Q15149663'

/** Kinds of place worth adding, with how many Wikipedias it takes. */
const WORTH: [category: Category, fame: number, types: string[]][] = [
  // Archaeological site
  ['ruins', 2, ['Q839954']],
  // Museum, art museum, national museum
  ['museum', 3, ['Q33506', 'Q207694', 'Q17431399']],
  // Zoo, aquarium, amusement park
  ['family', 2, ['Q43501', 'Q2281788', 'Q194195']],
  // Lake, waterfall, cenote, lagoon
  ['water', 3, ['Q23397', 'Q34038', 'Q188734', 'Q187223']],
  // Beach, island
  ['beach', 3, ['Q40080', 'Q23442']],
  // Volcano, stratovolcano, mountain, national park, biosphere reserve, cave, canyon, city park
  ['nature', 4, ['Q8072', 'Q169358', 'Q8502', 'Q46169', 'Q158454', 'Q35509', 'Q150784', 'Q22698']],
  // Church, cathedral, Catholic cathedral, church building, mission, castle, fort, aqueduct
  [
    'history',
    6,
    ['Q16970', 'Q2977', 'Q56242215', 'Q44539', 'Q1564373', 'Q23413', 'Q57831', 'Q474'],
  ],
]

/** Closed volcano, sealed cave, lakes that dried up, and a hill of antennas. */
const NOT_A_TRIP =
  /^(Popocat|Volcán de Colima$|Isla Tiburón|Cueva de los cristales|Lago de (Texcoco|Chalco)$|Laguna de Mayr|Cerro del Chiquihuite|Campo volc)/

/** An article a museum can be about. Site museums are named after ruins that have their own. */
const HOUSES = /museo|museum|palacio|castillo|casa|convento|colegio|acuario|galer|faro/i

/** Things that take the name of the place they are next to. */
const NAMESAKE =
  /metro\b|metrob[uú]s|estadio|stadium|batalla|battle|neighbou?r|barrio|colonia de|despoblado|abandoned town|centro comercial|\bmall\b/i

/** Nevado de Colima and Volcán de Colima are two volcanoes, and one is closed. */
const isSnowy = (name = '') => /nevado/i.test(name)

/** How far apart two maps may put the same place, in km. Big things have vague centers. */
const REACH: Record<Category, number> = {
  town: 12,
  beach: 3,
  water: 3,
  nature: 10,
  ruins: 3,
  museum: 0.8,
  history: 1.5,
  family: 1.5,
}

function loadPlaces(): Place[] {
  const names = new Map<string, string[]>()
  for (const row of rows('names')) {
    const list = names.get(idOf(row))
    if (list) list.push(row.name!.value)
    else names.set(idOf(row), [row.name!.value])
  }
  const words = new Map(rows('words').map((r) => [idOf(r), r]))
  const articles = new Map(rows('articles').map((r) => [idOf(r), fileOf(r.article!.value)]))
  return rows('places').map((row) => {
    const id = idOf(row)
    const [lon, lat] = row.point!.value.match(/-?[\d.]+/g)!.map(Number)
    return {
      id,
      lon,
      lat,
      names: names.get(id) ?? [],
      types: row.types?.value.split(' ') ?? [],
      story: {
        fame: Number(row.articles!.value),
        photo: fileOf(row.photo!.value),
        es: words.get(id)?.spanish?.value,
        en: words.get(id)?.english?.value,
        article: articles.get(id),
      },
    }
  })
}

const kilometers = (a: { lon: number; lat: number }, b: { lon: number; lat: number }) =>
  111.2 * Math.hypot((a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180), a.lat - b.lat)

/** Finds the story of each site, and famous places that are missing from the list. */
export function findStories(sites: Known[]): {
  stories: (Story | undefined)[]
  missing: (Known & { id: string; story: Story })[]
} {
  const places = loadPlaces()
  const pairs: { site: number; place: Place; score: number }[] = []
  sites.forEach((site, i) => {
    for (const place of places) {
      if (Math.abs(place.lat - site.lat) > 0.1) continue
      const km = kilometers(place, site)
      const town = site.key?.startsWith('t')
      if (km > (town ? REACH.town : REACH[site.category])) continue
      const settlement = place.types.some((t) => SETTLEMENT.test(t))
      if (town && (!settlement || place.types.includes(STATE))) continue
      if (site.category === 'museum' && !HOUSES.test(place.names.join() + place.story.article))
        continue
      const likeness = Math.max(0, ...place.names.map((name) => similarName(name, site.name)))
      if (!likeness || NOT_THEIR_STORY.has(site.key ?? '')) continue
      const { es, en, article } = place.story
      if (!town && NAMESAKE.test(`${es} ${en}`)) continue
      if (site.category === 'nature' && isSnowy(site.name) !== isSnowy(article ?? place.names[0]))
        continue
      // Some islands are also a town, like Holbox.
      if (settlement && !town && !(site.category === 'beach' && likeness === 1)) continue
      // Between equally good names, the famous one.
      const score = likeness + Math.min(place.story.fame, 50) / 200 - km / 100
      pairs.push({ site: i, place, score })
    }
  })
  // Best pairs first, and each article tells one place only. Otherwise every museum near
  // Teotihuacán would be as famous as the pyramids.
  pairs.sort((a, b) => b.score - a.score)
  const stories: (Story | undefined)[] = sites.map(() => undefined)
  const told = new Set<string>()
  for (const { site, place } of pairs) {
    if (stories[site] || told.has(place.id)) continue
    stories[site] = place.story
    told.add(place.id)
  }

  const missing = places.flatMap((place) => {
    const { article, fame } = place.story
    const key = place.id.toLowerCase()
    if (told.has(place.id) || !article || NOT_A_TRIP.test(article) || NOT_PLACES.has(key)) return []
    const worth = WORTH.find(
      ([, enough, types]) => fame >= enough && place.types.some((t) => types.includes(t)),
    )
    const category = WORTH_ADDING[place.id] ?? worth?.[0]
    if (!category) return []
    // Temples inside a known site, or the same lake under two names.
    const close = category === 'ruins' ? 2 : 0.3
    const isClose = (s: Known) =>
      s.category === category && !s.key?.startsWith('t') && kilometers(s, place) < close
    if (sites.some(isClose)) return []
    const name = article.replace(/ \(.*\)$/, '').replace(/^Zona arqueológica de /, '')
    return [
      {
        id: place.id,
        name: NAMES[key] ?? name,
        category,
        lon: place.lon,
        lat: place.lat,
        story: place.story,
      },
    ]
  })
  return { stories, missing }
}
