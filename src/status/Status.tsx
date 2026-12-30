import { useEffect, useState } from 'react'
import { preferredLanguage, rememberLanguage, type Language } from '../i18n.ts'
import type { History, Visit } from '../../monitor/history.ts'
import { SERVICES } from '../../monitor/services.ts'

const SHOWN = 60

const es = {
  title: '¿Funcionan los sitios de datos públicos?',
  back: 'Volver al mapa',
  intro: 'Los revisamos una vez al día. Escapada usa los que tienen estrella.',
  count: (up: number, all: number) => `${up} de ${all} funcionan`,
  last: (day: string) => `Última revisión: ${day}`,
  used: 'Escapada lo usa',
  states: {
    up: 'Funciona',
    wrong: 'Respuesta incorrecta',
    refused: 'Rechaza',
    silent: 'No responde',
  },
  record: (up: number, days: number) => `${up} de ${days} días bien`,
  none: 'Todavía no hay datos.',
  failed: 'No se pudo cargar el registro.',
  caveat:
    'Revisamos desde fuera de México. Algunos sitios solo abren dentro del país, así que quizá a ti sí te funcionen.',
}
const en: typeof es = {
  title: "Are Mexico's public data sites up?",
  back: 'Back to the map',
  intro: 'Checked once a day. Escapada uses the ones with a star.',
  count: (up, all) => `${up} of ${all} work`,
  last: (day) => `Last checked: ${day}`,
  used: 'Escapada uses it',
  states: { up: 'Works', wrong: 'Wrong response', refused: 'Refuses', silent: 'No answer' },
  record: (up, days) => `Fine on ${up} of ${days} days`,
  none: 'No data yet.',
  failed: 'The record could not load.',
  caveat:
    'Checked from outside Mexico. Some sites only open inside the country, so they may work for you.',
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

  // What fails is the news.
  const works = (id: string) => (now(id)?.state === 'up' ? 1 : 0)
  const services = [...SERVICES].sort((a, b) => works(a.id) - works(b.id))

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
        {services.map((s) => {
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
