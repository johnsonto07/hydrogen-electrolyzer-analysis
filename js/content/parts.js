// Text for hover tooltips and click popups. Plain, friendly language;
// deeper theory lives in the "Learn more" side panel (learn: topic id).

export const PARTS = {
  supply: {
    name: 'DC power supply',
    line: 'Pushes current through the water at the voltage you set.',
    kicker: 'Power',
    body: `
      <p>This box turns wall power into a steady DC voltage. The red display shows three things: the voltage it delivers (V), the current flowing through the cell (A), and the power (W = V × A).</p>
      <h3>Role in the reaction</h3>
      <p>Electrons leave the black (−) post, split water at one rod, and come back through the red (+) post from the other rod. More voltage pushes more current, and every 2 electrons make one H<sub>2</sub> molecule.</p>
      <p class="spec"><b>My spec:</b> benchtop supply, 0–30 V and 0–10 A, run in constant-voltage mode (the C.V light). The upper pair of knobs sets the voltage, the lower pair the current limit. I tested 4.0 to 6.5 V in 0.5 V steps.</p>`,
    learn: 'faraday',
  },
  beaker: {
    name: '1000 mL beaker',
    line: 'Holds the baking soda solution, the electrolyte.',
    kicker: 'Cell',
    body: `
      <p>A plain glass beaker holds everything. Both rods sit in the same liquid, so this is an "undivided" cell: there's no wall between the two sides.</p>
      <h3>Role in the reaction</h3>
      <p>The liquid is water with baking soda (NaHCO<sub>3</sub>) dissolved in it. Pure water barely conducts electricity, so almost no current flows. The dissolved ions carry charge between the rods and let the reaction run.</p>
      <p class="spec"><b>My spec:</b> 1000 mL glass beaker, 500 mL of NaHCO<sub>3</sub> solution. I didn't record the exact concentration, so the model fits an effective value from my current readings.</p>`,
    learn: 'electrolyte',
  },
  cathode: {
    name: 'Graphite rod · cathode (−)',
    line: 'Hydrogen bubbles form here.',
    kicker: 'Electrode',
    body: `
      <p>A rod of graphite (the same stuff as pencil lead) connected to the negative post. It conducts electricity and doesn't dissolve in the solution.</p>
      <h3>Role in the reaction</h3>
      <p>Electrons arrive here and split water: 2H<sub>2</sub>O + 2e<sup>−</sup> → H<sub>2</sub> + 2OH<sup>−</sup>. That's the hydrogen I measured.</p>
      <p class="spec"><b>My spec:</b> 6 mm graphite rod, about 50 mm under the liquid, about 38 mm (1.5 in) from the other rod, center to center.</p>
      <p class="note">I set the spacing by hand each run, and it moved a little. That caused a 5–16% spread in current between repeat trials at the same voltage.</p>`,
    learn: 'reactions',
  },
  anode: {
    name: 'Graphite rod · anode (+)',
    line: 'Oxygen bubbles form here, half as many as hydrogen.',
    kicker: 'Electrode',
    body: `
      <p>The second graphite rod, connected to the positive post.</p>
      <h3>Role in the reaction</h3>
      <p>Electrons are pulled out of water here: 2H<sub>2</sub>O → O<sub>2</sub> + 4H<sup>+</sup> + 4e<sup>−</sup>. Each O<sub>2</sub> takes 4 electrons and each H<sub>2</sub> takes 2, so you get half as much oxygen as hydrogen.</p>
      <p class="spec"><b>My spec:</b> 6 mm graphite rod, same as the cathode.</p>
      <p class="note">Hand-set spacing between the two rods changed from run to run, which spread the current by 5–16% between repeats.</p>
      <h3>Try it</h3>
      <p>Drag this rod sideways. Closer rods leave less liquid for the current to cross, so less voltage is lost there and more current flows.</p>`,
    learn: 'reactions',
  },
  tubeH2: {
    name: 'Collection tube · H₂',
    line: 'Catches the hydrogen so you can read its volume.',
    kicker: 'Measurement',
    body: `
      <p>A clear tube with markings, filled with solution and turned upside down over the cathode. Its mouth sits near the bottom of the beaker.</p>
      <h3>How the reading works</h3>
      <p>Hydrogen bubbles rise into the tube and collect at the closed top. The gas pushes the liquid down, so the gap at the top is the gas volume. This is called water displacement. I read the volume after each 60 s run.</p>
      <p class="spec"><b>My spec:</b> graduated tube, read by eye. Most runs collected under 1 mL, so a small reading error is a big percentage.</p>`,
    learn: 'faraday',
  },
  tubeO2: {
    name: 'Collection tube · O₂',
    line: 'Catches the oxygen from the anode.',
    kicker: 'Measurement',
    body: `
      <p>The same kind of upside-down tube, this one over the anode. It fills with oxygen at about half the rate of the hydrogen tube.</p>
      <h3>How the reading works</h3>
      <p>Gas collects at the top and pushes the liquid down. The marks tell you how much gas is there. I measured the hydrogen side for my data.</p>`,
    learn: 'faraday',
  },
  clips: {
    name: 'Alligator clips',
    line: 'Connect the wires to the bottom of each rod.',
    kicker: 'Wiring',
    body: `
      <p>Spring clips with metal jaws that grip the rods. In my setup they sat under the liquid, clamped to the bottom end of each rod.</p>
      <h3>Why they matter</h3>
      <p>Because the metal jaws were submerged, current could also flow through the clips themselves, not only the graphite. That's a stray current path the simple model doesn't include.</p>
      <p class="note">This is one reason the model uses a fitted "effective" concentration: the fit soaks up extra current paths like this one, so the number isn't exactly what I mixed.</p>`,
    learn: 'faradaic',
  },
  leads: {
    name: 'Test leads',
    line: 'Red from the + post, black from the − post.',
    kicker: 'Wiring',
    body: `
      <p>Insulated wires that carry current from the power supply to the clips. Red goes from the + post to the anode, black from the − post to the cathode.</p>
      <p class="spec"><b>My spec:</b> standard banana-plug test leads running over the beaker rim and down into the solution.</p>`,
    learn: 'faraday',
  },
  waterBeaker: {
    name: 'Water beaker',
    line: 'Extra water for topping up the cell.',
    kicker: 'Supplies',
    body: `
      <p>A small beaker of plain water. Adding it raises the liquid level, which puts more of each rod underwater (more current), but also dilutes the baking soda (less conductive).</p>
      <h3>Try it</h3>
      <p>Click the beaker to pour 100 mL into the cell. The cell is 10.4 cm across inside, so 100 mL raises the level about 1.2 cm. Pours stop at the cell's 1000 mL mark.</p>`,
    learn: 'electrolyte',
  },
  bag: {
    name: 'Baking soda',
    line: 'Sodium bicarbonate, NaHCO₃: the electrolyte.',
    kicker: 'Supplies',
    body: `
      <p>Ordinary baking soda. Dissolved in water, it splits into Na<sup>+</sup> and HCO<sub>3</sub><sup>−</sup> ions, which carry charge between the rods.</p>
      <h3>Why it's needed</h3>
      <p>My first runs used plain water and made almost no gas. Water has very few ions, so most of the voltage was lost pushing current through it. Adding baking soda fixed that.</p>
      <p class="spec"><b>My spec:</b> the concentration wasn't recorded; the model fits about 0.15 mol/L as an effective value.</p>
      <h3>Try it</h3>
      <p>Click the bag to add 1 g. More ions means the solution conducts better and more current flows. Water holds about 96 g per liter at 20 °C; past that, extra powder sits on the bottom.</p>`,
    learn: 'electrolyte',
  },
  knob_vCoarse: {
    name: 'V-COARSE knob',
    line: 'Drag or scroll to change the voltage in big steps.',
    kicker: 'Control',
    body: `
      <p>Turns the voltage up or down in big steps. Drag it (up or right raises the voltage) or scroll over it with a mouse wheel, 0.5 V a notch. The display and the readout update as you go.</p>
      <h3>What to watch</h3>
      <p>Below about 3.1 V almost nothing happens: the voltage is used up getting the reaction started. Above that, bubbles appear and speed up as the current rises.</p>
      <p class="spec"><b>Range here:</b> 0 to 6.5 V, my highest tested voltage. My trials covered 4.0 to 6.5 V.</p>`,
    learn: 'onset',
  },
  knob_vFine: {
    name: 'V-FINE knob',
    line: 'Drag or scroll for small steps.',
    kicker: 'Control',
    body: `
      <p>The same voltage as the coarse knob, in small steps, for landing on an exact value. Drag it or scroll over it.</p>
      <p class="spec"><b>Step:</b> 0.01 V when dragged, 0.05 V a scroll notch.</p>`,
    learn: 'onset',
  },
  knob_aCoarse: {
    name: 'A-COARSE knob',
    line: 'Sets the current limit. Drag it down to make the supply hold a current.',
    kicker: 'Control',
    body: `
      <p>Sets the most current the supply will allow. As long as the limit is above what the cell draws (about 0.2 A at 6.5 V in my setup), the supply stays in constant-voltage mode (the green C.V light) and delivers the voltage you set.</p>
      <h3>Try it</h3>
      <p>Drag it down below what the cell draws. The supply lowers its voltage until the current equals the limit, and the amber C.C light comes on. The readout shows the voltage it delivers. More in the readout has a slider for the same limit.</p>
      <p class="spec">I left it turned up for all my runs, so they were all constant voltage. Its range here is the supply's 0–10 A.</p>`,
    learn: 'faraday',
  },
  knob_aFine: {
    name: 'A-FINE knob',
    line: 'Fine steps for the current limit.',
    kicker: 'Control',
    body: `
      <p>Fine adjustment for the current limit, for landing on a value like 0.100 A. With the limit above what the cell draws, the supply runs in constant-voltage mode and this knob changes nothing.</p>
      <p class="spec"><b>Step:</b> 0.5 mA when dragged, 10 mA a scroll notch.</p>`,
    learn: 'faraday',
  },
  power: {
    name: 'Power switch',
    line: 'Click to turn the supply off or on.',
    kicker: 'Control',
    body: `
      <p>Turns the supply's output off and on. With it off, no current flows and no gas forms.</p>`,
    learn: 'faraday',
  },
  /* ---------- the improved setup (predicted, not built) ---------- */
  beakerKOH: {
    name: '1000 mL beaker · 1 M KOH',
    line: '900 mL of potassium hydroxide solution. Predicted, not measured.',
    kicker: 'Improved setup',
    body: `
      <p>The same beaker, now with 900 mL of 1 M potassium hydroxide (KOH) instead of baking soda solution. The extra liquid keeps both funnels under the surface.</p>
      <h3>Why KOH</h3>
      <p>1 M KOH conducts about 20 times better than my baking soda solution, about 20 S/m at 20 °C. The cell resistance drops from about 17&nbsp;Ω to under 1&nbsp;Ω, so far less voltage turns into heat in the liquid. Industrial alkaline electrolyzers use KOH for the same reason.</p>
      <p class="note"><b>Safety:</b> KOH is caustic. It burns skin and can blind. Wear goggles and gloves, add the solid to water slowly because it gets hot, clean up spills with lots of water, and only do this with a teacher or lab supervisor.</p>
      <p class="spec"><b>Predicted, not measured.</b> Conductivity from Gilliam et al., Int. J. Hydrogen Energy 32 (2007) 359–364.</p>`,
    learn: 'electrolyte',
  },
  holder: {
    name: 'Electrode holder',
    line: 'Keeps both rods vertical and exactly 46 mm apart.',
    kicker: 'Improved setup',
    body: `
      <p>A bar that sits across the rim with a ring for each tube. It holds the rods straight up at a fixed spacing for every run.</p>
      <h3>Which error it fixes</h3>
      <p>In my runs I set the spacing by hand, and it moved. That spread the current by 5–16% between repeats at the same voltage. With a fixed holder, the spacing is the same every time.</p>
      <p class="spec"><b>Predicted, not measured.</b> 46 mm center to center, so the two funnels fit side by side.</p>`,
    learn: 'faradaic',
  },
  iCathode: {
    name: 'Graphite rod · cathode (−)',
    line: 'Hydrogen forms on the bare bottom 50 mm.',
    kicker: 'Improved setup',
    body: `
      <p>The same 6 mm graphite rod, now vertical. A plastic sleeve covers it above the bottom 50 mm, so the wetted area stays the same as in my runs no matter how deep the liquid is.</p>
      <p>Hydrogen still forms by 2H<sub>2</sub>O + 2e<sup>−</sup> → H<sub>2</sub> + 2OH<sup>−</sup>. In KOH there is plenty of OH<sup>−</sup> to carry the current.</p>
      <p class="spec"><b>Predicted, not measured.</b></p>`,
    learn: 'reactions',
  },
  iAnode: {
    name: 'Graphite rod · anode (+)',
    line: 'Oxygen forms on the bare bottom 50 mm.',
    kicker: 'Improved setup',
    body: `
      <p>The second rod, sleeved the same way. In basic solution the oxygen reaction is usually written 4OH<sup>−</sup> → O<sub>2</sub> + 2H<sub>2</sub>O + 4e<sup>−</sup>; the overall reaction is unchanged.</p>
      <p class="note">Graphite slowly wears away as an anode at high current. A nickel anode would last longer and lower the voltage needed, but the prediction keeps graphite so only the planned changes differ.</p>
      <p class="spec"><b>Predicted, not measured.</b></p>`,
    learn: 'reactions',
  },
  iTubeH2: {
    name: 'Funnel and 50 mL tube · H₂',
    line: 'A wide funnel catches every bubble and feeds a 50 mL tube.',
    kicker: 'Improved setup',
    body: `
      <p>A glass funnel sits upside down over the bare part of the rod and leads into a 50 mL graduated tube. A rubber stopper closes the top, with the rod passing through it.</p>
      <h3>Which errors it fixes</h3>
      <p>Above 5.5 V, bubbles escaped past my narrow tube. The funnel’s mouth is more than twice as wide as my old tube, so they all get caught. The bigger tube also holds a 3 min run, which makes the fixed 0.07 mL loss per run small and the volume easy to read.</p>
      <p class="spec"><b>Predicted, not measured.</b> If a run would pass 50 mL, it stops when the tube is full.</p>`,
    learn: 'faradaic',
  },
  iTubeO2: {
    name: 'Funnel and 50 mL tube · O₂',
    line: 'Collects the oxygen, half the hydrogen volume.',
    kicker: 'Improved setup',
    body: `
      <p>The same funnel and tube over the anode. It fills at half the rate of the hydrogen side.</p>
      <p class="spec"><b>Predicted, not measured.</b></p>`,
    learn: 'faradaic',
  },
  iClips: {
    name: 'Clips above the liquid',
    line: 'They grip the rod tops, so no metal touches the liquid.',
    kicker: 'Improved setup',
    body: `
      <p>The clips grip the top ends of the rods, above the stoppers. In my runs they gripped the bottoms under the liquid, where some current could pass through the metal jaws instead of the graphite.</p>
      <p class="spec"><b>Predicted, not measured.</b></p>`,
    learn: 'faradaic',
  },
  iLeads: {
    name: 'Test leads',
    line: 'Red from the + post, black from the − post.',
    kicker: 'Improved setup',
    body: `
      <p>The same leads, now running up to the clips on the rod tops. A current logger in the circuit records the current every second, so the charge comes from adding up the readings instead of one reading per run.</p>
      <p class="spec"><b>Predicted, not measured.</b></p>`,
    learn: 'faraday',
  },
};
