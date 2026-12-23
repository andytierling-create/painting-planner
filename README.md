# Painting planner

A web app for planning paintings from your own photos. It runs in the browser and can be added to an iPhone Home Screen.

There is no build step: the files here are the site, served by GitHub Pages from `main`. Photos, projects and paints are stored only on the device that uses the app.

- `app.js`: screens, controls, zoom and drawing
- `image.js`: grid averages, colour and value simplifying
- `mix.js`: paint list and mixing recipes (Kubelka-Munk)
- `store.js`: saving on the device
- `sw.js`: opening without a connection. Add new files to its list and raise the cache number.

Uses [spectral.js](https://github.com/rvanwijnen/spectral.js) (MIT) and the Familjen Grotesk font (OFL, see `font-license.txt`).
