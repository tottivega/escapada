# Accuracy

How far to trust the map, what it gets wrong, and how each number was measured.

## The small network against INEGI's full one

The browser gets 205,318 links instead of 5,367,826 roads. `npm run data:check` drives from 24 towns
spread over the list to every other town, on both networks, and compares the trips of 30 minutes to 8
hours:

| Way of driving                |  Trips | Less than 1% longer | Worst | Lost |
| ----------------------------- | -----: | ------------------: | ----: | ---: |
| As fast as possible           | 61,528 |         almost 100% |  8.1% |    0 |
| Without tolls                 | 47,751 |         almost 100% |  5.7% |    0 |
| An hour is worth 120 pesos \* | 53,451 |         almost 100% |  4.6% |    0 |
| An hour is worth 500 pesos \* | 53,750 |               99.9% |  5.9% |    0 |

\* The roads were chosen without ever driving this way, so these two rows are the honest ones.

Getting there took two corrections, and the check found both:

- **Choosing roads from few towns.** Driving only from the 2,465 municipal seats looked perfect from
  those seats. From other towns, one trip in a hundred came out 38% longer. Now every town takes part.
- **Corners to turn back.** Where a left turn is forbidden, people drive to the next corner and turn
  around. Joining that corner into a longer link sent them to its far end, and made some trips up to
  22% longer. Now those corners stay.

One town of 4,889 is missing: San Juan Quiahije, in Oaxaca. In INEGI's data, its 7.5 km of roads are not
connected to the rest of the country.

This check uses one middle price per plaza on both networks, so it says nothing about tickets. The
next one does.

## Tolls against the official prices

On closed toll roads the price depends on where you got in. `npm run data:check` also drives from
every entrance to every exit that lists a price for it, and compares what the search charges with what
INEGI says:

| Of 686 listed prices                                         |     |
| ------------------------------------------------------------ | --: |
| Exact                                                        | 645 |
| Exit across the road, exact from the booth on the right side |  26 |
| Unexplained                                                  |  15 |

INEGI lists every pair of booths, even when the exit is on the other carriageway and nobody can drive
straight to it. That explains 26 of them. Of the last 15, ten are around Chamapa and Lechería, west of
Mexico City. All of them involve leaving the toll road on the way, and none is a direct drive with the
wrong price.

## The 3-peso shortcut

The search drops a slower route unless it saves at least 3 pesos. Without that rule it has to keep 48
million routes from Mexico City, which takes 21 seconds. With it, 3.3 million and about one second.

What it costs, over 11,221 combinations of budget and sight from Mexico City, Guadalajara and Oaxaca:

- About 95% of the arrival times are the same to within a minute, and 99% to within 8.
- The worst one is 33 minutes later.
- 81 sights (0.7%) go dark, because the only affordable route was within a few pesos of the budget.

## What the map does not know

- **Traffic.** Times use the speed that INEGI gives each road, adjusted by nothing. Leaving Mexico City
  on a Friday will take longer.
- **Tolls after INEGI's 2026 edition.** Prices are for cars. Some toll roads charge less with an
  electronic tag, and the map shows the listed price.
- **The way back.** It is taken to cost the same as the way there. Around a few toll plazas that charge
  in one direction only, it does not.
- **Your car.** Fuel is distance times what you set under "My car". Mountains drink more.
- **Safety, closures and landslides.** No public source has them in usable form. Ask before you go.
