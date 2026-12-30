/** The daily forecast by municipality, trimmed from what SMN publishes to what the map shows. */
export interface TownForecast {
  lat: number
  lon: number
  days: DayForecast[]
}

export interface DayForecast {
  /** YYYY-MM-DD, local to the town. */
  date: string
  min: number
  max: number
  /** Chance of rain, 0 to 100. */
  rain: number
  /** Gusts in km/h. */
  gust: number
  sky: string
}

type Row = Record<string, string>

export function compactForecast(rows: Row[]): TownForecast[] {
  const towns = new Map<string, TownForecast>()
  for (const r of rows) {
    const lat = Number(r.lat)
    const lon = Number(r.lon)
    const max = Number(r.tmax)
    const min = Number(r.tmin)
    // A town with missing numbers is left out instead of showing up as 0 degrees.
    if (![lat, lon, max, min].every(Number.isFinite) || !r.dloc || r.tmax === '') continue
    const key = `${r.ides}-${r.idmun}`
    let town = towns.get(key)
    if (!town) towns.set(key, (town = { lat, lon, days: [] }))
    town.days.push({
      date: `${r.dloc.slice(0, 4)}-${r.dloc.slice(4, 6)}-${r.dloc.slice(6, 8)}`,
      min: Math.round(min),
      max: Math.round(max),
      rain: Math.round(Number(r.probprec) || 0),
      gust: Math.round(Number(r.raf) || 0),
      sky: r.desciel,
    })
  }
  for (const t of towns.values()) t.days.sort((a, b) => a.date.localeCompare(b.date))
  return [...towns.values()]
}

/** 0 (stay home) to 1 (go now). Rain matters most, then heat and cold, then wind. */
export function niceness(day: DayForecast): number {
  const rain = 1 - day.rain / 100
  const heat = clamp(1 - (day.max - 30) / 12)
  const cold = clamp(1 - (16 - day.max) / 14)
  const wind = clamp(1 - (day.gust - 45) / 45)
  return rain * 0.6 + 0.3 * Math.min(heat, cold) + 0.1 * wind
}

const clamp = (n: number) => Math.min(1, Math.max(0, n))
