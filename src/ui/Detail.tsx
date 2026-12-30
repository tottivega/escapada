import { useEffect, useRef, useState } from 'react'
import type { TownForecast } from '../data/forecast.ts'
import { sicPage, type Site, type Story, type Town } from '../data/load.ts'
import { MAX_BUDGET, MAX_HOURS, type RouteOption } from '../engine/protocol.ts'
import { duration, number, pesos, type Language, type Text } from '../i18n.ts'
import { Pictogram } from './icons.tsx'
import { dayName } from './Results.tsx'

interface Props {
  t: Text
  language: Language
  site: Site
  story?: Story
  origins: Town[]
  /** For each origin, the ways to get here. */
  options: RouteOption[][] | null
  picked: number[]
  onPick(origin: number, way: number): void
  budget: number
  forecast?: TownForecast
  onBack(): void
  onLanguage(): void
}

export function Detail(p: Props) {
  const { t, site, origins } = p
  const [copied, setCopied] = useState(false)
  const [broken, setBroken] = useState('')
  const title = useRef<HTMLHeadingElement>(null)
  // Screen readers and the Tab key go on from here, not from the list that just disappeared.
  useEffect(() => title.current?.focus({ preventScroll: true }), [p.site])
  const page = sicPage(site)
  const photo = p.story?.photo
  const about = p.language === 'es' ? p.story?.es : p.story?.en
  const meeting = origins.length > 1

  return (
    <section className="detail">
      <header>
        <button className="back" onClick={p.onBack}>
          ← {t.back}
        </button>
        <button className="plain" onClick={p.onLanguage}>
          {p.language === 'es' ? 'English' : 'Español'}
        </button>
      </header>
      <h2 ref={title} tabIndex={-1}>
        <Pictogram kind={site.category} />
        {site.name}
      </h2>
      {about && <p className="about">{about.charAt(0).toUpperCase() + about.slice(1)}</p>}
      {photo && broken !== photo.small && (
        <figure>
          <img
            src={broken === photo.large ? photo.small : photo.large}
            alt={site.name}
            onError={(e) => setBroken(e.currentTarget.src)}
          />
          <figcaption>
            <a href={photo.page} target="_blank" rel="noreferrer">
              {t.photo(photo.author)}
            </a>
            , {photo.license}
          </figcaption>
        </figure>
      )}

      {p.options?.map((ways, i) => (
        <Trip
          key={i}
          t={t}
          title={t.waysFrom(origins[i].name)}
          ways={ways}
          picked={p.picked[i]}
          onPick={(way) => p.onPick(i, way)}
          budget={p.budget}
          folded={meeting}
        />
      ))}

      {site.beyond > 0 && p.options?.some((ways) => ways.length > 0) && (
        <p className="about">{(site.boat ? t.boat : t.beyond)(site.beyond)}</p>
      )}

      {p.forecast && (
        <>
          <h3>{t.weather}</h3>
          <ul className="sky">
            {p.forecast.days.map((d) => (
              <li key={d.date}>
                <span>{dayName(d.date, p.language, t)}</span>
                <strong>
                  {d.max}° <small>{d.min}°</small>
                </strong>
                <span>{t.rain(d.rain)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="actions">
        {origins.map((from, i) => (
          <a
            key={from.key}
            href={directions(from, site, p.options?.[i]?.[p.picked[i]])}
            target="_blank"
            rel="noreferrer"
          >
            {meeting ? t.directionsFrom(from.name) : t.directions}
          </a>
        ))}
        {p.story?.article && (
          <a href={p.story.article} target="_blank" rel="noreferrer">
            Wikipedia
          </a>
        )}
        {page && (
          <a href={page} target="_blank" rel="noreferrer">
            {t.ficha}
          </a>
        )}
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(location.href)
            } catch {
              // Some browsers do not let pages copy, so people do it by hand.
              prompt(t.share, location.href)
              return
            }
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          }}
        >
          {copied ? t.copied : t.share}
        </button>
      </div>
    </section>
  )
}

/** Google plans its own route, but it can be told to stay off the toll roads as well. */
function directions(from: Town, to: Site, way?: RouteOption) {
  const q = new URLSearchParams({
    api: '1',
    origin: `${from.lat},${from.lon}`,
    destination: `${to.lat},${to.lon}`,
    travelmode: 'driving',
  })
  if (way?.plazas.length === 0) q.set('avoid', 'tolls')
  return `https://www.google.com/maps/dir/?${q}`
}

const roundTrip = (way: RouteOption) => 2 * (way.toll + way.fuel)

interface TripProps {
  t: Text
  title: string
  ways: RouteOption[]
  picked: number
  onPick(way: number): void
  budget: number
  /** With two people on the page, the bills wait behind a click. */
  folded: boolean
}

/** How one person gets there: the ways to choose from, and the bill of the one they picked. */
function Trip({ t, title, ways, picked, onPick, budget, folded }: TripProps) {
  const dearest = Math.max(...ways.map(roundTrip))
  const label = (i: number) => {
    if (ways.length === 1) return t.only
    if (i === 0) return ways[0].fastest ? t.fastest : t.nearlyFastest
    if (i === ways.length - 1) return ways[i].cheapest ? t.cheapest : t.nearlyCheapest
    return ways[i].plazas.length ? t.between : t.noTolls
  }
  return (
    <>
      <h3>{title}</h3>
      {ways.length === 0 && <p className="muted">{t.tooFar(MAX_HOURS, pesos(MAX_BUDGET))}</p>}
      <div className="ways" role="group" aria-label={title}>
        {ways.map((way, i) => (
          <button key={i} aria-pressed={i === picked} onClick={() => onPick(i)}>
            <strong>{duration(way.minutes)}</strong>
            <span>
              {label(i)}
              {roundTrip(way) > budget && <small>, {t.overBudget}</small>}
            </span>
            <b>{pesos(roundTrip(way))}</b>
            <i style={{ width: `${(roundTrip(way) / dearest) * 100}%` }} />
          </button>
        ))}
      </div>
      {ways[picked] &&
        (folded ? (
          <details className="bill">
            <summary>{t.receipt}</summary>
            <Bill t={t} way={ways[picked]} />
          </details>
        ) : (
          <>
            <h3>{t.receipt}</h3>
            <Bill t={t} way={ways[picked]} />
          </>
        ))}
    </>
  )
}

function Bill({ t, way }: { t: Text; way: RouteOption }) {
  return (
    <>
      <table className="receipt">
        <tbody>
          {way.plazas.map((plaza, i) => (
            <tr key={i}>
              <td>
                {plaza.name || t.booth}
                {plaza.price < 0 && ` (${t.refund})`}
              </td>
              <td>{pesos(plaza.price)}</td>
            </tr>
          ))}
          {way.plazas.length === 0 && (
            <tr>
              <td>{t.noTolls}</td>
              <td>{pesos(0)}</td>
            </tr>
          )}
          <tr>
            <td>{t.fuel(number(way.km))}</td>
            <td>{pesos(way.fuel)}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td>{t.oneWayTotal}</td>
            <td>{pesos(way.toll + way.fuel)}</td>
          </tr>
          <tr className="total">
            <td>{t.roundTripTotal}</td>
            <td>{pesos(roundTrip(way))}</td>
          </tr>
        </tfoot>
      </table>
      {way.unpavedKm >= 1 && <p className="muted">{t.unpaved(number(way.unpavedKm))}</p>}
      {way.ferry && <p className="muted">{t.ferry}</p>}
    </>
  )
}
