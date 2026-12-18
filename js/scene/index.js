// Assembles the diorama and runs the render loop and part picking.
import * as THREE from 'three';
import { createStage } from './stage.js';
import { COLORS } from './materials.js';
import {
  GEO, buildTable, buildSupply, buildMainBeaker, buildElectrode,
  buildLead, buildSmallBeaker, buildBag,
} from './apparatus.js';
import { createPicker } from './picking.js';
import { createSupplyControls } from './supplyControls.js';
import { createBubbles } from './bubbles.js';
import { createLeadPulses } from './leadPulse.js';
import { createPour } from './pour.js';
import { createSoda } from './soda.js';
import { createSpacing } from './spacing.js';
import { cableGeometry } from './shapes.js';
import { createImprovedSetup } from './improved.js';
import * as State from '../state.js';
import { opFromState } from '../physics.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);

// opts.held: the first-visit intro (js/intro.js) is still on screen, so the loop
// draws nothing until hold(false).
export function createExperimentScene(canvas, ui, { held = false } = {}) {
  const st = createStage(canvas);
  const { scene, camera, controls, composer, renderer } = st;

  const table = buildTable({ reflect: !st.isMobile });
  scene.add(table);
  const reflector = st.addReflector(table.userData.radius);

  // --- placement (cm) ---
  const supply = buildSupply();
  supply.position.set(-14.6, 0, -1.2);
  supply.rotation.y = 0.2;
  scene.add(supply);

  const beaker = buildMainBeaker();
  scene.add(beaker);

  const cathode = buildElectrode({ side: -1, clipColor: 0x232029, clipYaw: Math.PI + 0.2 });
  const anode = buildElectrode({ side: 1, clipColor: 0xb0544f, clipYaw: Math.PI / 2 + 0.35 });
  scene.add(cathode, anode);

  const small = buildSmallBeaker();
  small.position.set(11.6, 0, 2.2);
  scene.add(small);

  const bag = buildBag(small.userData.parts.B.h * 1.25);
  bag.position.set(19.6, 0, -0.8);
  bag.rotation.y = -0.32;
  scene.add(bag);

  // --- leads: from the binding posts, across the table, over the rim, down to the clips ---
  scene.updateMatrixWorld(true);
  const posts = supply.userData.parts.posts;
  const postTip = (p) => p.localToWorld(v(0, 1.3, 0));
  const tailOf = (e) => e.userData.parts.tail.getWorldPosition(new THREE.Vector3());
  const R = GEO.beaker.rOut, rim = GEO.beaker.h;

  const n = postTip(posts.neg), cT = tailOf(cathode);
  const black = buildLead([
    n, n.clone().add(v(0.2, -0.4, 1.6)), v(n.x + 0.6, 0.24, n.z + 4.0),
    v(-9.5, 0.24, 6.6), v(-7.0, 0.24, 4.6), v(-6.4, 4.5, 3.2), v(-5.9, 12.5, 2.4),
    v(-(R - 0.3), rim + 0.75, 1.9), v(-4.6, rim - 0.4, 1.6), v(-4.5, 9.0, 1.4),
    v(-4.35, 3.2, 1.0), cT,
  ], COLORS.wireBlack);
  const p = postTip(posts.pos);
  // the red lead's last stretch follows the anode when it is dragged sideways (dx, cm)
  const redPoints = (aT, dx) => [
    p, p.clone().add(v(0.3, -0.4, 1.6)), v(p.x + 0.9, 0.24, p.z + 3.6),
    v(-7.4, 0.24, 3.0), v(-7.2, 0.24, -1.4), v(-6.3, 5.0, -3.1), v(-5.2, 12.8, -3.4),
    v(-3.9, rim + 0.75, -3.4), v(-3.3, rim - 0.6, -3.1), v(-1.8 + dx * 0.35, 9.5, -3.3),
    v(0.6 + dx * 0.75, 4.2, -3.1), v(1.5 + dx, 1.9, -2.6), aT,
  ];
  const red = buildLead(redPoints(tailOf(anode), 0), COLORS.wireRed);
  scene.add(black, red);

  // the home view fits all of these into the free part of the screen (stage.js)
  st.setFitObjects([supply, beaker, cathode, anode, small, bag, black, red]);

  // the improved setup, hidden until the toggle asks for it
  const improved = createImprovedSetup({ scene, beaker, supply, mine: { cathode, anode, black, red } });
  const shownLevel = () => improved.levelFor(State.get().levelMl);

  const tickers = new Set();
  const tickersAdd = (f) => tickers.add(f);

  // --- picking: hover outline + tooltip, click popup ---
  const picker = createPicker({ canvas, camera, scene, outline: st.outline, ui, controls });

  // --- voltage knobs, display, bubbles, wire glow: all driven by the model current ---
  const knobs = createSupplyControls({ canvas, controls, picker, supply, ui, onStep: ui.onKnobStep });
  const bubbles = createBubbles({ electrodes: [cathode, anode], isMobile: st.isMobile, getLevelMl: shownLevel });
  const bubblesI = createBubbles({ electrodes: [improved.cathode, improved.anode], isMobile: st.isMobile, getLevelMl: shownLevel });
  const pulses = createLeadPulses(black, red);
  const pulsesI = createLeadPulses(improved.leads.black, improved.leads.red);
  let op = opFromState(State.get());
  let Ivis = op.I;                          // eased current for the visuals (about 0.6 s)
  knobs.showReading(op.V, op.I);
  State.subscribe((s) => {
    op = opFromState(s);
    knobs.showReading(op.V, op.I);
  });
  tickersAdd((dt) => {
    Ivis += (op.I - Ivis) * (1 - Math.exp(-dt / 0.6));
    knobs.update(dt);
    // only the setup on the table makes gas; the other one's bubbles finish rising
    const imp = improved.mode === 'improved' && improved.k > 0.75;
    const mineOn = improved.mode === 'mine' && improved.k < 0.05;
    bubbles.update(dt, mineOn ? Ivis : 0, op.V);
    bubblesI.update(dt, imp ? Ivis : 0, op.V);
    pulses.update(dt, mineOn ? Ivis : 0);
    pulsesI.update(dt, imp ? Ivis : 0);
    if (improved.tick(dt)) {
      beaker.userData.parts.setLevel(shownLevel());
      renderer.shadowMap.needsUpdate = true;
    }
  });

  // --- the cell's setup: liquid level, baking soda, rod spacing ---
  const anodeX0 = anode.position.x;
  const rimLimit = GEO.beakerRIn - GEO.tube.rOut - 0.25;   // the tube top must stay inside the glass
  let lastSpacing = null, leadDirty = false;
  function applySetup(s) {
    improved.setMode(s.mode);
    beaker.userData.parts.setLevel(shownLevel());
    if (s.spacingMm !== lastSpacing) {
      lastSpacing = s.spacingMm;
      const x = cathode.position.x + s.spacingMm / 10;
      // lean less as it moves out, so the tube top stays inside the beaker
      const tilt = Math.min(GEO.rod.tilt, Math.atan((rimLimit - x) / GEO.tube.topU));
      anode.userData.parts.place(x, tilt);
      leadDirty = true;
    }
  }
  applySetup(State.get());
  State.subscribe(applySetup);
  tickersAdd(() => {
    if (!leadDirty) return;
    leadDirty = false;
    anode.updateMatrixWorld(true);
    const { geometry, curve } = cableGeometry(redPoints(tailOf(anode), anode.position.x - anodeX0), 0.23, 260);
    red.geometry.dispose();
    red.geometry = geometry;
    red.userData.curve = curve;
    renderer.shadowMap.needsUpdate = true;
  });

  let busyCount = 0;
  const onBusy = (on) => { busyCount = Math.max(0, busyCount + (on ? 1 : -1)); };
  const pour = createPour({ canvas, controls, picker, small, scene, ui, st, onBusy });
  const sodaFx = createSoda({ canvas, picker, bag, scene, ui, st, onBusy });
  createSpacing({ canvas, controls, camera, picker, ui });
  tickersAdd((dt) => { pour.tick(dt); sodaFx.tick(dt); });

  // --- loop ---
  const timer = new THREE.Timer();
  let running = true;
  function frame() {
    if (!running) return;
    timer.update();
    if (held) return;
    // __timeScale only exists for automated checks (headless browsers draw slowly)
    const dt = Math.min(timer.getDelta(), 0.1) * (window.__timeScale || 1);
    st.update(dt);
    picker.update(dt);
    for (const t of tickers) t(dt);
    composer.render(dt);
  }
  renderer.setAnimationLoop(frame);

  function onResize() { st.resize(); }
  addEventListener('resize', onResize);
  st.setFrame(ui.sceneFrame);
  st.placeHome();
  // Opened on the Findings tab, the canvas and the cards have no size yet, so
  // the framing waits until the Experiment tab is first shown (see resume).
  let framed = canvas.clientWidth > 0;

  // shadows only need recomputing when something moves
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  // --- camera moves (reset view, trial close-up) ---
  let fly = null;
  function flyTo(tgt, pos, seconds = 1.1) {
    if (fly) { tickers.delete(fly); fly.end?.(); }
    st.stopSpring();
    const from = { pos: camera.position.clone(), tgt: controls.target.clone() };
    let t = 0;
    st.holdOrbit('fly', true);
    if (st.reduceMotion.matches) seconds = 0.001;
    fly = (dt) => {
      t = Math.min(1, t + dt / seconds);
      const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      camera.position.lerpVectors(from.pos, pos, k);
      controls.target.lerpVectors(from.tgt, tgt, k);
      if (t >= 1) { tickers.delete(fly); fly = null; st.holdOrbit('fly', false); }
    };
    tickers.add(fly);
  }
  // a drag on the scene takes the camera over from a fly in progress
  st.onDrag((on) => {
    if (!on || !fly) return;
    tickers.delete(fly);
    fly.end?.();
    fly = null;
    st.holdOrbit('fly', false);
  });

  // --- arriving from the intro film ---
  // The film (reef/assets/dive.mp4, whose last 16 s are the chemistry) ends on a
  // front view of the beaker and both tubes from just above the rim. The lab's
  // first frame is drawn from about the same spot, with the projection centred
  // on the whole canvas as the film is; then the camera settles at the home view
  // while the projection shifts onto the part of the canvas the cards leave free.
  // FILM_VIEW is tuned against the film's last frame at 16:9: the beaker's rim
  // and width line up (the film's water is higher and its tubes are longer, so
  // the rest differs; the crossfade covers that).
  const FILM_VIEW = { target: v(0.4, 10.35, 0), polar: 1.39, azimuth: 0, dist: 27 };
  function filmView(f = FILM_VIEW) {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    // The film is letterboxed (object-fit: contain) when the screen isn't 16:9,
    // so on taller screens the camera backs off to keep the beaker the same size
    // on screen as in the film.
    const scale = Math.max(1, (16 / 9) / (w / h));
    const target = f.target.clone();
    const position = target.clone().add(new THREE.Vector3().setFromSphericalCoords(f.dist * scale, f.polar, f.azimuth));
    return { target, position };
  }
  // The film's last second is a pull-back from the beaker that speeds up and is
  // still at full speed on the last frame: measured frame to frame, the picture
  // shrinks at a rate (d ln size / dt) that climbs from 0 a second before the end
  // to about 1.0/s from 0.3 s before it. The overlay starts to fade while the
  // film is still running, so the lab camera follows that pull-back on the film's
  // clock and then carries the same speed on into its settle at home. The
  // beaker's front is about PULL_DEPTH nearer the camera than the target, and
  // its size on screen goes as 1 / (distance - PULL_DEPTH), so that is the
  // distance the film's rate applies to (checked against frames 0.6 s and 0.3 s
  // before the end: the beaker's width keeps the same ratio to the film's).
  const PULL = 1.0, PULL_FROM = -1, PULL_FULL = -0.3, PULL_DEPTH = 3.3;
  // ln(size on screen at film time t / size on the last frame), t in seconds
  // from the last frame
  function pullLeft(t) {
    const a = PULL_FROM, b = PULL_FULL;
    t = Math.min(0, Math.max(a, t));
    if (t >= b) return -PULL * t;
    return PULL * (-b + ((b - a) ** 2 - (t - a) ** 2) / (2 * (b - a)));
  }
  // A critically damped settle: SETTLE sets how fast (1/s), SETTLE_FOR when it is
  // close enough to snap to home.
  const SETTLE = 2.2, SETTLE_FOR = 4;
  // arrive({ clock }): clock() is the film's time in seconds from its last frame,
  // negative while it still plays under the fading overlay. Without one (Skip
  // intro) the camera starts from the film's last view at rest.
  function arrive({ clock = null } = {}) {
    if (fly) { tickers.delete(fly); fly.end?.(); }
    st.stopSpring();
    const from = filmView(), to = st.homeView();
    const a = new THREE.Spherical().setFromVector3(from.position.clone().sub(from.target));
    const b = new THREE.Spherical().setFromVector3(to.position.clone().sub(to.target));
    let dTheta = b.theta - a.theta;
    dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    const L = Math.log(b.radius / a.radius);
    const c = Math.min(PULL_DEPTH, a.radius * 0.5);
    const v0 = clock ? PULL * (1 - c / a.radius) : 0;
    // the film starts closer in than the orbit controls allow
    const minDistance = controls.minDistance;
    controls.minDistance = 0.1;
    const sph = new THREE.Spherical();
    function place(t) {
      let lnd = 0, k = 0;
      if (t < 0) lnd = Math.log((c + (a.radius - c) * Math.exp(-pullLeft(t))) / a.radius);
      else {
        const e = Math.exp(-SETTLE * t);
        lnd = L + (-L + (v0 - SETTLE * L) * t) * e;   // starts at 0 moving at v0, settles at L
        k = 1 - (1 + SETTLE * t) * e;                 // starts at 0 at rest, settles at 1
      }
      controls.target.lerpVectors(from.target, to.target, k);
      sph.set(a.radius * Math.exp(lnd), a.phi + (b.phi - a.phi) * k, a.theta + dTheta * k);
      camera.position.setFromSpherical(sph).add(controls.target);
      camera.lookAt(controls.target);
      st.setOffsetMix(k);
    }
    st.holdOrbit('fly', true);
    st.holdOrbit('arrive', true);
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      controls.minDistance = minDistance;
      st.setOffsetMix(1);
      // let the visitor look around before the idle orbit starts
      setTimeout(() => st.holdOrbit('arrive', false), 8000);
    };
    const finish = () => {
      tickers.delete(fly); fly = null;
      camera.position.copy(to.position);
      controls.target.copy(to.target);
      controls.update();
      st.holdOrbit('fly', false);
      end();
    };
    // If the lab's first frame comes after the film's last one (a slow start),
    // begin from the film's last view rather than part way along.
    const late = clock ? Math.max(0, clock()) : 0;
    let own = 0;
    const now = () => (clock ? clock() - late : own);
    fly = (dt) => {
      own += dt;
      const t = Math.max(PULL_FROM, now());
      if (t >= SETTLE_FOR) { finish(); return; }
      place(t);
    };
    fly.end = end;
    if (st.reduceMotion.matches) { finish(); return; }
    place(Math.max(PULL_FROM, now()));
    tickers.add(fly);
  }

  // --- trial visuals: gas in the tubes, the predicted line, label anchors ---
  const T = GEO.tube;
  // In the trial close-up the big beaker's mL labels are huge and run across the
  // tubes and the red lead, so they fade to a quarter while the camera is in
  // (the tubes keep their own scales); they come back as it pulls out.
  const gradMat = beaker.userData.parts.grad.material;
  let gradTo = 1;
  tickersAdd((dt) => {
    const o = gradMat.opacity;
    if (o === gradTo) return;
    const next = st.reduceMotion.matches ? gradTo : o + (gradTo - o) * (1 - Math.exp(-dt / 0.25));
    gradMat.opacity = Math.abs(next - gradTo) < 0.005 ? gradTo : next;
  });
  const TRIAL_POLAR = 1.3;   // the trial close-up looks down at the tube tops a little less steeply than home
  // the pair of electrodes in use: mine, or the improved ones
  const act = () => (State.get().mode === 'improved'
    ? [improved.cathode.userData.parts, improved.anode.userData.parts]
    : [cathode.userData.parts, anode.userData.parts]);
  const tmp = new THREE.Vector3();
  function toScreen(obj, x, y) {
    tmp.set(x, y, 0);
    obj.localToWorld(tmp);
    tmp.project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + (tmp.x + 1) / 2 * r.width, y: r.top + (1 - tmp.y) / 2 * r.height, front: tmp.z < 1 };
  }
  // screen points just left and right of a tube at a given gas reading (mL)
  function tubeEdges(parts, ml) {
    const y = parts.gasTopY(ml), r = parts.tubeROut || T.rOut;
    const a = toScreen(parts.tubeGroup, -r, y), b = toScreen(parts.tubeGroup, r, y);
    return a.x < b.x ? { left: a, right: b } : { left: b, right: a };
  }
  const trialView = {
    setGas(h2Ml, o2Ml) {
      const [c, a] = act();
      c.setGasMl(h2Ml);
      a.setGasMl(o2Ml);
    },
    showPredicted(ml) { act()[0].showGhost(ml); },
    edges: { h2: (ml) => tubeEdges(act()[0], ml), o2: (ml) => tubeEdges(act()[1], ml) },
    // a close view of the tops of both tubes, where the gas collects
    focus() {
      st.holdOrbit('trial', true);
      st.setFront(TRIAL_POLAR, 0);
      scene.updateMatrixWorld(true);
      const [cP, aP] = act();
      const big = !!cP.capacityMl;     // the improved tubes are taller and fill further down
      const a = cP.tubeGroup.localToWorld(new THREE.Vector3(0, cP.topU || T.topU, 0));
      const b = aP.tubeGroup.localToWorld(new THREE.Vector3(0, aP.topU || T.topU, 0));
      // portrait screens: less room for side labels, and the cards sit low, so aim lower
      const tall = camera.aspect < 1;
      const drop = big ? (tall ? -7.5 : -4.4) : (tall ? -6 : -2.6);
      const tgt = a.clone().add(b).multiplyScalar(0.5).add(v(0, drop, 0));
      const halfW = Math.abs(b.x - a.x) / 2 + (tall ? 4.4 : 5.5), halfH = big ? 10.6 : 6.2;
      const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const dist = Math.max(controls.minDistance, Math.max(halfW / (tanH * camera.aspect), halfH / tanH));
      const pos = new THREE.Vector3().setFromSpherical(new THREE.Spherical(dist, TRIAL_POLAR, 0)).add(tgt);
      flyTo(tgt, pos, 1.3);
      gradTo = 0.25;
    },
    // the trial view is over: pull back out to the starting view, and the
    // beaker labels come back as the camera leaves the tubes
    release() {
      st.holdOrbit('trial', false);
      st.setFront(null);
      const h = st.homeView();
      flyTo(h.target, h.position, 1.2);
      gradTo = 1;
    },
  };

  return {
    stage: st,
    picker,
    parts: { supply, beaker, cathode, anode, small, bag, leads: { black, red }, table },
    bubblesI,
    bubbles,
    pulses,
    trial: trialView,
    flyTo,
    pour: (ml) => pour.pour(ml),
    addSoda: () => sodaFx.add(),
    busy: () => pour.busy() || sodaFx.busy() || improved.moving,
    improved,
    // the intro (js/intro.js): the scene is built under it while the film plays
    // and draws nothing until hold(false)
    hold(on) {
      held = !!on;
      if (!held) { timer.update(); renderer.shadowMap.needsUpdate = true; }
    },
    // compile the shaders and draw once, out of sight, so the first visible
    // frame doesn't stall
    async warm() {
      try { await renderer.compileAsync(scene, camera); } catch { /* compiles on first draw instead */ }
      composer.render(0);
      renderer.shadowMap.needsUpdate = true;
    },
    arrive,
    get smallMl() { return pour.smallMl; },
    get pourPhase() { return pour.phase; },
    resetSetup() { pour.reset(); },
    resetView() { const h = st.homeView(); flyTo(h.target, h.position); gradTo = 1; },
    addTicker: (f) => tickers.add(f),
    removeTicker: (f) => tickers.delete(f),
    pause() { running = false; renderer.setAnimationLoop(null); },
    resume() {
      if (!framed && canvas.clientWidth > 0) { framed = true; st.resize(); st.placeHome(); }
      if (!running) { running = true; timer.update(); renderer.setAnimationLoop(frame); }
    },
  };
}
