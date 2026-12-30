import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadPlaces, loadStories, type Site, type Stories, type Town } from '../data/load.ts'
import type { Category } from '../data/places.ts'
import { suggest } from '../data/suggest.ts'
import { Engine } from '../engine/client.ts'
import {
  MAX_BUDGET,
  MAX_HOURS,
  type PlaceArrivals,
  type Roads,
  type RouteOption,
} from '../engine/protocol.ts'
import { number, preferredLanguage, rememberLanguage, TEXT, type Language } from '../i18n.ts'
import { RoadMap, type Padding } from '../map/map.ts'
import { Controls } from './Controls.tsx'
import { Detail } from './Detail.tsx'
import { Results } from './Results.tsx'
import { leavePlace, readLink, writeLink } from './link.ts'
import { useListPosition } from './use-list-position.ts'
import { useWeather } from './use-weather.ts'

/** How long the list waits for the map, once everything else is there. */
const MAP_PATIENCE = 8_000

interface Places {
  towns: Town[]
  sites: Site[]
}

/**
 * Everything the page knows, and what happens when it changes:
 *
 * 1. Once places, map and roads are in, `ready` lets the origins go to the engine.
 * 2. The engine answers with `arrivals`: minutes and pesos to every place. Moving the budget asks
 *    again, and moving the hours does not need to.
 * 3. Arrivals, hours and weather give the `order` of the list and of the icons on the map.
 * 4. Opening a place asks the engine for its routes, which come back as `options`.
 *
 * The map and the engine live in refs, because they keep their own state.
 */
export function App() {
  const linked = useMemo(readLink, [])
  const [language, setLanguage] = useState<Language>(preferredLanguage)
  const t = TEXT[language]

  const [places, setPlaces] = useState<Places | null>(null)
  const [stories, setStories] = useState<Stories | null>(null)
  /** When the map comes late, the list starts without it, and everything runs again for the map. */
  const [ready, setReady] = useState<false | 'list' | 'all'>(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [mapProblem, setMapProblem] = useState<'noMap' | 'slowMap' | null>(null)
  /** One town, or two when people want to meet. */
  const [origins, setOrigins] = useState<Town[]>([])
  const [hours, setHours] = useState(linked.hours)
  const [budget, setBudget] = useState(linked.budget)
  const [car, setCar] = useState(linked.car)
  const [kinds, setKinds] = useState<ReadonlySet<Category>>(new Set())
  const [arrivals, setArrivals] = useState<PlaceArrivals | null>(null)
  const minutes = arrivals?.minutes
  const [speed, setSpeed] = useState<{ labels: number; took: number } | null>(null)
  const [chosen, setChosen] = useState<number | null>(null)
  const [options, setOptions] = useState<RouteOption[][] | null>(null)
  /** For each origin, which of its options is on the map. */
  const [picked, setPicked] = useState<number[]>([])

  const container = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const map = useRef<RoadMap | null>(null)
  const engine = useRef<Engine | null>(null)
  const frameNow = useRef(true)
  /** The node whose routes were asked for last. */
  const asked = useRef(-1)
  /** The place and origins that the map was moved for. */
  const framed = useRef('')
  /** The route picked by hand for each origin. It stays picked while the budget changes. */
  const wanted = useRef<(RouteOption | undefined)[]>([])

  // Load everything once. The map appears as soon as names are in, and roads follow.
  useEffect(() => {
    let gone = false
    // Roads, places and map load at the same time, and meet at the end.
    let roadsArrived: (roads: Roads) => void
    const roads = new Promise<Roads>((resolve) => (roadsArrived = resolve))
    const client = new Engine({
      onLoaded: (loaded) => roadsArrived(loaded),
      onArrivals: (answer) => {
        map.current?.setTimes(answer.times, answer.fresh)
        if (answer.fresh) frameNow.current = true
        setArrivals(answer.places)
        setSpeed({ labels: answer.labels, took: answer.took })
      },
      onRoutes: (node, found) => {
        // The answer may be about a place that was closed in the meantime.
        if (node === asked.current) setOptions(found)
      },
      onFailed: setFailure,
    })
    engine.current = client

    const start = async () => {
      const loaded = await loadPlaces()
      if (gone) return
      client.setSites(Uint32Array.from(loaded.sites, (s) => s.node))
      setPlaces(loaded)
      const find = (key?: string) => loaded.towns.find((town) => town.key === key)
      const friend = find(linked.friend)
      const town = find(linked.town) ?? loaded.towns[0]
      setOrigins(friend && friend !== town ? [town, friend] : [town])
      const linkedSite = loaded.sites.findIndex((s) => s.id === linked.site)
      if (linkedSite >= 0) setChosen(linkedSite)
      const events = {
        onSite: (index: number) => open(index),
        // An open place stays open, to compare how to get there from another town.
        onTown: (index: number) => {
          setOptions(null)
          setOrigins(([, friend]) => {
            const town = loaded.towns[index]
            return friend && friend !== town ? [town, friend] : [town]
          })
        },
      }
      const drawing = RoadMap.create(container.current!, loaded.towns, loaded.sites, events).catch(
        (error) => {
          // Without a graphics card there is no map, but the list does not need one.
          console.error('map', error)
          return null
        },
      )
      const network = await roads
      const patience = new Promise((resolve) => setTimeout(resolve, MAP_PATIENCE, 'late'))
      if ((await Promise.race([drawing, patience])) === 'late' && !gone) {
        setMapProblem('slowMap')
        setReady('list')
      }
      const roadMap = await drawing
      if (gone) return roadMap?.map.remove()
      map.current = roadMap
      roadMap?.setRoads(network)
      setMapProblem(roadMap ? null : 'noMap')
      setReady('all')
    }
    start().catch((error) => setFailure(String(error)))
    // The map is useful without photos, so nothing waits for them.
    loadStories()
      .then(setStories)
      .catch(() => {})
    return () => {
      gone = true
      client.stop()
      map.current?.map.remove()
    }
  }, [linked])

  const switchLanguage = () => setLanguage(language === 'es' ? 'en' : 'es')

  /** Closes the place, taking back the step that opened it. */
  const close = () => {
    setChosen(null)
    leavePlace()
  }

  const rememberList = useListPosition(panel, chosen)
  const open = (site: number) => {
    rememberList()
    setChosen(site)
  }

  // The browser's back button closes the place, like it would in any app.
  useEffect(() => {
    if (!places) return
    const back = () => {
      const { site } = readLink()
      const index = places.sites.findIndex((s) => s.id === site)
      setChosen(index < 0 ? null : index)
    }
    history.scrollRestoration = 'manual'
    addEventListener('popstate', back)
    return () => removeEventListener('popstate', back)
  }, [places])

  const pesosPerKm = car.pesosPerLiter / car.kmPerLiter
  const latestBudget = useRef(budget)
  latestBudget.current = budget

  useEffect(() => {
    if (!ready || !origins.length) return
    map.current?.setOrigins(origins)
    engine.current!.setOrigins(
      origins.map((o) => o.node),
      pesosPerKm,
      latestBudget.current,
    )
  }, [ready, origins, pesosPerKm])

  useEffect(() => {
    if (ready) engine.current!.setBudget(budget)
  }, [ready, budget])

  useEffect(() => map.current?.setLimit(hours * 60), [ready, hours])
  useEffect(() => map.current?.setKinds(kinds), [ready, kinds])

  const weather = useWeather(places?.sites)
  const { skyAt } = weather

  /** Minutes to each place, without the towns where people already are. */
  const minutesAway = useMemo(() => {
    const home = new Set(origins.map((town) => `t${town.key}`))
    return minutes?.map((time, i) => (home.has(places!.sites[i].id) ? Infinity : time)) ?? null
  }, [places, minutes, origins])
  const order = useMemo(
    () => (places && minutesAway ? suggest(places.sites, minutesAway, hours * 60, skyAt) : []),
    [places, minutesAway, hours, skyAt],
  )
  const shown = useMemo(
    () => (kinds.size ? order.filter((i) => kinds.has(places!.sites[i].category)) : order),
    [order, kinds, places],
  )

  // The best places win the space on the map. Redrawing them can wait until the slider stops.
  useEffect(() => {
    if (!minutesAway) return
    const timer = setTimeout(() => map.current?.setSites(minutesAway, order), 120)
    return () => clearTimeout(timer)
  }, [minutesAway, order])

  const padding = useCallback((): Padding => {
    const box = panel.current!.getBoundingClientRect()
    const sideways = box.width < innerWidth * 0.7
    return sideways
      ? { top: 90, right: 90, bottom: 60, left: box.right + 50 }
      : { top: 48, right: 56, bottom: 48, left: 56 }
  }, [])

  // Frame the reachable area at once for a new origin, and after the sliders come to rest. Whoever
  // moved the map by hand keeps their view while it shows something within reach.
  useEffect(() => {
    if (!places || !origins.length || !minutes || chosen !== null) return
    const frame = (force: boolean) => map.current?.showReach(origins, padding(), force)
    if (frameNow.current) {
      frameNow.current = false
      frame(true)
      return
    }
    const timer = setTimeout(() => frame(false), 700)
    return () => clearTimeout(timer)
    // The origins alone must not frame: the times still belong to the previous one.
  }, [places, minutes, hours, chosen, padding])

  // Turning the phone moves the panel, and with it the part of the map that is free.
  useEffect(() => {
    let width = innerWidth
    let timer: number
    const resized = () => {
      // Phones also change the height all the time, when they hide the address bar.
      if (innerWidth === width) return
      width = innerWidth
      clearTimeout(timer)
      timer = window.setTimeout(() => map.current?.reframe(padding()), 250)
    }
    addEventListener('resize', resized)
    return () => {
      clearTimeout(timer)
      removeEventListener('resize', resized)
    }
  }, [padding])

  useEffect(() => {
    if (!places) return
    map.current?.choose(chosen === null ? null : places.sites[chosen])
    setOptions(null)
    wanted.current = []
    framed.current = ''
  }, [places, chosen, ready])

  // Ask again when anything that changes the routes changes.
  useEffect(() => {
    if (chosen === null || !places || !minutes) return
    asked.current = places.sites[chosen].node
    engine.current?.routesTo(asked.current, latestBudget.current)
  }, [chosen, places, minutes])

  useEffect(() => {
    if (!options) return
    const affordable = (o: RouteOption) => 2 * (o.toll + o.fuel) <= latestBudget.current
    const pick = (ways: RouteOption[], i: number) => {
      const old = wanted.current[i]
      const same = ways.findIndex((o) => old && o.minutes === old.minutes && o.km === old.km)
      return same >= 0 ? same : Math.max(0, ways.findIndex(affordable))
    }
    setPicked(options.map(pick))
  }, [options])

  useEffect(() => {
    if (chosen === null) return
    // While the ways from another town are on their way, there is no route to show.
    const paths = (options ?? []).flatMap((ways, i) =>
      ways[picked[i]] ? [ways[picked[i]].path] : [],
    )
    // Move the map once per place. After that, the view belongs to the user.
    const key = [chosen, ...origins.map((o) => o.key)].join()
    const isNew = paths.length > 0 && framed.current !== key
    if (isNew) framed.current = key
    map.current?.showRoutes(paths, isNew ? padding() : undefined)
    // The routes still belong to the previous origins when those change.
  }, [chosen, options, picked, padding])

  useEffect(() => {
    if (origins.length)
      writeLink({
        town: origins[0].key,
        friend: origins[1]?.key,
        hours,
        budget,
        car,
        site: chosen === null ? undefined : places?.sites[chosen].id,
      })
  }, [origins, hours, budget, car, chosen, places])

  useEffect(() => {
    document.documentElement.lang = language
    rememberLanguage(language)
  }, [language])

  const placeName = chosen === null ? undefined : places?.sites[chosen].name
  useEffect(() => {
    document.title = placeName ? `${placeName} · Escapada` : t.title
  }, [placeName, t])

  return (
    <main className={chosen === null ? undefined : 'place'}>
      <div className="panel" ref={panel}>
        <section className="sign">
          <header>
            <h1>Escapada</h1>
            <button className="plain" onClick={switchLanguage}>
              {language === 'es' ? 'English' : 'Español'}
            </button>
          </header>
          {places && origins.length > 0 && (
            <Controls
              t={t}
              towns={places.towns}
              origins={origins}
              onOrigins={(towns) => {
                close()
                setOrigins(towns)
              }}
              hours={hours}
              maxHours={MAX_HOURS}
              onHours={setHours}
              budget={budget}
              maxBudget={MAX_BUDGET}
              onBudget={setBudget}
              car={car}
              onCar={setCar}
            />
          )}
        </section>

        {failure ? (
          <section className="notice" role="alert">
            <p>{t.failed}</p>
            <button onClick={() => location.reload()}>{t.retry}</button>
          </section>
        ) : !arrivals || !places ? (
          <section className="notice" aria-live="polite">
            <p>{t.loading}…</p>
          </section>
        ) : (
          <>
            {chosen !== null && (
              <Detail
                t={t}
                language={language}
                site={places.sites[chosen]}
                story={stories?.get(places.sites[chosen].id)}
                origins={origins}
                options={options}
                picked={picked}
                onPick={(who, way) => {
                  wanted.current[who] = options?.[who][way]
                  setPicked(picked.map((old, i) => (i === who ? way : old)))
                }}
                budget={budget}
                forecast={weather.nearest?.[chosen]}
                onBack={close}
                onLanguage={switchLanguage}
              />
            )}
            <Results
              hidden={chosen !== null}
              meeting={origins.length > 1}
              atMost={hours === MAX_HOURS && budget === MAX_BUDGET}
              t={t}
              language={language}
              sites={places.sites}
              stories={stories}
              order={shown}
              minutes={arrivals.minutes}
              costs={arrivals.pesos}
              ferry={arrivals.ferry}
              kinds={kinds}
              onKind={(kind) => {
                const next = new Set(kinds)
                if (!next.delete(kind)) next.add(kind)
                setKinds(next)
              }}
              onAllKinds={() => setKinds(new Set())}
              days={weather.days}
              day={weather.day}
              onDay={weather.setDay}
              weatherDown={weather.isDown}
              skyAt={skyAt}
              onChoose={open}
            />
          </>
        )}

        <footer>
          {speed && <p>{t.searchTook(number(speed.labels), number(Math.max(1, speed.took)))}</p>}
          <p>{t.caveat}</p>
          <p>{t.sources}</p>
          <p>
            <a href={`${import.meta.env.BASE_URL}estado.html`}>{t.status}</a> ·{' '}
            <a href="https://github.com/tottivega/escapada">{t.code}</a>
          </p>
        </footer>
      </div>
      <div className="map" ref={container}>
        {mapProblem && <p>{t[mapProblem]}</p>}
      </div>
    </main>
  )
}
