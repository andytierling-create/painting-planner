# Painting planner

A web app for planning paintings from your own photos. It runs in the browser and can be added to an iPhone Home Screen.

It supports iPadOS and iOS 15 and later, so check new CSS and JavaScript features against that.

There is no build step: the files here are the site, served by GitHub Pages from `main`. Photos, projects and paints are stored only on the device that uses the app.

- `app.js`: screens, controls, zoom and drawing
- `image.js`: grid averages, colour and value simplifying, value squint
- `mix.js`: paint list and mixing recipes (Kubelka-Munk)
- `paints.js`: your paints, adding them from a photo, editing
- `swatch.js`: finds painted squares, corrects their colour against the paper, reads the names
- `ocr/`: [Tesseract.js](https://github.com/naptha/tesseract.js) handwriting reader (Apache 2.0), loaded only when needed
- `ui.js`: small shared helpers
- `crop.js`: choosing which part of the photo to use
- `restyle.js`: the "Turn a photo into my style" screen, and saving the picture
- `style.js`: the painting effect itself, run in a worker. Its colour numbers were measured from the owner's paintings, which are not in this repository.
- `store.js`: saving on the device
- `sw.js`: opening without a connection. Add new files to its list, and raise the cache number with every release: that is how an app left open notices the new version.

Uses [spectral.js](https://github.com/rvanwijnen/spectral.js) (MIT) and the Familjen Grotesk font (OFL, see `font-license.txt`).
