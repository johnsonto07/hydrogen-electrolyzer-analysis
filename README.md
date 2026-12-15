# Hydrogen Electrolysis

Project site: https://hydrogen.johnsonto.com/

A benchtop water electrolysis cell with graphite electrodes and a baking soda electrolyte. 18 timed trials from 4.0 to 6.5 V, hydrogen measured by water displacement and compared against Faraday's law. Mean Faradaic efficiency peaked at 87.7 ± 0.6% at 5.5 V.

## Files

- `index.html`: the site. Two tabs: an interactive 3D version of the experiment (Three.js) and the Findings write-up. Charts and tables are drawn in the browser from `data/electrolysis_data.csv`, so editing that file updates the page.
- `css/site.css`: all styles.
- `js/app.js`: tabs, the live readout and the voltage scale.
- `js/model.js`: the cell model (Butler–Volmer kinetics, ohmic loss, electrolyte conductivity). Two parameters are fitted to the CSV on page load. See `MODEL_NOTES.md`.
- `js/data.js`: loads and parses the CSV.
- `js/physics.js`, `js/state.js`: connect the model and the measured efficiencies to the 3D scene.
- `js/scene/`: the 3D scene (apparatus, bubbles, power supply knobs, picking and popups).
- `js/findings/`: the Findings tab (statistics, charts, tables).
- `data/electrolysis_data.csv`: raw measurements, one row per trial. The processed CSV and the per-voltage summary are in the same folder.
- `analysis.py`: pandas/matplotlib analysis. Writes the processed CSVs in `data/` and the static figures in `assets/graphs/`.
- `test.html`: model checks with pass/fail, run in the browser.
- `assets/photos/`: lab photos (`web/` holds the compressed copies the page uses).
- `assets/fonts/`: Manrope, Rubik and IBM Plex Mono (SIL Open Font License, license files next to the fonts).
- `vendor/`: Three.js (MIT) and Plotly.js basic (MIT), served from this repo.

## Preview locally

The page loads the CSV with `fetch`, so open it through a local server rather than as a file:

```bash
python -m http.server
```
