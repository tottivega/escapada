# How it works

Escapada answers one question: with this much time and this much money, where can I get? This page
explains how, from INEGI's 2.9 GB file to a map that relights while you drag a slider.

## 1. Two costs, not one

A shortest path algorithm finds the fastest route, or the cheapest, but not both. In Mexico they are
rarely the same: the toll road to Acapulco takes 4 hours and the free one almost 7. Which one is
right depends on your budget, so for every junction in the country the search keeps _all the routes
worth keeping_: each one cheaper than every route that arrives earlier.

This is a bi-objective search, and it used to be slow because each new route has to be compared with
all the ones already kept. [`search.ts`](../src/engine/search.ts) uses the idea behind
[BOA\*](https://doi.org/10.1609/icaps.v30i1.6655) (Hernández Ulloa et al., 2020): if routes are processed
in order of time, a new one is useful only if it is cheaper than the _cheapest_ kept so far. One
number per junction replaces the whole comparison.

Two more things make it fast enough for a browser:

- The queue is an array with one slot per tenth of a second instead of a heap (Dial's algorithm).
- A slower route must save at least 3 pesos to be kept. Nobody takes a detour for less.

Once the search is done, moving the budget slider only takes one pass over the routes it kept,
because they are already sorted by time. Moving the hours slider takes no search at all: arrival
times are in the graphics card, and the limit is a number in the
[shader](../src/map/roads-layer.ts).

Meeting halfway is the same search, once per person. Every place then takes the time of whoever arrives
last and the cost of whoever pays more, so the map lights up only where both can go.

## 2. Tolls depend on the past

Some toll roads charge a flat price. Others hand you a ticket at the entrance and charge at the exit
according to where you got in. A few give you money back if you leave early. So the price of a road
is not a property of the road, which is what most routing algorithms assume.

Here the ticket is part of the state: arriving somewhere holding a ticket from Tepotzotlán is not the
same as arriving with one from Palmillas, and they are only compared with their own kind. The ticket
is forgotten when the driver leaves the toll road, and handed in for a refund. A driver without a
valid ticket pays for the longest distance, as in real life. Without those last two rules, the search
finds that it can drive in circles collecting refunds, or skip a toll by leaving for one block.

It also found shortcuts that exist only on paper. North of Mexico City, INEGI draws a village street
that opens straight onto the lanes of the toll road, a few hundred meters after the booth of
Tepotzotlán, probably a crossing drawn as a junction. Going through the village saved the toll and
cost three minutes, so the map recommended it. [`backdoors.ts`](../pipeline/backdoors.ts) looks around every booth for minor
streets like that one, and forbids the turn.

"The toll road" is harder to tell than it sounds, because INEGI forgot to mark a few stretches in the
middle of some. So [`tickets.ts`](../pipeline/tickets.ts) drives from every entrance to every exit
that lists a price for it, and marks the short gaps it crosses on the way.
[The tests](../tests/search.test.ts) compare the search with brute force on 200 random networks that
mix all of these.

## 3. From 5.4 million roads to 205,000 links

INEGI's _Red Nacional de Caminos_ has 5,367,810 open roads, down to the last village street. A browser
does not need them all, but choosing is harder than it looks.

**What did not work:** keeping highways and avenues and dropping small streets. Real routes use a
short street here and there to get from one big road to another. Without them, half of the trips out
of Oaxaca got at least 26 minutes longer.

**What worked:** asking the data. [`usage.ts`](../pipeline/usage.ts) drives from all 4,913 towns to
every town and sight within 10 hours, in four styles: as fast as possible, without tolls, and with
two different opinions about what an hour is worth. Roads nobody used are left out.

Then [`simplify.ts`](../pipeline/simplify.ts) joins every stretch between two junctions into one
link, straightens bends that would not be visible, sorts junctions along a Hilbert curve so that
neighbors get similar numbers, and writes everything as differences between consecutive values. The
result is 2.5 MB.

Forbidden turns survive this if they involve two roads. The 9% that span three or more are left out.
They are applied by giving the junction a [twin without the forbidden exit](../src/engine/turns.ts),
so the search does not even know that they exist.

[How much accuracy this costs](accuracy.md) has the numbers.

## 4. Drawing half a million pieces

The map draws the roads itself, with one [WebGL layer](../src/map/roads-layer.ts) on top of MapLibre.
Every straight piece of road is one instance of a rectangle: 551,177 of them.

- From far away it draws a second copy without the bends that are smaller than a pixel, which leaves
  212,131 pieces.
- Up close it skips what is off screen. The Hilbert order pays off again here: consecutive pieces are
  neighbors, so a box around each block of 1,024 is enough to tell.

## 5. Which places are worth it

INEGI lists sights and the culture ministry lists museums and ruins. Between them there are thousands
of places, and nothing says that Monte Albán is more of a trip than a village plaza. Wikidata does:
the number of languages with an article about a place is a good measure of fame.
[`stories.ts`](../pipeline/stories.ts) matches the lists by name and position, and adds famous places
that both official lists miss. What no rule gets right, like a balneario that is a beach or a volcano
with the story of its neighbor, is corrected by hand in [`edits.ts`](../pipeline/edits.ts).

A place also has to hang from a road, and that is where the first version went wrong. It took the
closest road for granted, so islands 30 km out at sea looked like a short drive, and towns whose
center is a pedestrian street, like Taxco and San Miguel de Allende, were not there at all. Now
[`attach.ts`](../pipeline/attach.ts) looks for the closest road open to cars and remembers how far
short it stops. If there is water in between, the app says that the rest is by boat, and that the boat
is not in the bill. [`data.test.ts`](../tests/data.test.ts) checks the files that ship, not only the
code that makes them.

The list mixes fame, how much of a trip it is, and the weather that day, and the kinds of place take
turns so that you do not get ten churches in a row.

## 6. Being a good guest

Everything comes from free public services, some of them fragile.

- The [downloader](../pipeline/fetch.ts) asks for one thing at a time, pauses in between, never
  downloads the same thing twice, and stops at the first refusal.
- Visitors never touch the weather service. A [small function](../api/weather.ts) asks once, and the
  CDN keeps the answer for three hours. If the service goes down, the CDN keeps sending the last
  answer for a day, and after that the map works without weather.
- The [daily check](../monitor/check.ts) of public services sends one small request to each.
