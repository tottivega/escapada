import { MAX_BUDGET, MAX_HOURS } from '../engine/protocol.ts'

export interface Car {
  kmPerLiter: number
  pesosPerLiter: number
}

/** What a shared link remembers. */
export interface LinkState {
  town: string
  /** Where the other person comes from, when two want to meet. */
  friend?: string
  hours: number
  budget: number
  car: Car
  site?: string
}

const DEFAULTS: LinkState = {
  town: '090150001',
  hours: 3,
  budget: 1200,
  car: { kmPerLiter: 13, pesosPerLiter: 24 },
}

export function readLink(search = location.search): LinkState {
  const q = new URLSearchParams(search)
  const read = (key: string, fallback: number, min: number, max: number) => {
    const value = Number(q.get(key))
    return q.get(key) && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
  }
  const town = q.get('desde') || DEFAULTS.town
  const friend = q.get('con') || undefined
  return {
    town,
    friend: friend === town ? undefined : friend,
    // In the steps of the sliders.
    hours: Math.round(read('horas', DEFAULTS.hours, 0.5, MAX_HOURS) * 4) / 4,
    budget: Math.round(read('pesos', DEFAULTS.budget, 100, MAX_BUDGET) / 50) * 50,
    car: {
      kmPerLiter: read('kml', DEFAULTS.car.kmPerLiter, 3, 60),
      pesosPerLiter: read('litro', DEFAULTS.car.pesosPerLiter, 5, 60),
    },
    site: q.get('lugar') || undefined,
  }
}

let pending = 0

export function writeLink(state: LinkState) {
  const q = new URLSearchParams({
    desde: state.town,
    horas: String(state.hours),
    pesos: String(state.budget),
  })
  if (state.friend) q.set('con', state.friend)
  if (state.car.kmPerLiter !== DEFAULTS.car.kmPerLiter) q.set('kml', String(state.car.kmPerLiter))
  if (state.car.pesosPerLiter !== DEFAULTS.car.pesosPerLiter)
    q.set('litro', String(state.car.pesosPerLiter))
  const list = `?${q}`
  if (state.site) q.set('lugar', state.site)
  const now = `?${q}`
  clearTimeout(pending)
  // Opening a place is a step the back button can undo, so it has to be there before anyone presses it.
  if (state.site && !new URLSearchParams(location.search).has('lugar')) {
    history.replaceState(history.state, '', list)
    history.pushState({ opened: true }, '', now)
    return
  }
  // Browsers limit how often the address can change, and sliders change it constantly.
  pending = window.setTimeout(() => history.replaceState(history.state, '', now), 250)
}

/** Goes back to the list. Without this, the back button would have to be pressed twice. */
export function leavePlace() {
  if (history.state?.opened) history.back()
}
