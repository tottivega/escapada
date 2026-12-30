/** Typical cars, for people who do not know what theirs drinks. docs/accuracy.md says why these numbers. */
export const CARS = [
  { kind: 'compact', kmPerLiter: 15, pictures: ['compact'] },
  { kind: 'sedan', kmPerLiter: 13, pictures: ['sedan'] },
  { kind: 'suv', kmPerLiter: 10, pictures: ['suv'] },
  { kind: 'van', kmPerLiter: 8, pictures: ['van', 'pickup'] },
] as const

type Picture = (typeof CARS)[number]['pictures'][number]

/** Seen from the side, all to the same scale: the width, the centers of the wheels, and the body. */
const DRAWINGS: Record<Picture, [width: number, wheels: number[], body: string]> = {
  compact: [
    34,
    [8.8, 26.1],
    'M2 15.5V11c0-2 .8-3.2 1.8-4.6L6 3.3C6.9 2 8 1.5 9.6 1.5h8.2c1.7 0 2.9.5 4 1.6l4.6 4.7 3.4.8c1.7.4 2.5 1.5 2.5 3.2v3.7c0 .7-.4 1-1 1h-1.2a4.2 4.2 0 0 0-8.4 0h-8.9a4.2 4.2 0 0 0-8.4 0H3c-.7 0-1-.4-1-1zM8 4.5 5.8 8h7.4V4h-4c-.6 0-.9.1-1.2.5zM15.2 4v4h8.3l-3.3-3.3c-.5-.5-1-.7-1.7-.7z',
  ],
  sedan: [
    44,
    [11.5, 35.4],
    'M1.5 15V11.5c0-1.5.7-2.5 2-2.9l4.8-1.3 5-4C14.7 2.2 16 1.8 17.7 1.8h6.6c1.7 0 3 .4 4.3 1.5l5.3 4.2 5.5 1c2 .4 3.1 1.5 3.1 3.3v3.5c0 .7-.4 1-1 1h-2.3a4.2 4.2 0 0 0-8.4 0H15.7a4.2 4.2 0 0 0-8.4 0H2.6c-.7 0-1.1-.4-1.1-1.3zM15 5.2 11.8 8h8.4V4.2h-2.3c-1.2 0-2 .2-2.9 1zM22.2 4.2V8h8.3l-3.6-2.9c-.8-.6-1.5-.9-2.5-.9z',
  ],
  suv: [
    42,
    [11.1, 33.1],
    'M1.5 14.5V9c0-1.2.3-2 .9-3l1.8-3.3C5 1.2 6 .6 7.7.6h15.6c1.7 0 2.9.5 4 1.7L31.5 7l5.7 1c2 .4 3.1 1.4 3.1 3.3v3.9c0 .8-.4 1.3-1.2 1.3h-1.4a4.6 4.6 0 0 0-9.2 0H15.7a4.6 4.6 0 0 0-9.2 0H3c-1 0-1.5-.6-1.5-2zM6.6 3.8 4.8 7.2h5.5V3H7.9c-.6 0-1 .2-1.3.8zM12.3 3v4.2h6.4V3zM20.7 3v4.2h7.6l-3-3.4c-.5-.6-1-.8-1.8-.8z',
  ],
  van: [
    44,
    [11.4, 35.2],
    'M1.5 14.5V3c0-1.7.9-2.5 2.5-2.5h24.5c1.8 0 3 .5 4 2l3.8 5.7 4 1.2c1.6.5 2.2 1.5 2.2 3.2v2.7c0 .8-.4 1.2-1.2 1.2h-1.5a4.4 4.4 0 0 0-8.8 0H15.8a4.4 4.4 0 0 0-8.8 0H3c-1 0-1.5-.6-1.5-2zM4.5 3.2v4.6h7.3V3.2zM13.8 3.2v4.6h7.3V3.2zM23.1 3.2v4.6h9.7L30.3 4.1c-.5-.7-.9-.9-1.7-.9z',
  ],
  pickup: [
    48,
    [11.3, 37.8],
    'M1.5 14.5V8.7c0-.7.4-1.1 1.1-1.1h16.6V3.2c0-1.6.8-2.4 2.4-2.4h6.1c1.7 0 2.8.5 3.8 1.9l3.5 4.9 7.5 1.2c2.2.4 3.5 1.5 3.5 3.5v2.9c0 .8-.4 1.3-1.2 1.3h-2.3a4.6 4.6 0 0 0-9.2 0H15.9a4.6 4.6 0 0 0-9.2 0H2.9c-1 0-1.4-.6-1.4-2zM21.8 3.3v4.3h9.9l-2.5-3.5c-.4-.6-.8-.8-1.5-.8z',
  ],
}

export function CarPicture({ kind }: { kind: Picture }) {
  const [width, wheels, body] = DRAWINGS[kind]
  return (
    <svg viewBox={`0 0 ${width} 21`} aria-hidden="true">
      <path d={body} fillRule="evenodd" />
      {wheels.map((x) => (
        <circle key={x} cx={x} cy="17" r="3.1" />
      ))}
    </svg>
  )
}
