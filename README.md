# Hydrogen Electrolysis

Project site: https://hydrogen.johnsonto.com/

A benchtop water electrolysis cell with graphite electrodes and a baking soda electrolyte. 18 timed trials from 4.0 to 6.5 V, hydrogen measured by water displacement and compared against Faraday's law. Mean Faradaic efficiency peaked at 87.7 ± 0.6% at 5.5 V.

## Files

- `index.html`: the site. Two tabs: an interactive 3D version of the experiment (Three.js) and the Findings write-up. Charts and tables are drawn in the browser from `data/electrolysis_data.csv`, so editing that file updates the page.
- `css/site.css`: all styles.
- `js/app.js`: tabs, the live readout, the voltage scale, the Learn more panel and the "My setup" / "Improved setup" switch.
- `js/model.js`: the cell model (Butler–Volmer kinetics, ohmic loss, electrolyte conductivity). Two parameters are fitted to the CSV on page load. See `MODEL_NOTES.md`.
- `js/data.js`: loads and parses the CSV.
- `js/physics.js`, `js/state.js`: connect the model and the measured efficiencies to the 3D scene.
- `js/lab/`: the 3D lab. `bench.js` builds the bench (supply with its meter, dials and power switch, the 1000 mL cell, rods, tubes, clips, leads, bubbles, the water beaker, baking soda and spoon) with `glassware.js`, `clips.js`, `finish.js` and `focus.js`; `pour.js` and `timing.js` run the 5.35 s pour; `dials.js` holds the dial steps and limits. `index.js` connects the bench to the page: framing beside the cards, the orbit camera, hover and click on every part, dragging the dials and the red-clip rod, pouring, adding soda, the trial close-up and the arrival from the intro film. The "Improved setup" (1 M KOH, rods in a fixed holder 46 mm apart, upright tubes, 900 mL) is drawn by the same bench; its numbers are model predictions, not measurements.
- `js/supply.js`: the bench supply in front of the model. The V dials set the voltage and the A dials (or the slider) a current limit. Below the limit the cell gets the set voltage (C.V); above it the supply lowers its output until the current equals the limit (C.C). The green switch turns it off. The readout shows the delivered voltage and current; the measured efficiency is shown only for my own setup in C.V, and an assumed one otherwise.
- `js/trial.js`: the timed trial (60 s for my setup; 3 min with a current reading every second for the improved one). It runs at 1×, 5× or 10×, and Finish now works out the rest of the run at once.
- `reef/`, `js/intro.js`, `js/mountReef.js`: the intro. A sunlit reef with live fish waits for "Dive in"; then the reef's player runs one 23 s film (`reef/assets/dive.mp4`): a 7 s dive through the canyon, with the reef's own fish and shark carried into it and drawn over the film, then 2H₂O → 2H₂ + O₂ and out to the apparatus. The lab is built and compiled under the film while it plays. At 20.17 s of the film, `js/intro.js` hands over to the lab: its first frame puts the lab's own bubble where the film's bubble is on screen, the film fades out over 250 ms, and the camera pulls back to the bench over 3.27 s while the controls fade in. If the film is paused or moved past that moment, it runs to its end and the lab appears at its normal view. The reef runs in a same-origin iframe (`reef/embed.html`, mounted by `js/mountReef.js`); `js/intro.js` builds the lab under it once the dive is over and hands over. `reef/index.html` is a standalone copy that links to the experiment. The reef's editable source is in `tools/reef/` (`npm install` then `npm run build` there rebuilds `reef/reef.js` and its `reef/live-*.js` chunk; then bump `REEF_VERSION` in `js/intro.js` and the `?v=` in `reef/embed.html` and `reef/index.html`; `js/mountReef.js` is a copy of `src/mountReef.js`). It plays on the first visit and again whenever the page is reloaded; adding `?intro` to the address also plays it (`&reef=light` or `&reef=live` forces the reef's renderer). Skip intro ends it at any point, and reduced motion goes straight to the experiment.
- `tools/lab/`: checks for the lab. `npm install`, then `npm test` runs the supply, dial and pour checks against the model fitted to the CSV, and the clearance check of the pour and the leads at every rod spacing. `npm run export` writes `tools/lab/model/Hydrogen-Cell.glb`, an editing copy of the bench for Blender or similar; the site does not load it.
- `js/sound.js`: small synthesized sounds (Web Audio, no files), off until the sound button turns them on; the choice is remembered.
- `js/content/parts.js`: the text for each part's tooltip and popup.
- `js/findings/`: the Findings tab (statistics, charts, tables).
- `data/electrolysis_data.csv`: raw measurements, one row per trial. The processed CSV and the per-voltage summary are in the same folder.
- `analysis.py`: pandas/matplotlib analysis. Writes the processed CSVs in `data/` and the static figures in `assets/graphs/`.
- `test.html`: model checks with pass/fail, run in the browser.
- `assets/photos/`: lab photos (`web/` holds the compressed copies the page uses).
- `assets/fonts/`: Manrope, Rubik and IBM Plex Mono for the site, Newsreader and IBM Plex Sans for the Findings write-up (SIL Open Font License, license files next to the fonts).
- `vendor/`: Three.js (MIT) and Plotly.js basic (MIT), served from this repo.
- `REBUILD_PROMPT.md`, `assets/reference/`: the brief and mockups this version of the site was built from.

## Preview locally

The page loads the CSV with `fetch`, so open it through a local server rather than as a file:

```bash
python -m http.server
```
