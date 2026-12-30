# Escapada

**"I have 4 hours and 600 pesos. Where can I go?"** Pick a town in Mexico and the map lights up with
everywhere you can drive to: tolls and gas included, there and back.

**[Try it: escapada-seven.vercel.app](https://escapada-seven.vercel.app)** (in Spanish and English)

![Roads lighting up from Mexico City as the hours grow, then dimming as the budget shrinks](docs/media/escapada.webp)

Then it suggests where to go: ruins, beaches, _pueblos mágicos_ (small towns that the government
promotes for their charm), hot springs and museums, the famous ones first, wherever the weather is
good that day.

![The place page for Teotihuacán: four ways to get there, from the fastest to the cheapest, and the bill](docs/media/place.webp)

## How it works

- **It searches by time and money at once.** The toll road is fast and the free road is cheap, so
  there is no single best route. The engine keeps every route worth keeping, to every junction in
  the country, up to 8 hours away: 3.9 million routes from Mexico City in under a second, in your
  browser.
- **All of Mexico fits in 2.5 MB.** INEGI, Mexico's statistics and mapping agency, publishes every
  road in the country as a 2.9 GB file. A build step drives between all 4,913 towns to learn which
  roads matter, and packs those.
- **The price of a toll depends on how you got there.** Flat prices, tickets from where you got on, and
  refunds for leaving early, at 1,111 toll plazas. In the [check against INEGI's
  list](docs/accuracy.md), 94% of the 698 prices that the network covers come out to the cent. Of
  the other 41, 26 are exits on the wrong side of the road and 15 are still unexplained.
- **It found a shortcut that does not exist.** Near the booth of Tepotzotlán, INEGI draws a village
  street that opens straight onto the toll road, so the search went through the village to skip the
  toll. Now a build step looks around every booth and closes the ways in that exist only on paper.
- **The sliders do not search again.** The hours slider is one number in a shader. The budget slider
  goes over the routes already found, in a background thread, in under 0.2 seconds.

[docs/how-it-works.md](docs/how-it-works.md) has the details, and [Accuracy](docs/accuracy.md) says how far
to trust it.

## Built on public data

| Source                                                                                   | What it gives                                    |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------ |
| [Red Nacional de Caminos 2026](https://www.inegi.org.mx/temas/viascomunicacion/) (INEGI) | Every road, toll and forbidden turn, plus sights |
| [Marco Geoestadístico](https://www.inegi.org.mx/temas/mg/) (INEGI)                       | Borders and population                           |
| [Sistema de Información Cultural](https://sic.cultura.gob.mx) (Secretaría de Cultura)    | Museums and ruins                                |
| [Servicio Meteorológico Nacional](https://smn.conagua.gob.mx) (Conagua)                  | Four days of weather for every municipality      |
| [Wikidata](https://www.wikidata.org) and [Commons](https://commons.wikimedia.org)        | Fame, descriptions and photos                    |

A daily job checks 16 public data services and [publishes who
answers](https://escapada-seven.vercel.app/estado.html).

## Run it yourself

Needs Node 22.18 or later.

```bash
npm install
npm run dev
```

The data for the browser is in the repository. To build it again from the original sources:

```bash
npm run data
```

That downloads 1.2 GB, wants 8 GB of memory, and takes about an hour.

`npm run check` runs the types, the tests and the formatter. `npm run e2e` drives the built site in
a real browser, after `npm run build` and `npx playwright install chromium`. `npm run data:check`
measures accuracy, and needs the files that `npm run data` leaves behind.

Built with TypeScript, React, Vite and MapLibre GL. The routing engine is in
[src/engine](src/engine), and the road renderer in [src/map](src/map).

## Before you drive

Times ignore traffic, weather and stops, and tolls may have changed. The map does not know which
roads are dangerous, so ask before you go.

## Credits

Source: INEGI, _Red Nacional de Caminos 2026_ and _Marco Geoestadístico_. The road network was
simplified and combined with other sources for this project; INEGI did not take part in it and does
not endorse it. Museums and ruins: Secretaría de Cultura, Sistema de Información Cultural. Weather:
Servicio Meteorológico Nacional. Photos belong to their authors on Wikimedia Commons, credited on
the page of each place.

The pictures on this page show photos of
[Teotihuacán](https://commons.wikimedia.org/wiki/File:ZA77_Teotihuac%C3%A1n_edo_de_mex_Herberto_de_la_rosa.jpg) by Hdlrosa ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0)),
[Acapulco](https://commons.wikimedia.org/wiki/File:La_Quebrada_in_Acapulco%2C_Mexico.jpg) by Nam from D-Block, USA ([CC BY 2.0](https://creativecommons.org/licenses/by/2.0)),
[Iztaccíhuatl](https://commons.wikimedia.org/wiki/File:Mujerdormida_2018_1544.jpg) by Cvmontuy ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0)),
[Pico de Orizaba](https://commons.wikimedia.org/wiki/File:Pico_de_Orizaba_desde_Hidalgo%2C_Puebla.jpg) by México en Fotos ([CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0)) and
[Taxco](https://commons.wikimedia.org/wiki/File:Santa_Prisca_en_medio_de_Taxco.JPG) by María Quezada Aranda ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0)).

Code under the [MIT license](LICENSE).
