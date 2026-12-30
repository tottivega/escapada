# Accuracy

How far to trust the map, what it gets wrong, and how each number was measured.

## The small network against INEGI's full one

The browser gets 204,993 links instead of 5,367,810 roads. `npm run data:check` drives from 200
towns spread over the list to every other town, on both networks, and compares the trips of 30
minutes to 8 hours:

| Way of driving                |   Trips | Less than 1% longer | Worst | Lost |
| ----------------------------- | ------: | ------------------: | ----: | ---: |
| As fast as possible           | 501,863 |         almost 100% |  0.0% |    0 |
| Without tolls                 | 370,032 |         almost 100% |  9.0% |    0 |
| An hour is worth 120 pesos \* | 424,286 |         almost 100% |  4.4% |    0 |
| An hour is worth 500 pesos \* | 426,045 |         almost 100% |  2.3% |    0 |

\* The roads were chosen without ever driving this way, so these two rows are the honest ones. In
them, "longer" counts time plus money turned into time.

Without tolls, every trip that comes out more than 1.5% longer ends in the same town, La Magdalena
Contreras, about 5 minutes later. That is the check being strict: it stays off every toll road, and
a few free meters were joined to one. The app only avoids the booths, and gets there as fast as the
full network does.

Getting there took three corrections:

- **Choosing roads from few towns.** Driving only from the municipal seats looked perfect from those
  seats. From other towns, one trip in a hundred came out 38% longer. Now every town takes part.
- **Corners to turn back.** Where a left turn is forbidden, people drive to the next corner and turn
  around. Joining that corner into a longer link sent them to its far end, and made some trips up to
  22% longer. Now those corners stay.
- **Slow lanes.** Next to a fast lane, a slower and longer one looks useless, so it was dropped. But
  sometimes it is the only one allowed to turn, and some trips near Mérida came out 47% longer. This
  check drove from 24 towns then, and showed only a trace of it.

One town of 4,913 is missing: San Juan Quiahije, in Oaxaca. In INEGI's data, its 7.5 km of roads are
not connected to the rest of the country.

This check uses one middle price per plaza on both networks, so it says nothing about tickets. The
next one does.

## Tolls against the official prices

On closed toll roads the price depends on where you got in, and INEGI lists 1,222 prices for pairs
of entrance and exit. `npm run data:check` drives from every entrance to every exit of those, and
compares what the search charges with what INEGI says:

| Of 698 prices checked                                        |     |
| ------------------------------------------------------------ | --: |
| Exact, 11 of them refunds                                    | 657 |
| Exit across the road, exact from the booth on the right side |  26 |
| Unexplained                                                  |  15 |

The other 524 prices are not checked:

- 519 use a booth that no trip between towns or to a sight goes through, so it is not in the
  browser's network. Most are ramps of city toll roads around Mexico City.
- 5 are a zero or a refund larger than what the entrance charged. INEGI does not explain those. The
  map reads the zeros as paid at the entrance, and the refunds as a discount.

INEGI lists every pair of booths, even when the exit is on the other carriageway and nobody can
drive straight to it. That explains 26 of them. Of the last 15, twelve start or end at booths around
Chamapa and Lechería, northwest of Mexico City. All of them involve leaving the toll road on the
way, and none is a direct drive with the wrong price.

## The 3-peso shortcut

At each junction, the search drops a slower route unless it saves at least 3 pesos. Without that
rule it has to keep 58 million routes from Mexico City, which takes 19 seconds. With it, 3.9 million
in less than one.

Mexico City is the mild case: Guadalajara keeps 6.8 million and takes 1.5 seconds.

`npm run data:check` also measures what the rule costs, over 11,263 combinations of budget and sight
from Mexico City, Guadalajara and Oaxaca:

- 96% of the arrival times are the same to within a minute, and 99% to within 7.
- The worst one is 31 minutes later.
- 79 (0.7%) go dark, because the only affordable route was within a few pesos of the budget.
- The cheapest way to get somewhere costs 4 pesos more than it could in half of the cases, and 19 at
  worst, one way. That is more than 3 because the rule applies again at every junction.

## Time and memory

One search from Mexico City takes 0.6 to 0.9 seconds on one core of a cloud server, and the engine
peaks at 310 MB of memory, half of it for Node and the road network. Meeting halfway with
Guadalajara keeps two searches and peaks at 540 MB. A laptop has room for that. It has not been
tried on a phone with little memory, where the browser may close the page. Raising the 3 pesos is
the first thing to try there, because it decides how many routes are kept.

## What the map does not know

- **Traffic.** Times use the speed that INEGI gives each road, adjusted by nothing. Leaving Mexico
  City on a Friday will take longer.
- **Tolls after INEGI's 2026 edition.** Prices are for cars. Some toll roads charge less with an
  electronic tag, and the map shows the listed price.
- **The way back.** It is taken to cost the same as the way there. Around a few toll plazas that
  charge in one direction only, it does not.
- **The last stretch.** Some places are not next to a road. The map drives to the closest one and,
  when it stops a kilometer or more away, says how far, in a straight line. It does not know the
  path, the boat or its price. Which places need a boat is worked out from the coastline and from
  names, so a few may be wrong.
- **Ferry tickets.** The time on a ferry counts, but not its price or its timetable, and the app
  says so. The long ferries across the Gulf of California are left out, because the ticket is a
  large part of the cost and INEGI does not say how much it is.
- **Opening hours.** Places that the culture ministry marks as closed are left out, and nothing else
  is known about schedules.
- **Your car.** Fuel is distance times what you set under "My car", where the pictures are [typical
  cars](#typical-cars). Mountains drink more.
- **Safety, closures and landslides.** The map has no data about them. Ask before you go.

## Typical cars

Few people know how far their car goes on a liter, so "My car" has a picture for each type:

| Car           | In the laboratory | In the app |
| ------------- | ----------------: | ---------: |
| Compact       |         21.8 km/l |    15 km/l |
| Sedan         |         19.2 km/l |    13 km/l |
| SUV           |         15.1 km/l |    10 km/l |
| Van or pickup |         11.4 km/l |     8 km/l |

The laboratory column comes from the [2023 catalogue of
Conuee](https://www.gob.mx/cms/uploads/attachment/file/913595/Cat_logo_de_Rendimientos_2023_mayo2024.pdf),
the energy saving commission. It is the median of 7 small city cars, 18 sedans, 17 SUVs and 18 vans
and pickups, picked by hand among the well-known ones, without hybrids or diesels.

Nobody gets those numbers on the road, and the catalogue says so. The app takes 13 km/l for a sedan,
which is an estimate and not a measurement, and lowers the others in the same proportion, rounded to
whole numbers. Compacts vary the most, from 17 to 22 in the laboratory.
