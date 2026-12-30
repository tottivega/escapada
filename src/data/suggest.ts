import { niceness, type TownForecast } from './forecast.ts'
import { kmBetween } from './geo.ts'
import type { Site } from './load.ts'
import type { Category } from './places.ts'

/** How far people usually go out of their way for each kind of place, 0 to 1. */
const DRAW: Record<Category, number> = {
  town: 1,
  ruins: 0.9,
  beach: 0.9,
  nature: 0.75,
  water: 0.65,
  family: 0.55,
  history: 0.5,
  museum: 0.45,
}

/**
 * 0 to 1. Articles in 60 languages is as famous as it gets. Towns count for half, because bots wrote
 * about every one of them in a dozen languages.
 */
const renown = (site: Site) =>
  Math.min(1, Math.log1p(site.id.startsWith('t') ? site.fame / 2 : site.fame) / Math.log(61))

/** This many languages have an article about the places that people cross the world for. */
const WONDER = 45
/** A famous museum is part of a city. These are a trip of their own. */
const DAY_OUT = new Set<Category>(['ruins', 'nature', 'water', 'beach'])

/** Forecast town closest to each site, or -1 if there is none within about 50 km. */
export function matchForecast(sites: Site[], towns: TownForecast[]): Int32Array {
  return Int32Array.from(sites, (s) => {
    const squash = Math.cos((s.lat * Math.PI) / 180)
    let best = 0.45
    let found = -1
    towns.forEach((t, i) => {
      const d = Math.hypot((t.lon - s.lon) * squash, t.lat - s.lat)
      if (d < best) {
        best = d
        found = i
      }
    })
    return found
  })
}

/**
 * Orders the places within reach. Famous, worth the trip, good weather, and far enough to feel like one:
 * a museum five minutes away is not an escapada. Kinds take turns, so the top is never ten
 * museums in a row.
 */
export function suggest(
  sites: Site[],
  minutes: Float32Array,
  limit: number,
  skyAt: (site: number) => TownForecast['days'][number] | undefined,
): number[] {
  const skies = sites.flatMap((_, i) => (minutes[i] <= limit ? (skyAt(i) ?? []) : [])).map(niceness)
  /** Where nobody knows the weather, neither good nor bad. */
  const usual = skies.length ? skies.reduce((a, b) => a + b) / skies.length : 1
  const farEnough = Math.min(limit / 4, 45)
  const ranked: { index: number; score: number; appeal: number }[] = []
  sites.forEach((site, index) => {
    if (minutes[index] > limit) return
    // Between two that are far enough, the shorter drive.
    const near = 0.35 + 0.65 * Math.min(1, minutes[index] / farEnough)
    // Except the wonders. Monte Albán is 15 minutes from Oaxaca, and nobody should miss it.
    const isWonder = DAY_OUT.has(site.category) && !site.id.startsWith('t') && site.fame >= WONDER
    const trip = (isWonder ? Math.max(0.95, near) : near) - (0.15 * minutes[index]) / limit
    const sky = skyAt(index)
    // The same place always gets the same nudge, so the list does not shuffle under the user.
    const nudge = ((index * 2654435761) % 1000) / 1000
    const appeal = (0.4 * DRAW[site.category] + 0.6 * renown(site)) * (site.boat ? 0.6 : 1)
    const score = appeal * trip * (0.4 + 0.6 * (sky ? niceness(sky) : usual)) + nudge * 0.05
    ranked.push({ index, score, appeal })
  })
  const byScore = (a: { score: number }, b: { score: number }) => b.score - a.score

  // A hill inside a town that is already on the list is not another trip.
  const trips: Site[] = []
  for (const place of ranked
    .sort(byScore)
    .slice(0, TOP)
    .sort((a, b) => b.appeal - a.appeal)) {
    const site = sites[place.index]
    if (trips.some((t) => kmBetween(t, site) < SAME_TRIP_KM)) place.score *= 0.4
    else trips.push(site)
  }
  // Each next place of the same kind counts a little less, down to half. Further down the list, a
  // lovely town is still better than an unknown museum.
  const before = new Map<Category, number>()
  for (const place of ranked.sort(byScore)) {
    const kind = sites[place.index].category
    const count = before.get(kind) ?? 0
    before.set(kind, count + 1)
    place.score *= Math.max(0.5, 0.86 ** count)
  }
  return ranked.sort(byScore).map(({ index }) => index)
}

const SAME_TRIP_KM = 4
/** Further down the list nobody minds two neighbors, and looking takes longer. */
const TOP = 300
