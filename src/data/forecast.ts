/** The daily forecast of one municipality, trimmed to what the map shows. */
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

/** 0 (stay home) to 1 (go now). Rain matters most, then heat and cold, then wind. */
export function niceness(day: DayForecast): number {
  const rain = 1 - day.rain / 100
  const heat = clamp(1 - (day.max - 30) / 12)
  const cold = clamp(1 - (16 - day.max) / 14)
  const wind = clamp(1 - (day.gust - 45) / 45)
  return rain * 0.6 + 0.3 * Math.min(heat, cold) + 0.1 * wind
}

const clamp = (n: number) => Math.min(1, Math.max(0, n))
