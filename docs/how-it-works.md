# How it works

Escapada answers one question: with this much time and this much money, where can I get? This page
explains how, from INEGI's 2.9 GB file to a map that relights while you drag a slider.

## 1. Two costs, not one

A shortest path algorithm finds the fastest route, or the cheapest, but not both. In Mexico they are
rarely the same: from Mexico City to the beach in Acapulco, the toll road takes 4 hours and the free
one almost 7. Which one is right depends on your budget, so for every junction in the country the
search keeps _all the routes worth keeping_: each one cheaper than every route that arrives earlier.

This is a bi-objective search, and it used to be slow because each new route has to be compared with
all the ones already kept. [`search.ts`](../src/engine/search.ts) uses the idea behind
[BOA\*](https://doi.org/10.1609/icaps.v30i1.6655) (Hernández Ulloa et al., 2020): if routes are
processed in order of time, a new one is useful only if it is cheaper than the _cheapest_ kept so
far. One number per junction replaces the whole comparison.

Two more things make it fast enough for a browser:

- The queue is an array with one bucket per tenth of a second instead of a heap (Dial's algorithm).
  With a heap, the same search takes about twice as long. The memory of each route in the queue is
  used again as soon as it leaves.
- At each junction, a slower route must save at least 3 pesos to be kept. Those pesos can add up
  along the way, and [the accuracy page](accuracy.md#the-3-peso-shortcut) measures how much.

BOA\* itself looks for one destination and uses an estimate of what is left to get there. Here every
town and sight is a destination, so there is no estimate, and one search answers for all of them.

**Why not something faster?** Contraction hierarchies answer a trip across a continent in under a
millisecond, but they pay for it by preparing the network for one fixed cost. Here the cost has two
parts, the toll depends on where you got on, and the question is not one trip but thousands.
Precomputed tables would need one per town, car and fuel price. A plain search that takes under a
second, once per town, is simpler and needs no server.

Once the search is done, moving the budget slider needs no new one. The routes are already sorted by
time, so a worker goes over them once and works out again what is lit, in under 0.2 seconds, and
skips the positions that the slider has already left. Moving the hours slider does not even need the
worker: arrival times are in the graphics card, and the limit is a number in the
[shader](../src/map/roads-layer.ts).

Meeting halfway is the same search, once per person. Every place then takes the time of whoever
arrives last and the cost of whoever pays more, so the map lights up only where both can go.

## 2. Tolls depend on the past

Some toll roads charge a flat price. Others hand you a ticket at the entrance and charge at the exit
according to where you got in. A few give you money back if you leave early. So the price of a road
is not a property of the road, which is what most routing algorithms assume.

Here the ticket is part of the state: arriving somewhere holding a ticket from the booth of
Tepotzotlán is not the same as arriving with one from the booth of Palmillas, and they are only
compared with their own kind. Paying does not take the ticket away, because another booth further on
may charge by it too. A refund does, or the search would drive in circles collecting them. Leaving
the toll road also ends it, and a driver without a valid ticket pays the flat price or, where there
is none, the longest distance, as in real life. Otherwise the search would skip tolls by leaving for
one block.

It also found shortcuts that exist only on paper. North of Mexico City, INEGI draws a village street
that opens straight onto the lanes of the toll road, a few hundred meters after the booth of
Tepotzotlán, probably a crossing drawn as a junction. Going through the village saved the toll and
cost three minutes, so the map recommended it. [`backdoors.ts`](../pipeline/backdoors.ts) looks
around every booth for minor streets like that one, and forbids the turn.

"The toll road" is harder to tell than it sounds, because INEGI forgot to mark a few stretches in the
middle of some. So [`tickets.ts`](../pipeline/tickets.ts) drives from every entrance to every exit
that lists a price for it, and marks the short gaps it crosses on the way.
[The tests](../tests/search.test.ts) compare the search with brute force on 200 random networks that
mix all of these.

## 3. From 5.4 million roads to 205,000 links

INEGI's _Red Nacional de Caminos_ has 5,367,810 open roads, down to the last village street. A
browser does not need them all, but choosing is harder than it looks.

**What did not work:** the first attempt, which is not in the repository, was keeping highways and
avenues and dropping small streets. Real routes use a short street here and there to get from one
big road to another. Without them, half of the trips out of Oaxaca got at least 26 minutes longer.

**What worked:** asking the data. [`usage.ts`](../pipeline/usage.ts) drives from all 4,913 towns to
every town and sight within 10 hours, in four styles: as fast as possible, without tolls, and with
two different opinions about what an hour is worth. In those two, money counts as time, so they
reach less far. Roads nobody used are left out.

Then [`simplify.ts`](../pipeline/simplify.ts) joins every stretch between two junctions into one
link, straightens bends smaller than 60 meters, sorts junctions along a Hilbert curve so that
neighbors get similar numbers, and writes positions and junctions as differences between consecutive
values. After gzip, the result is 2.5 MB.

Forbidden turns survive this if they involve two roads. The 9% that span three or more are left out.
They are applied by giving the junction a [twin without the forbidden exit](../src/engine/turns.ts),
so the search does not even know that they exist.

[How much accuracy this costs](accuracy.md) has the numbers.

## 4. Drawing half a million pieces

The map draws the roads itself, with one [WebGL layer](../src/map/roads-layer.ts) on top of
MapLibre. Every straight piece of road is one instance of a rectangle: 551,255 of them.

- From far away it draws a second copy without the bends that are smaller than a pixel, which leaves
  212,144 pieces.
- Up close it skips what is off screen. The Hilbert order pays off again here: consecutive pieces
  are neighbors, so a box around each block of 1,024 is enough to tell.

Which roads are lit takes some care. The first driver to reach a junction may have spent everything
on tolls, while another gets there later with money to go on. Lighting only what the first one can
pay for left dark gaps on the way to towns that were in reach. So a road also lights up when any
route that the map shows goes through it.

## 5. Which places are worth it

INEGI lists sights and the culture ministry lists museums and ruins. Between them there are
thousands of places, and nothing says that Monte Albán is more of a trip than a village plaza.
Wikidata does: the number of languages with an article about a place is a good measure of fame.
[`stories.ts`](../pipeline/stories.ts) matches the lists by name and position, and adds famous
places that both official lists miss. What no rule gets right, like a park matched with the article
of a suburb of the same name, or an underwater museum that needs a boat, is corrected by hand in
[`edits.ts`](../pipeline/edits.ts).

A place also has to hang from a road, and that is where the first version went wrong. It took the
closest road for granted, so islands 30 km out at sea looked like a short drive, and towns whose
center is a pedestrian street, like Taxco and San Miguel de Allende, were not there at all. Now
[`attach.ts`](../pipeline/attach.ts) looks for the closest road open to cars and remembers how far
short it stops. If there is water in between, the app says that the rest is by boat, and that the
boat is not in the bill. [`data.test.ts`](../tests/data.test.ts) checks the files that ship, not
only the code that makes them.

The list mixes fame, how much of a trip it is, and the weather that day, and the kinds of place take
turns so that you do not get ten churches in a row.

## 6. Being a good guest

Everything comes from free public services, some of them fragile.

- The [downloader](../pipeline/fetch.ts) asks for one thing at a time, pauses in between, never
  downloads the same thing twice, and stops at the first refusal.
- Visitors never touch the weather service. A [small function](../api/weather.ts) asks once, and the
  CDN keeps the answer for three hours. If the service goes down, the CDN can keep sending the last
  answer for a day, and after that the map works without weather. Each deployment starts with an
  empty CDN, so if the service is down right after one, there is no weather until it comes back.
- The [daily check](../monitor/check.ts) of public services sends one small request to each, and a
  single second try to those that fail.

## 7. When INEGI publishes a new edition

The road network comes out about once a year. Updating means changing its address in
[`fetch.ts`](../pipeline/fetch.ts), deleting the old `rnc2026` files from `data/raw`, because
nothing is downloaded twice, and running `npm run data`. Two things can go wrong in silence, so:

- Corrections made by hand use INEGI's own numbers, which may change. `attach.ts` lists the names,
  descriptions, categories and boat trips that no longer match a place. The other lists in
  `edits.ts` have to be read again by hand.
- Nothing ships before `npm test` and `npm run data:check` pass. The first looks for well-known
  places, driving times and tolls in the files themselves, and the second compares them with the
  full network.

The second one matters. It used to drive from 24 towns, and showed only a trace of a bug that
dropped 42 slow lanes, some of them the only ones allowed to turn. A few trips near Mérida came out
20 minutes too long. Now it drives from 200 towns.
