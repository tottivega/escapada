import { billOf } from '../engine/bill.ts'
import { useEffect, useRef, useState } from 'react'
import type { TownForecast } from '../data/forecast.ts'
import { sicPage, type Site, type Story, type Town } from '../data/load.ts'
import { MAX_BUDGET, MAX_HOURS, type RouteOption } from '../engine/protocol.ts'
import { duration, number, pesos, type Language, type Text } from '../i18n.ts'
import { Pictogram, Weather } from './icons.tsx'
import { dayName } from './Results.tsx'

interface Props {
  t: Text
  language: Language
  site: Site
  story?: Story
  origin: Town
  /** The ways to get here. */
  options: RouteOption[] | null
  picked: number
  onPick(way: number): void
  budget: number
  forecast?: TownForecast
  onBack(): void
  onLanguage(): void
}

export function Detail(p: Props) {
  const { t, site, origin, options } = p
  const [broken, setBroken] = useState('')
  const title = useRef<HTMLHeadingElement>(null)
  // Screen readers and the Tab key go on from here, not from the list that just disappeared.
  useEffect(() => title.current?.focus({ preventScroll: true }), [p.site])
  const page = sicPage(site)
  const photo = p.story?.photo
  const about = p.language === 'es' ? p.story?.es : p.story?.en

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

      {options && (
        <Trip
          t={t}
          title={t.waysFrom(origin.name)}
          ways={options}
          picked={p.picked}
          onPick={p.onPick}
          budget={p.budget}
        />
      )}

      {site.beyond > 0 && options && options.length > 0 && (
        <p className="muted">{(site.boat ? t.boat : t.beyond)(site.beyond)}</p>
      )}

      {/* One thing to do next. The rest is further reading. */}
      <a
        className="go"
        href={directions(origin, site, options?.[p.picked])}
        target="_blank"
        rel="noreferrer"
      >
        {t.directions}
      </a>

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
                <span>
                  <Weather day={d} t={t} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="more-about">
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
      </p>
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

interface TripProps {
  t: Text
  title: string
  ways: RouteOption[]
  picked: number
  onPick(way: number): void
  budget: number
}

/** How to get there: the ways to choose from, and the bill of the one they picked. */
function Trip({ t, title, ways, picked, onPick, budget }: TripProps) {
  const label = (i: number) => {
    if (ways.length === 1) return t.only
    if (i === 0) return ways[0].fastest ? t.fastest : t.nearlyFastest
    if (i === ways.length - 1) return ways[i].cheapest ? t.cheapest : t.nearlyCheapest
    return ways[i].plazas.length ? '' : t.noTolls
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
              {billOf(way).roundTrip > budget && (
                <small>
                  {label(i) && ', '}
                  {t.overBudget}
                </small>
              )}
            </span>
            <b>{pesos(billOf(way).roundTrip)}</b>
          </button>
        ))}
      </div>
      {ways[picked] && (
        <>
          <h3>{t.receipt}</h3>
          <Bill t={t} way={ways[picked]} />
        </>
      )}
    </>
  )
}

function Bill({ t, way }: { t: Text; way: RouteOption }) {
  const bill = billOf(way)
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
              <td>{pesos(bill.tolls[i])}</td>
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
            <td>{pesos(bill.fuel)}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td>{t.oneWayTotal}</td>
            <td>{pesos(bill.oneWay)}</td>
          </tr>
          <tr className="total">
            <td>{t.roundTripTotal}</td>
            <td>{pesos(bill.roundTrip)}</td>
          </tr>
        </tfoot>
      </table>
      {way.unpavedKm >= 1 && <p className="muted">{t.unpaved(number(way.unpavedKm))}</p>}
      {way.ferry && <p className="muted">{t.ferry}</p>}
    </>
  )
}
