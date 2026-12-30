# Accuracy

How far to trust the map, what it gets wrong, and how each number was measured.

## The small network against INEGI's full one

The browser gets 205,332 links instead of 5,367,810 roads. `npm run data:check` drives from 24 towns
spread over the list to every other town, on both networks, and compares the trips of 30 minutes to 8
hours:

| Way of driving                |  Trips | Less than 1% longer | Worst | Lost |
| ----------------------------- | -----: | ------------------: | ----: | ---: |
| As fast as possible           | 62,294 |         almost 100% |  8.6% |    0 |
| Without tolls                 | 48,132 |         almost 100% |  7.8% |    0 |
| An hour is worth 120 pesos \* | 53,858 |         almost 100% |  4.9% |    0 |
| An hour is worth 500 pesos \* | 54,150 |               99.9% |  6.1% |    0 |

\* The roads were chosen without ever driving this way, so these two rows are the honest ones.

Getting there took two corrections, and the check found both:

- **Choosing roads from few towns.** Driving only from the 2,465 municipal seats looked perfect from
  those seats. From other towns, one trip in a hundred came out 38% longer. Now every town takes part.
- **Corners to turn back.** Where a left turn is forbidden, people drive to the next corner and turn
  around. Joining that corner into a longer link sent them to its far end, and made some trips up to
  22% longer. Now those corners stay.

One town of 4,913 is missing: San Juan Quiahije, in Oaxaca. In INEGI's data, its 7.5 km of roads are not
connected to the rest of the country.

This check uses one middle price per plaza on both networks, so it says nothing about tickets. The
next one does.

## Tolls against the official prices

On closed toll roads the price depends on where you got in, and INEGI lists 1,222 prices for pairs of
entrance and exit. `npm run data:check` drives from every entrance to every exit of those, and compares
what the search charges with what INEGI says:

| Of 697 prices checked                                        |     |
| ------------------------------------------------------------ | --: |
| Exact, 11 of them refunds                                    | 656 |
| Exit across the road, exact from the booth on the right side |  26 |
| Unexplained                                                  |  15 |

The other 525 prices are not checked:

- 520 use a booth that no trip between towns or to a sight goes through, so it is not in the
  browser's network. Most are ramps of city toll roads around Mexico City.
- 5 are a zero or a refund larger than what the entrance charged. INEGI does not explain those.
  The map reads the zeros as paid at the entrance, and the refunds as a discount.

INEGI lists every pair of booths, even when the exit is on the other carriageway and nobody can drive
straight to it. That explains 26 of them. Of the last 15, ten are around Chamapa and Lechería, west of
Mexico City. All of them involve leaving the toll road on the way, and none is a direct drive with the
wrong price.

## The 3-peso shortcut

The search drops a slower route unless it saves at least 3 pesos. Without that rule it has to keep 48
million routes from Mexico City, which takes 21 seconds. With it, 3.3 million and about one second.

Mexico City is the mild case: Guadalajara keeps 6.9 million and takes 2.6 seconds.

`npm run data:check` also measures what the rule costs, over 11,296 combinations of budget and sight
from Mexico City, Guadalajara and Oaxaca:

- 96% of the arrival times are the same to within a minute, and 99% to within 7.
- The worst one is 33 minutes later.
- 84 (0.7%) go dark, because the only affordable route was within a few pesos of the budget.

## What the map does not know

- **Traffic.** Times use the speed that INEGI gives each road, adjusted by nothing. Leaving Mexico City
  on a Friday will take longer.
- **Tolls after INEGI's 2026 edition.** Prices are for cars. Some toll roads charge less with an
  electronic tag, and the map shows the listed price.
- **The way back.** It is taken to cost the same as the way there. Around a few toll plazas that charge
  in one direction only, it does not.
- **The last stretch.** Some places are not next to a road. The map drives to the closest one and says
  how far it stops from there, in a straight line. It does not know the path, the boat or its price.
  Which places need a boat is worked out from the coastline and from names, so a few may be wrong.
- **Ferry tickets.** The time on a ferry counts, but not its price or its timetable, and the app says
  so. The long ferries across the Gulf of California are left out, because they leave a few times a week.
- **Opening hours.** Places that the culture ministry marks as closed are left out, and nothing else is
  known about schedules.
- **Your car.** Fuel is distance times what you set under "My car". Mountains drink more.
- **Safety, closures and landslides.** The map has no data about them. Ask before you go.
