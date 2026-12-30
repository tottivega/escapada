import { useEffect, useMemo, useState } from 'react'
import type { DayForecast } from '../data/forecast.ts'
import type { Photo, Site, Stories } from '../data/load.ts'
import { CATEGORIES, type Category } from '../data/places.ts'
import { duration, number, pesos, type Language, type Text } from '../i18n.ts'
import { Pictogram } from './icons.tsx'

interface Props {
  /** Kept in the page while a place is open, so that going back finds the list as it was. */
  hidden: boolean
  /** Two people are looking for a place between them. */
  meeting: boolean
  /** Both sliders are at the end, so asking for more makes no sense. */
  atMost: boolean
  t: Text
  language: Language
  sites: Site[]
  stories: Stories | null
  order: number[]
  minutes: Float32Array
  costs: Float32Array
  ferry: Uint8Array
  kinds: ReadonlySet<Category>
  onKind(kind: Category): void
  onAllKinds(): void
  days: string[]
  day?: string
  onDay(day: string): void
  weatherDown: boolean
  skyAt(site: number): DayForecast | undefined
  onChoose(site: number): void
}

const PAGE = 25

export function Results(p: Props) {
  const { t } = p
  const [count, setCount] = useState(PAGE)
  useEffect(() => setCount(PAGE), [p.kinds])
  // Places fly by while a slider moves. Commons should only send photos of the ones that stay.
  const [settled, setSettled] = useState<number[]>([])
  useEffect(() => {
    const timer = setTimeout(() => setSettled(p.order), 350)
    return () => clearTimeout(timer)
  }, [p.order])
  const staying = useMemo(() => new Set(settled.slice(0, count)), [settled, count])

  return (
    <section className="results" hidden={p.hidden}>
      <div className="kinds" role="group">
        <button aria-pressed={p.kinds.size === 0} onClick={p.onAllKinds}>
          {t.all}
        </button>
        {CATEGORIES.map((kind) => (
          <button key={kind} aria-pressed={p.kinds.has(kind)} onClick={() => p.onKind(kind)}>
            <Pictogram kind={kind} />
            {t.categories[kind]}
          </button>
        ))}
      </div>
      <div className="summary">
        <h2 aria-live="polite">
          {p.order.length
            ? (p.meeting ? t.withinBoth : t.within)(number(p.order.length))
            : p.meeting
              ? p.atMost
                ? t.nothingBothEver
                : t.nothingBoth
              : p.atMost
                ? t.nothingEver
                : t.nothing}
        </h2>
        {p.days.length > 0 && (
          <div className="days" role="group" aria-label={t.day}>
            {p.days.map((date) => (
              <button key={date} aria-pressed={date === p.day} onClick={() => p.onDay(date)}>
                {dayName(date, p.language, t)}
              </button>
            ))}
          </div>
        )}
        {p.weatherDown && <p className="muted">{t.noWeather}</p>}
      </div>
      <ol className="places">
        {p.order.slice(0, count).map((i) => {
          const site = p.sites[i]
          const sky = p.skyAt(i)
          const extra = site.boat ? t.plusBoat : p.ferry[i] ? t.plusFerry : ''
          return (
            <li key={site.id}>
              <button onClick={() => p.onChoose(i)}>
                <Thumbnail
                  kind={site.category}
                  photo={staying.has(i) ? p.stories?.get(site.id)?.photo : undefined}
                />
                <span className="name">
                  {site.name}
                  {sky && (
                    <small>
                      {sky.max}°, {sky.rain > 0 ? t.rain(sky.rain) : t.sky(sky.sky)}
                    </small>
                  )}
                </span>
                <span className="time">
                  {duration(p.minutes[i])}
                  <small>{pesos(p.costs[i])}</small>
                  {extra && <small>{extra}</small>}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {p.order.length > count && (
        <button className="more" onClick={() => setCount(count + PAGE)}>
          {t.more}
        </button>
      )}
    </section>
  )
}

/** The photo with a small pictogram on it, or only the pictogram. */
function Thumbnail({ kind, photo }: { kind: Category; photo?: Photo }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'broken'>('loading')
  return (
    <span className="thumbnail">
      {photo && state !== 'broken' && (
        <img
          src={photo.small}
          alt=""
          loading="lazy"
          className={state}
          onLoad={() => setState('loaded')}
          onError={() => setState('broken')}
        />
      )}
      <Pictogram kind={kind} />
    </span>
  )
}

export function dayName(date: string, language: Language, t: Text): string {
  // Noon, so that no time zone turns it into the day before.
  const day = new Date(`${date}T12:00:00`)
  const today = new Date()
  const ahead = Math.round((day.getTime() - today.setHours(12, 0, 0, 0)) / 86_400_000)
  if (ahead === 0) return t.today
  if (ahead === 1) return t.tomorrow
  return day.toLocaleDateString(language === 'es' ? 'es-MX' : 'en-US', {
    weekday: 'short',
    day: 'numeric',
  })
}
