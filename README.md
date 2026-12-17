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
- `js/scene/`: the 3D scene (apparatus, bubbles, power supply knobs, picking and popups, pouring water, adding baking soda, dragging the rod). While you drag the view the panels fade out; when you let go the camera swings back to the front.
- `js/scene/improved.js`: the "Improved setup": 1 M KOH, rods in a fixed holder, a wide funnel into each 50 mL tube. Its numbers are model predictions, not measurements.
- `js/trial.js`: the timed trial (60 s for my setup; 3 min with a current reading every second for the improved one). It runs at 1×, 5× or 10×, and Finish now works out the rest of the run at once.
- `js/intro.js`, `js/intro/`: the intro, drawn live on the scene's own renderer. A reef waits for "Dive in"; the camera then dives to a water molecule, shows 2H₂O → 2H₂ + O₂, follows one H₂ pair out through a gas bubble in the hydrogen tube and lands on the experiment's normal view. `director.js` holds the timeline (all timings in `TL`); `reef.js` and `fish.js` the reef, `molecules.js` the atoms and the bubble, `hud.js` the labels and the equation, `post.js` the screen effects. It plays on the first visit and again whenever the page is reloaded; adding `?intro` to the address also plays it (`&q=low` or `&q=high` forces the detail level). Skip intro or Esc ends it at any point, and reduced motion goes straight to the experiment.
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
