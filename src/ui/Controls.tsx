import { useId, useRef, useState, type CSSProperties } from 'react'
import { findTowns, nearestTown, type Town } from '../data/load.ts'
import { pesos, type Text } from '../i18n.ts'
import { RAMP } from '../map/ramp.ts'
import { CarPicture, CARS } from './cars.tsx'
import type { Car } from './link.ts'

const MIN_HOURS = 0.5

interface Props {
  t: Text
  towns: Town[]
  /** One town, or two when people want to meet. */
  origins: Town[]
  onOrigins(towns: Town[]): void
  hours: number
  maxHours: number
  onHours(hours: number): void
  budget: number
  maxBudget: number
  onBudget(budget: number): void
  car: Car
  onCar(car: Car): void
}

export function Controls(p: Props) {
  const { t } = p
  const [mine, friends] = p.origins
  const [inviting, setInviting] = useState(false)
  const meeting = p.origins.length > 1
  return (
    <>
      <TownPicker
        t={t}
        label={t.from}
        towns={p.towns}
        town={mine}
        except={friends}
        onTown={(town) => p.onOrigins(friends ? [town, friends] : [town])}
      />
      {meeting || inviting ? (
        <div className="friend">
          <TownPicker
            t={t}
            label={t.andFrom}
            towns={p.towns}
            town={friends}
            except={mine}
            onTown={(town) => {
              setInviting(false)
              p.onOrigins([mine, town])
            }}
            onLeave={() => setInviting(false)}
          />
          {meeting && (
            <button className="plain" onClick={() => p.onOrigins([mine])}>
              {t.noMeet}
            </button>
          )}
        </div>
      ) : (
        <button className="plain invite" onClick={() => setInviting(true)}>
          {t.meet}
        </button>
      )}
      <div className="dials">
        <label className="dial">
          <span>
            <strong>{hoursText(p.hours)}</strong> {meeting ? t.oneWayEach : t.oneWay}
          </span>
          <input
            type="range"
            className="hours"
            style={{ '--ramp': hoursTrack(p.hours, p.maxHours) } as CSSProperties}
            aria-label={t.hours}
            aria-valuetext={hoursText(p.hours)}
            min={MIN_HOURS}
            max={p.maxHours}
            step={0.25}
            value={p.hours}
            onChange={(e) => p.onHours(Number(e.target.value))}
          />
        </label>
        <label className="dial">
          <span>
            <strong>{pesos(p.budget)}</strong> {meeting ? t.roundTripEach : t.roundTrip}
          </span>
          <input
            type="range"
            aria-label={t.budget}
            aria-valuetext={pesos(p.budget)}
            min={100}
            max={p.maxBudget}
            step={50}
            value={p.budget}
            onChange={(e) => p.onBudget(Number(e.target.value))}
          />
        </label>
      </div>
      <details className="car">
        <summary>
          {t.car}: {p.car.kmPerLiter} km/l, {pesos(p.car.pesosPerLiter)}/l
        </summary>
        <div className="models">
          {CARS.map(({ kind, kmPerLiter, pictures }) => (
            <button
              key={kind}
              title={`${t.cars[kind]}, ${kmPerLiter} km/l`}
              aria-label={`${t.cars[kind]}, ${kmPerLiter} km/l`}
              aria-pressed={p.car.kmPerLiter === kmPerLiter}
              onClick={(e) => {
                // Safari does not do it, and would leave a half typed number in the box.
                e.currentTarget.focus()
                p.onCar({ ...p.car, kmPerLiter })
              }}
            >
              {pictures.map((picture) => (
                <CarPicture key={picture} kind={picture} />
              ))}
            </button>
          ))}
        </div>
        <div>
          <Amount
            label={t.kmPerLiter}
            value={p.car.kmPerLiter}
            min={3}
            max={60}
            onChange={(kmPerLiter) => p.onCar({ ...p.car, kmPerLiter })}
          />
          <Amount
            label={t.pricePerLiter}
            value={p.car.pesosPerLiter}
            min={5}
            max={60}
            onChange={(pesosPerLiter) => p.onCar({ ...p.car, pesosPerLiter })}
          />
        </div>
      </details>
    </>
  )
}

/** The slider is also the legend: its track has the colors the roads get at each hour. */
function hoursTrack(hours: number, max: number) {
  // The thumb's center travels less than the full width of the track.
  const at = (hour: number) =>
    `calc(13px + ${(hour - MIN_HOURS) / (max - MIN_HOURS)} * (100% - 26px))`
  const colors = RAMP.map((color, i) => `${color} ${at((i / (RAMP.length - 1)) * max)}`)
  const limit = at(hours)
  const beyond = 'rgb(0 60 41 / 0.82)'
  return `linear-gradient(90deg, transparent ${limit}, ${beyond} ${limit}), linear-gradient(90deg, ${colors.join()})`
}

function hoursText(hours: number) {
  const whole = Math.floor(hours)
  const minutes = Math.round((hours - whole) * 60)
  if (!whole) return `${minutes} min`
  return minutes ? `${whole} h ${minutes}` : `${whole} h`
}

function Amount(p: {
  label: string
  value: number
  min: number
  max: number
  onChange(value: number): void
}) {
  // Typing goes through values that make no sense yet, like an empty box.
  const [typed, setTyped] = useState<string>()
  return (
    <label>
      <input
        type="number"
        inputMode="decimal"
        min={p.min}
        max={p.max}
        step={0.1}
        value={typed ?? p.value}
        onChange={(e) => {
          setTyped(e.target.value)
          const value = Number(e.target.value)
          if (value >= p.min && value <= p.max) p.onChange(value)
        }}
        onBlur={() => setTyped(undefined)}
      />
      {p.label}
    </label>
  )
}

function TownPicker({
  t,
  label,
  towns,
  town: current,
  except,
  onTown,
  onLeave,
}: {
  t: Text
  label: string
  towns: Town[]
  /** Without one, the box opens ready to type. */
  town?: Town
  /** Where the other person comes from. Two people in one town have nothing to look for here. */
  except?: Town
  onTown(town: Town): void
  onLeave?(): void
}) {
  const id = useId()
  const [typed, setTyped] = useState<string | null>(null)
  /** Position in the list of what Enter would pick, or -1. */
  const [active, setActive] = useState(-1)
  /** Counts up whenever an answer about the location would come too late. */
  const question = useRef(0)
  const [problem, setProblem] = useState<'noLocation' | 'farAway' | null>(null)
  const open = typed !== null
  const matches = open ? findTowns(towns, typed).filter((town) => town !== except) : []
  const canLocate = open && !typed && 'geolocation' in navigator
  const choices = matches.length + (canLocate ? 1 : 0)

  const pick = (town: Town) => {
    question.current++
    setTyped(null)
    setProblem(null)
    onTown(town)
    ;(document.activeElement as HTMLElement | null)?.blur()
  }
  const locate = () => {
    const asked = ++question.current
    const giveUp = (reason: typeof problem) => {
      setTyped(null)
      setProblem(reason)
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (asked !== question.current) return
        const town = nearestTown(towns, coords.longitude, coords.latitude)
        if (!town) giveUp('farAway')
        else if (town !== except) pick(town)
      },
      () => {
        if (asked === question.current) giveUp('noLocation')
      },
    )
  }

  return (
    <div className="town">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
        placeholder={t.search}
        autoFocus={!current}
        value={typed ?? current?.name ?? ''}
        onFocus={() => {
          setTyped('')
          // Enter does nothing until something is typed or picked with the arrows.
          setActive(-1)
        }}
        onBlur={(e) => {
          // Leaving the box cancels the question. Answering the browser's own dialog takes the focus
          // away as well, but the box is still the active element then.
          if (document.activeElement !== e.currentTarget) question.current++
          setTyped(null)
          onLeave?.()
        }}
        onChange={(e) => {
          setTyped(e.target.value)
          setActive(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive(Math.min(active + 1, choices - 1))
          else if (e.key === 'ArrowUp') setActive(Math.max(active - 1, 0))
          else if (e.key === 'Enter' && matches[active]) pick(matches[active])
          else if (e.key === 'Enter' && canLocate && active === matches.length) locate()
          else if (e.key === 'Escape') e.currentTarget.blur()
          else return
          e.preventDefault()
        }}
      />
      {open && (
        <ul
          id={`${id}-list`}
          role="listbox"
          // The input has to keep the focus, or the list would close before the click arrives.
          onMouseDown={(e) => e.preventDefault()}
        >
          {matches.map((town, i) => (
            <li
              key={town.key}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onClick={() => pick(town)}
            >
              {town.name}
              <small>{[town.municipality, town.state].filter(Boolean).join(', ')}</small>
            </li>
          ))}
          {matches.length === 0 && <li className="none">{t.noTown}</li>}
          {canLocate && (
            <li
              className="near"
              id={`${id}-${matches.length}`}
              role="option"
              aria-selected={active === matches.length}
              onClick={locate}
            >
              {t.nearMe}
            </li>
          )}
        </ul>
      )}
      {problem && <p role="alert">{t[problem]}</p>}
    </div>
  )
}
