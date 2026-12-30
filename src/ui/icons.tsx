import type { DayForecast } from '../data/forecast.ts'
import type { Category } from '../data/places.ts'
import type { Text } from '../i18n.ts'

/** Pictograms in the style of Mexico's blue tourist signs: white shapes on a 24 by 24 grid. */
const PICTOGRAMS: Record<Category, string> = {
  town: 'M11 1h2v2h2v2h-2v2.2l4 2.8v4h4v8h-6v-4a3 3 0 0 0-6 0v4H3v-8h4v-4l4-2.8V5H9V3h2z',
  beach:
    'M12.9 3.1C8 1.6 3.6 4.300 2.200 8.700l8.300 2.500L7.400 19H3v2h18v-2H9.500l2.900-7.200 8.300 2.500C22 9.700 17.800 4.500 12.900 3.100z',
  water:
    'M12 1.500c3 4 5 6.300 5 9a5 5 0 0 1-10 0c0-2.700 2-5 5-9zM2 17c2 0 2-1.200 4-1.200S8 17 10 17s2-1.200 4-1.200S16 17 18 17s2-1.200 4-1.200V18c-2 0-2 1.200-4 1.200S16 18 14 18s-2 1.200-4 1.200S8 18 6 18s-2 1.200-4 1.200zm0 4c2 0 2-1 4-1s2 1 4 1 2-1 4-1 2 1 4 1 2-1 4-1v2c-2 0-2 1-4 1s-2-1-4-1-2 1-4 1-2-1-4-1-2 1-4 1z',
  nature: 'M9 4l4.200 7.300L15 8.500 23 21H1zM9 8l-2.300 4.200L9 13.500l2-1.200z',
  ruins: 'M9 3h6v4h2v4h2v4h2v5h-7v-5h-4v5H3v-5h2v-4h2V7h2z',
  museum: 'M12 2l10 5v2H2V7zM4 10.500h3V18H4zm6.500 0h3V18h-3zm6.500 0h3V18h-3zM2 19.500h20V22H2z',
  history: 'M2 21V9l3-2V4h2v3l3 2v3h4V9l3-2V4h2v3l3 2v12h-6v-4a4 4 0 0 0-8 0v4z',
  family:
    'M12 2a8 8 0 0 1 4.400 14.700L19 22h-2.500l-2-4.400a8 8 0 0 1-5 0L7.500 22H5l2.600-5.300A8 8 0 0 1 12 2zm0 2.200A5.800 5.800 0 1 0 12 15.800 5.800 5.800 0 0 0 12 4.200zM12 5l1.200 3.200L16.500 7l-1.300 3 1.300 3-3.300-1.200L12 15l-1.200-3.200L7.500 13l1.300-3-1.300-3 3.300 1.200z',
}

export function Pictogram({ kind }: { kind: Category }) {
  return (
    <svg className="pictogram" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PICTOGRAMS[kind]} fillRule="evenodd" />
    </svg>
  )
}

/** The same pictogram on its blue plate, as an image for the map. */
export async function plateImage(kind: Category, chosen = false): Promise<ImageData> {
  const size = 48
  const [plate, ink] = chosen ? ['#ffffff', '#0b5cab'] : ['#0b5cab', '#ffffff']
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48">
    <rect x="2" y="2" width="44" height="44" rx="9" fill="${plate}" stroke="#0a1213" stroke-width="3"/>
    <path transform="translate(9 9) scale(1.25)" d="${PICTOGRAMS[kind]}" fill="${ink}" fill-rule="evenodd"/></svg>`
  const image = new Image(size, size)
  image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')!
  context.drawImage(image, 0, 0)
  return context.getImageData(0, 0, size, size)
}

/** Below this chance of rain, the sky is what matters. */
const WET = 20
const CLOUD = 'M7 20a4.500 4.500 0 0 1-.4-9A6 6 0 0 1 18 11.600 4.300 4.300 0 0 1 17.700 20z'
const SMALL_CLOUD = 'M10 21a3.800 3.800 0 0 1-.3-7.600 5 5 0 0 1 9.500.500A3.600 3.600 0 0 1 19 21z'
const HIGH_CLOUD = 'M7 15.500a4.500 4.500 0 0 1-.4-9A6 6 0 0 1 18 7.100a4.300 4.300 0 0 1-.3 8.400z'
const RAYS = Array.from({ length: 8 }, (_, i) => i * 45)

function Sun({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g className="sun">
      <circle cx={x} cy={y} r={r} />
      {RAYS.map((turn) => (
        <path
          key={turn}
          d={`M${x} ${y - r - 2}V${y - r - 4.2}`}
          transform={`rotate(${turn} ${x} ${y})`}
        />
      ))}
    </g>
  )
}

/** The weather of a day as a drawing, and the chance of rain when there is one worth telling. */
export function Weather({ day, t }: { day: DayForecast; t: Text }) {
  const wet = day.rain >= WET
  const label = wet ? t.rain(day.rain) : t.sky(day.sky)
  const partly = day.sky === 'Poco nuboso' || day.sky === 'Medio nublado'
  const cloudy = day.sky === 'Cielo nublado' || day.sky === 'Cielo cubierto'
  return (
    <>
      <svg className="weather" viewBox="0 0 24 24" role="img" aria-label={label}>
        <title>{label}</title>
        {wet ? (
          <>
            <path d={HIGH_CLOUD} />
            <path
              className="drops"
              d="M8 18l-1.200 3.500M12.500 18l-1.200 3.500M17 18l-1.200 3.500"
            />
          </>
        ) : cloudy ? (
          <path d={CLOUD} />
        ) : partly ? (
          <>
            <Sun x={9} y={9} r={3.6} />
            <path className="front" d={SMALL_CLOUD} />
          </>
        ) : (
          <Sun x={12} y={12} r={4.6} />
        )}
      </svg>
      {wet && <span aria-hidden="true">{day.rain}%</span>}
    </>
  )
}
