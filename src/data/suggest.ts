import { niceness, type TownForecast } from './forecast.ts'
import type { Site } from './load.ts'
import { CATEGORIES, type Category } from './places.ts'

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
  Math.min(1, Math.log1p(site.category === 'town' ? site.fame / 2 : site.fame) / Math.log(61))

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
  const byKind = new Map<Category, { index: number; score: number }[]>()
  sites.forEach((site, index) => {
    if (minutes[index] > limit) return
    const share = minutes[index] / limit
    const trip = share < 0.25 ? 0.35 + share * 2.6 : 1
    const sky = skyAt(index)
    // The same place always gets the same nudge, so the list does not shuffle under the user.
    const nudge = ((index * 2654435761) % 1000) / 1000
    const appeal = 0.4 * DRAW[site.category] + 0.6 * renown(site)
    const score = appeal * trip * (sky ? 0.4 + 0.6 * niceness(sky) : 1) + nudge * 0.05
    const list = byKind.get(site.category)
    if (list) list.push({ index, score })
    else byKind.set(site.category, [{ index, score }])
  })
  for (const list of byKind.values()) list.sort((a, b) => b.score - a.score)
  // Each next place of the same kind counts a little less.
  return CATEGORIES.flatMap((kind) =>
    (byKind.get(kind) ?? []).map(({ index, score }, i) => ({ index, score: score * 0.86 ** i })),
  )
    .sort((a, b) => b.score - a.score)
    .map(({ index }) => index)
}
