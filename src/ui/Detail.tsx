import { useState } from 'react'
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
  origin: Town
  options: RouteOption[] | null
  selected: number
  onSelect(option: number): void
  budget: number
  forecast?: TownForecast
  onBack(): void
}

const roundTrip = (o: RouteOption) => 2 * (o.toll + o.fuel)

export function Detail(p: Props) {
  const { t, site, options } = p
  const [copied, setCopied] = useState(false)
  const [broken, setBroken] = useState('')
  const route = options?.[p.selected]
  const page = sicPage(site)
  const photo = p.story?.photo
  const about = p.language === 'es' ? p.story?.es : p.story?.en
  const dearest = options ? Math.max(...options.map(roundTrip)) : 1

  const label = (i: number) =>
    options!.length === 1
      ? t.only
      : i === 0
        ? t.fastest
        : i === options!.length - 1
          ? t.cheapest
          : t.between

  return (
    <section className="detail">
      <button className="back" onClick={p.onBack}>
        ← {t.back}
      </button>
      <h2>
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

      {options?.length === 0 && <p className="muted">{t.tooFar(MAX_HOURS, pesos(MAX_BUDGET))}</p>}

      {options && options.length > 0 && (
        <>
          <h3>{t.ways}</h3>
          <div className="ways" role="group" aria-label={t.ways}>
            {options.map((o, i) => (
              <button key={i} aria-pressed={i === p.selected} onClick={() => p.onSelect(i)}>
                <strong>{duration(o.minutes)}</strong>
                <span>
                  {label(i)}
                  {roundTrip(o) > p.budget && <small>, {t.overBudget}</small>}
                </span>
                <b>{pesos(roundTrip(o))}</b>
                <i style={{ width: `${(roundTrip(o) / dearest) * 100}%` }} />
              </button>
            ))}
          </div>
        </>
      )}

      {route && (
        <>
          <h3>{t.receipt}</h3>
          <table className="receipt">
            <tbody>
              {route.plazas.map((plaza, i) => (
                <tr key={i}>
                  <td>
                    {plaza.name}
                    {plaza.price < 0 && ` (${t.refund})`}
                  </td>
                  <td>{pesos(plaza.price)}</td>
                </tr>
              ))}
              {route.plazas.length === 0 && (
                <tr>
                  <td>{t.noTolls}</td>
                  <td>{pesos(0)}</td>
                </tr>
              )}
              <tr>
                <td>{t.fuel(number(route.km))}</td>
                <td>{pesos(route.fuel)}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td>{t.oneWayTotal}</td>
                <td>{pesos(route.toll + route.fuel)}</td>
              </tr>
              <tr className="total">
                <td>{t.roundTripTotal}</td>
                <td>{pesos(roundTrip(route))}</td>
              </tr>
            </tfoot>
          </table>
          {route.unpavedKm >= 1 && <p className="muted">{t.unpaved(number(route.unpavedKm))}</p>}
          {route.ferry && <p className="muted">{t.ferry}</p>}
        </>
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
        <a
          href={`https://www.google.com/maps/dir/?api=1&origin=${p.origin.lat},${p.origin.lon}&destination=${site.lat},${site.lon}&travelmode=driving`}
          target="_blank"
          rel="noreferrer"
        >
          {t.directions}
        </a>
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
          onClick={() =>
            navigator.clipboard.writeText(location.href).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            })
          }
        >
          {copied ? t.copied : t.share}
        </button>
      </div>
    </section>
  )
}
