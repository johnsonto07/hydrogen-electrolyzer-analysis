Rebuild my hydrogen electrolysis project site (hydrogen.johnsonto.com, GitHub Pages, static only) as a standalone site with its own identity (no navigation to my portfolio). Work on a new branch; nothing goes live until I approve. Use Three.js for 3D. Reuse the existing model code (Butler–Volmer kinetics, IR drop, Onsager conductivity) as the physics engine for the 3D scene, not a new one. Keep the existing raw/processed CSVs and Python script as downloads. Read the current site's content and code first so you know what's there.

## References (in the repo)
- /assets/photos/: my real lab setup. Use these for WHAT objects exist and how they're arranged, not for exact realism.
- /assets/reference/Intro_Final_Mockup.mp4: the approved intro, start to finish (greeting, curtain lift, formula, bolt, hit, flash, molecules building the scene). Match its look and timing closely. It's a 2D mock: the real scene and molecules are 3D.
- /assets/reference/video-ref-water-and-scene.jpg, video-ref-trial.jpg, video-ref-findings.jpg: earlier frames. Keep the liquid look and the UI layout (top nav, live readout card, bottom control bar, "Learn more" side tab), the trial timer / ghost "predicted" line / result card, and the Findings layout. Don't copy their small power supply, thin glass or bright pink wires.
- My portfolio repo (johnsonto07/johnsonto07.github.io) has the greeting animation I want to echo: see `.greeting`, `.rise`, `@keyframes rise`, `curtain` and `lift` in assets/css/style.css.

## Goal and audience
The main audience is other students. The interactive 3D experiment is the heart of the site. The vibe is CUTE and calm: a cozy, stylized diorama, not a 1:1 lab replica. Popups and tooltips use plain, friendly language; deeper theory lives in the side panel. A separate tab serves recruiters with a concise, professional summary.

## Fonts
- Display (greeting, formula, big headings): Manrope 800, tight tracking (about -0.035em), the same as my portfolio greeting.
- UI text: Rubik (400–700).
- Live numbers: IBM Plex Mono (500–600).
Self-host the woff2 files (like my portfolio does) so nothing flashes in late.

## Art direction (after the intro)
- Stylized, toy-like 3D: soft rounded edges and bevels on everything, slightly chunky proportions, simplified details, soft matte materials. Proportions don't need to be to scale; make them pleasing.
- Soft studio lighting with gentle shadows and a subtle ground reflection. No sparkle/glitter textures and no shimmer on idle objects.
- Glass: THICK walls with visible thickness at the rim (a rounded lip), soft refraction, a faint lavender tint, gentle highlights.
- Calm motion: everything eases in and out, nothing flickers or pulses while idle. Effects happen in response to interaction, then settle.
- Palette (scene and UI): deep, dark, muted purple.
  - Background: very dark plum/eggplant gradient (#0f0b16 to #1f1630)
  - Accents: muted dusty purple (#7a5c9e), lavender (#b9a3d6) for highlights and text accents
  - Avoid bright saturated blue (blue belongs to the intro only), hot pink and neon; no green in the UI (the power supply keeps its red digits and green button as small details)

## Structure
Two tabs in a minimal top nav:
1. "Experiment" (default): intro on first visit, then the 3D interactive setup
2. "Findings": recruiter-friendly summary and full write-up

## Intro (first visit only)
Plays once per visitor (remember it in localStorage, wrapped in try/catch). A "Skip intro" button is visible the whole time, and any click, key or scroll also skips it (like my portfolio greeting). If prefers-reduced-motion is set, skip it entirely. The intro is BLUE until the strike; the flash turns everything PURPLE.

Timeline (seconds from load):

| Time | What happens |
|---|---|
| 0.00 | Bright blue greeting screen (gradient #2b5bd0 → #1d45a8 → #163785). |
| 0.15 / 0.23 / 0.60 / 0.68 | "Splitting" / "water" / (line break) "with" / "electricity." each rise into place from behind a mask, exactly like my portfolio's `.rise`: from translateY(125%), 0.85 s, cubic-bezier(.2,.7,.2,1). White Manrope 800, ~112px on desktop, left-aligned with generous left padding. |
| 2.20–3.00 | Curtain lift: the greeting screen clips away upward (clip-path inset(0 0 0 0) → inset(0 0 100% 0)) while its text lifts by ~22vh, cubic-bezier(.7,0,.2,1). Underneath is a deeper blue screen (#15306a → #0d1d45 → #08122c). |
| 2.60–3.80 | The formula 2H₂O → 2H₂ + O₂ (Manrope 800, ~94px, #e6efff, centered) rises in term by term with the same masked rise, 0.07 s apart. Lay the terms out in fixed-width boxes so their centers are known (the molecules spawn there later). |
| 3.60–4.40 | The lightning bolt (spec below): 0.73 s snaking, 0.07 s strike. Total 0.8 s. |
| 4.40 | Hit: the whole channel flares at full brightness for 2–4 frames, the screen lights up, and the formula jolts ±3px. |
| 4.50 | Flash: radial white (center at the arrow) → lavender → purple at the edges, peak at 4.50, gone by ~4.80. Under the flash, swap the blue background for the purple scene background, and replace the formula with molecules. |
| 4.50–5.10 | Molecules sit where their terms were (2 H₂O at "2H₂O", 2 H₂ at "2H₂", 1 O₂ at "O₂"), popping in slightly oversized (1.12 → 1). About 7 more molecules appear scattered around them. A thin lavender shockwave ring expands from the arrow over ~0.55 s. |
| 5.10–6.05 | Molecules fly into the scene (ease-in-out): the water molecules converge on the main beaker, H₂ on the cathode tube, O₂ on the anode tube. Each shrinks and fades as it arrives. |
| 5.20 | Table and soft shadows fade in. |
| 5.75 | Main beaker pops in (0.4 s, small overshoot). 5.95–6.45: its liquid fills from the bottom. |
| 6.00 | Rods + collection tubes pop in. |
| 6.35 / 6.47 / 6.55 / 6.62 | Power supply, wires, small water beaker, baking soda bag, each with a quick soft pop. |
| 6.75–7.20 | UI fades/slides in: nav, live readout, bottom bar, "Learn more" tab. Then the slow camera orbit starts and the scene is interactive. |

Molecules: chunky ball-and-stick, soft matte shading (O spheres lavender-to-purple, H spheres near-white), 3D spheres in the Three.js scene so the fly-in has depth.

### Lightning bolt spec (must be drawn live, not a fixed shape)
Generate the bolt procedurally every frame on a canvas or in WebGL. A pre-drawn path animated with stroke-dashoffset looks like a string; don't do that.
- Route: enters from the bottom-left corner, runs right about a quarter of the way up from the bottom, climbs the right side to the top-right corner, then strikes straight down-left onto the arrow (→) of the formula. One continuous channel.
- Crackle: re-randomize the jagged geometry ~30 times per second (midpoint displacement on a coarse guide path, roughness ~0.2), so it twitches constantly.
- Stepped leader: the tip advances in jumps of ~55–120 px with tiny irregular pauses, not at a steady speed. The strike leg is crossed in ~3 quick jumps.
- Trail fade: only the tip is fully lit; brightness falls off with distance behind the tip (exponential, ~1/3 of the screen width), with slight per-segment flicker (0.82–1.0). Keep overall brightness steady (no big brightness pulsing).
- Thickness: thick core at the tip (~5px) tapering to ~1.5px along the trail. Core color #eef5ff; soft blue glow (#3b72e0) around it, about 5× the core width, blurred.
- Side branches: short forks (40–95 px, with sub-forks) pop off near the tip and die within 6–11 frames.
- Sparks: a few tiny particles per frame spray off the tip (slight gravity, 0.15–0.35 s life).
- Ambient light: a soft blue radial light follows the tip and faintly lights the background around it.
- Hit hard: on contact, draw the whole channel at full brightness and thickness for 2–4 frames with a big ambient spike, then the flash.

## 3D scene (stylized version of my real setup)
On a dark tabletop:
- Power supply (left): stylized Jesverty-style benchtop DC supply, about 1.25× the main beaker's height, sitting right beside it. Rounded dark body with a muted purple side panel. Red 7-segment display with three rows: V, A, W. "C.V"/"C.C" labels with a small green LED by C.V. Four chunky knobs: V-FINE and A-FINE on the left, V-COARSE and A-COARSE on the right. Small USB port, green round power button, and black (−), green (GND), red (+) binding posts.
- Main beaker (center): 1000 mL thick-glass graduated beaker (100 mL marks, labeled 200/400/600/800/1000 mL), filled to 500 mL with NaHCO₃ solution.
- Electrodes: two dark graphite rods leaning diagonally inside the beaker, bottom ends near the floor.
- Connections: red lead from + and black lead from −, curving softly over the beaker rim and down into the liquid to red and black alligator clips gripping the bottom of each rod. Wires are matte.
- Gas collection: a clear graduated tube (readable measurement lines) inverted over each rod, leaning diagonally with the rod inside, mouth near the beaker floor. Tubes start full of liquid; gas collects at the closed top and pushes the liquid down.
- To the right: a small thick-glass beaker of water, and a cute baking soda BAG (crimped top, label "BAKING SODA / NaHCO₃") about 1.25× the small beaker's height, with a scoop in front.

Camera: very slow auto-orbit when idle (one full rotation ≈ 90 s). OrbitControls for rotate/zoom/pan, pausing auto-orbit during interaction and resuming after ~8 s idle. Touch must work on phones.

Hover: soft lavender outline + tooltip (name, one-line purpose). Tap on mobile.
Click: popup card with what the part is, its role in the reaction, and my spec. Include:
- Alligator clips: submerged metal clips create a stray current path, which is one reason the model uses a fitted effective concentration.
- Rods: graphite electrodes; hand-set spacing caused 5–16% current spread between replicates.
- Tubes: how gas volume is read by water displacement.

## Interactions (on the objects themselves)
1. Voltage: drag/scroll the V-COARSE and V-FINE knobs (coarse ≈0.5 V per step, fine ≈0.05 V), range 0–6.5 V (my tested max; the knob stops there). Display updates live: V, model current in A, W = V × A.
   - Small on-screen scale marking my tested range 4.0–6.5 V.
   - Below ~3.1 V (my apparent onset): essentially no bubbles.
   - Above it, bubbles are the STAR of the scene: round, soft white/pale lavender, slightly larger than realistic, wobbling as they rise into the tubes. Cathode (−, black clip) makes H₂ at 2× the anode (+, red clip) O₂ rate, scaled to current.
   - Wires: only a faint, slow lavender pulse traveling along them when current flows, never brighter than the bubbles.
2. Water: drag/click the small beaker to tilt it and pour a visible stream.
   - Level rises and holds when pouring stops.
   - Compute the new level from the beaker's cross-section. Higher level means more immersed rod length/area (more current); added water dilutes NaHCO₃ (lower conductivity). Feed both into the model.
   - Past 1000 mL, water spills over the rim and pools on the table. "Reset" restores 500 mL and the starting concentration.
3. Baking soda: starting concentration = the fitted effective NaHCO₃ concentration in the existing model code, converted to grams in the current volume (M = 84.01 g/mol). Hover the bag to show grams and mol/L; click to add 1 g. A small scoop of powder drops in and dissolves. Concentration feeds the model's conductivity. Cap at saturation (~96 g/L at 20 °C) with a "won't dissolve" message.
4. Electrode spacing: drag one rod (with its tube and clip) sideways (an existing model input).
5. "Run 60 s trial" button: timer bar at top; both tubes visibly fill by displacement (O₂ at half the H₂ volume).
   - H₂ tube shows a faint dashed "predicted" line (100% Faraday) and the actual gas level at my measured efficiency for that voltage (interpolate my mean efficiency vs voltage data; outside 4.0–6.5 V use the ~90% marginal efficiency from the fit).
   - Above 5.5 V, some bubbles escape past the tube mouth (my main high-current loss).
   - Result card at the end: predicted (100%), expected at measured efficiency, and my actual measured mean if I tested that voltage.

Live readout card (top right): voltage, current, H₂ rate (mL/min), H₂ in 60 s at 100% and at measured efficiency, voltage efficiency, energy per kg H₂ at 100% and 90% FE.

## "Improved setup" toggle
A toggle ("My setup" / "Improved setup") that smoothly transitions the scene to the version my error analysis proposes:
- 1 M KOH electrolyte instead of NaHCO₃ (use a literature conductivity value for 1 M KOH; cite the source in a code comment)
- Rods held vertical in a cute fixed electrode holder at constant spacing (no submerged clips; connections above the liquid)
- A wider collection funnel over each electrode feeding graduated tubes
- 3–5 min runs and a small "1 s current logging" sparkline in the readout
The readout shows predicted results next to my actual setup at the same voltage. Label everything in improved mode "predicted, not measured." KOH safety note (caustic) in its popup.

## Sound
Web Audio API with a speaker toggle. Audio unlocks on the first user interaction (so the intro may play silent the first time) and the on/off choice is remembered.
- Intro: soft whoosh as the greeting words rise and the curtain lifts; dry electrical crackle while the bolt travels; a sharp zap on the hit; a soft boom under the flash; gentle pops as molecules land and parts appear
- Scene: very quiet hum while the supply is on; soft bubbling scaled to current
- Small soft UI clicks for knobs, pours and baking soda
Everything subtle, never harsh. Small compressed files or synthesized sounds; mute when the tab is hidden.

## Side panel ("Learn more", collapsible)
Half reactions; why NaHCO₃ is needed (plain water gave negligible gas); Faraday's law V = I·t/(2F)·Vm with F = 96,485 C/mol and Vm = 24.0 L/mol; why the real onset (~3.1 V) is far above 1.23 V (overpotentials + ~17 Ω cell resistance); what Faradaic efficiency means and why mine is below 100%; hydrogen safety. Scroll to the topic tied to whichever part was last clicked. Short, clear paragraphs for students.

## Findings tab (recruiter-friendly)
Top of page, readable in under 30 seconds:
- One-paragraph summary: what I built, what I measured, the main result
- Stat cards: peak efficiency 87.7 ± 0.6% at 5.5 V (use this value everywhere, including the meta description), 6.74 mL H₂ per amp (Faraday predicts 7.46), R² = 0.991 over 18 trials, apparent onset 3.1 V
- Skills used (experimental design, electrochemistry, data analysis in Python/pandas, error analysis, modeling, web development)
- What I'd do next (the improved setup)
- My name and a LinkedIn link (linkedin.com/in/johnsonto7)
Then the full write-up: Methods (with my real photos from /assets/photos/), Theory, Results, Model, Error analysis, Data.
- Interactive charts (Plotly.js, styled in the muted purple palette): H₂ volume vs current with fit and dashed Faraday line, with hover tooltips per trial; mean efficiency vs voltage with error bars; current vs voltage (0.057 A/V, onset ~3.1 V)
- Error analysis: the five systematic errors and proposed fixes
- Data tables loaded from the CSVs, with downloads

## Technical
- Responsive and smooth on mid-range phones (cap pixel ratio, limit bubble and spark counts on mobile; the bolt canvas can run at a lower resolution on phones).
- Light assets (primitives or Draco-compressed .glb, a few MB max, no Git LFS). Compress photos for web.

## Build order (show me each stage before moving on)
Launch target: before spring semester starts in mid-January. Stages 1–4 are the minimum launch.
1. Static stylized 3D scene + art direction + orbit + hover/click popups
2. Voltage knobs + display + bubbles + subtle wire pulse, wired to the model
3. Findings tab
4. 60 s trial + tube filling with predicted line
5. Water pour, level, overflow + baking soda + spacing
6. Side panel + sound
7. Improved setup toggle
8. Intro: greeting + curtain + formula, then the live bolt, then the flash and the molecules assembling the scene. Compare it side by side with the reference videos before showing me.
