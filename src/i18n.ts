import type { Group } from './data/places.ts'

export type Language = 'es' | 'en'

const es = {
  title: 'Escapada: ¿a dónde llego?',
  from: 'Desde',
  oneWay: 'de camino, ida',
  roundTrip: 'casetas y gasolina, ida y vuelta',
  hours: 'Horas de camino',
  budget: 'Presupuesto',
  search: 'Busca tu ciudad o pueblo',
  noTown: 'No encontramos ese lugar',
  nearMe: 'Usar mi ubicación',
  noLocation: 'No pudimos ubicarte. Escribe tu ciudad.',
  farAway: 'No hay ciudades de México cerca de ti. Escribe una.',
  loading: 'Cargando el mapa',
  within: (n: string) => `${n} lugares a tu alcance`,
  nothing: 'Ningún lugar a tu alcance. Sube las horas o el presupuesto.',
  nothingEver: 'No hay lugares, ni con el máximo de horas y presupuesto.',
  day: 'Día',
  today: 'hoy',
  tomorrow: 'mañana',
  more: 'Ver más',
  back: 'Volver a la lista',
  waysFrom: (town: string) => `Cómo llegar desde ${town}`,
  tooFar: (hours: number, budget: string) =>
    `Fuera de alcance: queda a más de ${hours} horas o cuesta más de ${budget}, ida y vuelta.`,
  fastest: 'La más rápida',
  nearlyFastest: 'Casi la más rápida',
  cheapest: 'La más barata',
  nearlyCheapest: 'Casi la más barata',
  only: 'La mejor ruta',
  overBudget: 'se pasa de tu presupuesto',
  receipt: 'La cuenta',
  fuel: (km: string) => `Gasolina, ${km} km`,
  noTolls: 'Sin casetas',
  booth: 'Caseta sin nombre',
  oneWayTotal: 'Ida',
  roundTripTotal: 'Ida y vuelta',
  refund: 'devolución',
  unpaved: (km: string) => `Incluye ${km} km de terracería`,
  ferry: 'Incluye un transbordador. Su boleto no está en la cuenta.',
  plusFerry: 'más el transbordador',
  plusBoat: 'más la lancha',
  boat: (km: number) =>
    `La carretera termina a ${km} km. El resto es en lancha, y no está en la cuenta.`,
  beyond: (km: number) => `El camino te deja a ${km} km del lugar, en línea recta.`,
  noMap: 'No se pudo dibujar el mapa. La lista sí funciona.',
  slowMap: 'El mapa está tardando. La lista ya funciona.',
  weather: 'Clima',
  rain: (n: number) => `${n}% lluvia`,
  sky: (words: string) => words.toLowerCase(),
  noWeather: 'Clima no disponible por ahora.',
  directions: 'Abrir en Google Maps',
  ficha: 'Horarios y contacto',
  photo: (author: string) => `Foto de ${author}`,
  car: 'Mi coche',
  cars: { compact: 'Compacto', sedan: 'Sedán', suv: 'SUV', van: 'Van o pickup' },
  kmPerLiter: 'km por litro',
  pricePerLiter: 'pesos por litro',
  caveat:
    'Los tiempos no cuentan tráfico, clima ni paradas, y las casetas pueden haber cambiado. No avisamos de tramos peligrosos: infórmate antes de salir.',
  sources: 'Datos: INEGI (Red Nacional de Caminos 2026), SIC y SMN. Fotos: Wikimedia Commons.',
  status: '¿Funcionan los sitios de datos públicos?',
  code: 'Código',
  failed: 'No se pudo cargar el mapa.',
  retry: 'Reintentar',
  all: 'Todo',
  groups: {
    town: 'Pueblos mágicos',
    beach: 'Playas',
    nature: 'Naturaleza',
    history: 'Historia',
    family: 'Con niños',
  } satisfies Record<Group, string>,
}

/** SMN describes the sky with these words. */
const SKIES: Record<string, string> = {
  Despejado: 'clear',
  'Poco nuboso': 'mostly clear',
  'Medio nublado': 'partly cloudy',
  'Cielo nublado': 'cloudy',
  'Cielo cubierto': 'overcast',
}

const en: typeof es = {
  title: 'Escapada: where can I get to?',
  from: 'From',
  oneWay: 'of driving, one way',
  roundTrip: 'tolls and gas, there and back',
  hours: 'Hours of driving',
  budget: 'Budget',
  search: 'Search your city or town',
  noTown: 'We could not find that place',
  nearMe: 'Use my location',
  noLocation: 'We could not locate you. Type your city.',
  farAway: 'There are no Mexican towns near you. Type one.',
  loading: 'Loading the map',
  within: (n) => `${n} places within reach`,
  nothing: 'Nothing within reach. Raise the hours or the budget.',
  nothingEver: 'No places, even at the maximum hours and budget.',
  day: 'Day',
  today: 'today',
  tomorrow: 'tomorrow',
  more: 'Show more',
  back: 'Back to the list',
  waysFrom: (town: string) => `Getting there from ${town}`,
  tooFar: (hours: number, budget: string) =>
    `Out of reach: more than ${hours} hours away, or more than ${budget} there and back.`,
  fastest: 'Fastest',
  nearlyFastest: 'Nearly the fastest',
  cheapest: 'Cheapest',
  nearlyCheapest: 'Nearly the cheapest',
  only: 'Best route',
  overBudget: 'over your budget',
  receipt: 'The bill',
  fuel: (km) => `Gas, ${km} km`,
  noTolls: 'No tolls',
  booth: 'Unnamed toll booth',
  oneWayTotal: 'One way',
  roundTripTotal: 'There and back',
  refund: 'refund',
  unpaved: (km) => `Includes ${km} km of dirt road`,
  ferry: 'Includes a ferry. Its ticket is not in the bill.',
  plusFerry: 'plus the ferry',
  plusBoat: 'plus a boat',
  boat: (km) => `The road ends ${km} km away. The rest is by boat, and it is not in the bill.`,
  beyond: (km) => `The road leaves you ${km} km from the place, in a straight line.`,
  noMap: 'The map could not be drawn. The list still works.',
  slowMap: 'The map is taking a while. The list already works.',
  weather: 'Weather',
  rain: (n) => `${n}% rain`,
  sky: (words) => SKIES[words] ?? words.toLowerCase(),
  noWeather: 'Weather unavailable right now.',
  directions: 'Open in Google Maps',
  ficha: 'Hours and contact',
  photo: (author) => `Photo by ${author}`,
  car: 'My car',
  cars: { compact: 'Compact', sedan: 'Sedan', suv: 'SUV', van: 'Van or pickup' },
  kmPerLiter: 'km per liter',
  pricePerLiter: 'pesos per liter',
  caveat:
    'Times ignore traffic, weather and stops, and tolls may have changed. We do not flag dangerous roads: check before you go.',
  sources: 'Data: INEGI (Red Nacional de Caminos 2026), SIC and SMN. Photos: Wikimedia Commons.',
  status: "Are Mexico's public data sites up?",
  code: 'Code',
  failed: 'The map could not load.',
  retry: 'Try again',
  all: 'All',
  groups: {
    town: 'Magic towns',
    beach: 'Beaches',
    nature: 'Nature',
    history: 'History',
    family: 'With kids',
  },
}

export const TEXT = { es, en }
export type Text = typeof es

export function preferredLanguage(): Language {
  try {
    const saved = localStorage.getItem('language')
    if (saved === 'es' || saved === 'en') return saved
  } catch {
    // Some browsers forbid storage.
  }
  return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'
}

export function rememberLanguage(language: Language) {
  try {
    localStorage.setItem('language', language)
  } catch {
    // It will have to be chosen again next time.
  }
}

export const number = (n: number) => Math.round(n).toLocaleString('es-MX')
export const pesos = (n: number) => `${n < 0 ? '−' : ''}$${number(Math.abs(n))}`

export function duration(minutes: number): string {
  const exact = Math.max(1, Math.round(minutes))
  if (exact < 60) return `${exact} min`
  const rounded = Math.round(minutes / 5) * 5
  const h = Math.floor(rounded / 60)
  const m = rounded % 60
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}
