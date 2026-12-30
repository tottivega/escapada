import { useEffect, useState } from 'react'
import { preferredLanguage, rememberLanguage, type Language } from '../i18n.ts'
import type { History, Visit } from '../../monitor/history.ts'
import { SERVICES } from '../../monitor/services.ts'

const SHOWN = 60

const es = {
  title: '¿Funcionan los servicios públicos?',
  back: 'Volver al mapa',
  intro:
    'México publica datos valiosos y gratuitos. Una vez al día tocamos cada puerta y anotamos quién abre. Escapada depende de las que llevan una estrella.',
  count: (up: number, all: number) => `${up} de ${all} respondieron bien`,
  last: (day: string) => `Última visita: ${day}`,
  used: 'Escapada lo usa',
  states: {
    up: 'Funciona',
    wrong: 'Responde otra cosa',
    refused: 'Rechaza',
    silent: 'No responde',
  },
  record: (up: number, days: number) => `${up} de ${days} días bien`,
  none: 'Todavía no hay visitas. La primera será hoy.',
  failed: 'No se pudo cargar el registro.',
  caveat:
    'Las visitas salen de un servidor de GitHub fuera de México. Algunos sitios solo abren desde el país, así que un rechazo aquí no significa que estén caídos para ti. Es una petición por servicio al día, y otra un minuto después si falla.',
}
const en: typeof es = {
  title: 'Are the public services up?',
  back: 'Back to the map',
  intro:
    'Mexico publishes valuable data for free. Once a day we knock on every door and write down who opens. Escapada depends on the ones with a star.',
  count: (up, all) => `${up} of ${all} answered well`,
  last: (day) => `Last visit: ${day}`,
  used: 'Escapada uses it',
  states: { up: 'Works', wrong: 'Sends something else', refused: 'Refuses', silent: 'No answer' },
  record: (up, days) => `Fine on ${up} of ${days} days`,
  none: 'No visits yet. The first one is today.',
  failed: 'The record could not load.',
  caveat:
    'Visits come from a GitHub server outside Mexico. Some sites only open from inside the country, so a refusal here does not mean they are down for you. Each service gets one request a day, and another a minute later if that fails.',
}

export function Status() {
  const [language, setLanguage] = useState<Language>(preferredLanguage)
  const [history, setHistory] = useState<History | 'failed' | null>(null)
  const t = { es, en }[language]

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/status.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setHistory)
      .catch(() => setHistory('failed'))
  }, [])

  useEffect(() => {
    document.documentElement.lang = language
    document.title = `${t.title} · Escapada`
    rememberLanguage(language)
  }, [language, t])

  const readable = (day: string) =>
    new Date(`${day}T12:00:00`).toLocaleDateString(language === 'es' ? 'es-MX' : 'en-US', {
      day: 'numeric',
      month: 'long',
    })

  const days = history && history !== 'failed' ? Object.keys(history.days).sort() : []
  const visits = (id: string): [day: string, visit: Visit | undefined][] =>
    days.slice(-SHOWN).map((day) => [day, (history as History).days[day][id]])
  const today = days.at(-1)
  const now = (id: string) => (today ? (history as History).days[today][id] : undefined)

  return (
    <main className="status">
      <section className="sign">
        <header>
          <a href={import.meta.env.BASE_URL}>← {t.back}</a>
          <button className="plain" onClick={() => setLanguage(language === 'es' ? 'en' : 'es')}>
            {language === 'es' ? 'English' : 'Español'}
          </button>
        </header>
        <h1>{t.title}</h1>
        {today && (
          <p>
            <strong>
              {t.count(SERVICES.filter((s) => now(s.id)?.state === 'up').length, SERVICES.length)}
            </strong>
            <br />
            {t.last(readable(today))}
          </p>
        )}
      </section>
      <p>{t.intro}</p>
      {history === 'failed' && <p role="alert">{t.failed}</p>}
      {history && history !== 'failed' && !today && <p>{t.none}</p>}
      <ul className="services">
        {SERVICES.map((s) => {
          const latest = now(s.id)
          const known = visits(s.id).filter(([, visit]) => visit)
          return (
            <li key={s.id}>
              <div>
                <h2>
                  {s.name}
                  {s.used && (
                    <span className="star" role="img" aria-label={t.used} title={t.used}>
                      ★
                    </span>
                  )}
                </h2>
                <p>
                  {s.what[language === 'es' ? 0 : 1]}. <span>{s.agency}</span>
                </p>
              </div>
              {latest && (
                <div className="answer">
                  <strong className={latest.state}>{t.states[latest.state]}</strong>
                  {known.length > 1 && (
                    <>
                      <div className="strip" aria-hidden="true">
                        {known.map(([day, visit]) => (
                          <i
                            key={day}
                            className={visit!.state}
                            title={`${readable(day)}: ${t.states[visit!.state]}`}
                          />
                        ))}
                      </div>
                      <small>
                        {t.record(known.filter(([, v]) => v!.state === 'up').length, known.length)}
                      </small>
                    </>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <p className="muted">{t.caveat}</p>
    </main>
  )
}
