import { useCallback, useEffect, useMemo, useState } from 'react'
import type { TownForecast } from '../data/forecast.ts'
import { loadForecast, type Site } from '../data/load.ts'
import { matchForecast } from '../data/suggest.ts'

/** The forecast near each site, and the day that people are looking at. */
export function useWeather(sites?: Site[]) {
  const [forecast, setForecast] = useState<TownForecast[] | 'down' | null>(null)
  /** Dates like 2026-12-30. Null is the first one there is. */
  const [pickedDay, setDay] = useState<string | null>(null)

  useEffect(() => {
    loadForecast()
      .then(setForecast)
      .catch(() => setForecast('down'))
  }, [])

  /** One per site. */
  const nearest = useMemo(() => {
    if (!sites || !Array.isArray(forecast)) return null
    return Array.from(matchForecast(sites, forecast), (i): TownForecast | undefined => forecast[i])
  }, [sites, forecast])
  // Some towns miss a day, so days go by date and never by position.
  const days = useMemo(
    () =>
      Array.isArray(forecast)
        ? [...new Set(forecast.flatMap((town) => town.days.map((d) => d.date)))].sort()
        : [],
    [forecast],
  )
  const day = pickedDay ?? days[0]
  const skyAt = useCallback(
    (site: number) => nearest?.[site]?.days.find((d) => d.date === day),
    [nearest, day],
  )
  return { isDown: forecast === 'down', nearest, days, day, setDay, skyAt }
}
