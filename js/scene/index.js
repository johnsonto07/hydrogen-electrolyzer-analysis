// Assembles the diorama and runs the render loop and part picking.
import * as THREE from 'three';
import { createStage } from './stage.js';
import { COLORS } from './materials.js';
import {
  GEO, buildTable, buildSupply, buildMainBeaker, buildElectrode,
  buildLead, buildSmallBeaker, buildBag,
} from './apparatus.js';
import { createPicker } from './picking.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);

export function createExperimentScene(canvas, ui) {
  const st = createStage(canvas);
  const { scene, camera, controls, composer, renderer } = st;

  const table = buildTable({ reflect: !st.isMobile });
  scene.add(table);
  st.addReflector(table.userData.radius);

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
  const p = postTip(posts.pos), aT = tailOf(anode);
  const red = buildLead([
    p, p.clone().add(v(0.3, -0.4, 1.6)), v(p.x + 0.9, 0.24, p.z + 3.6),
    v(-7.4, 0.24, 3.0), v(-7.2, 0.24, -1.4), v(-6.3, 5.0, -3.1), v(-5.2, 12.8, -3.4),
    v(-3.9, rim + 0.75, -3.4), v(-3.3, rim - 0.6, -3.1), v(-1.8, 9.5, -3.3),
    v(0.6, 4.2, -3.1), v(1.5, 1.9, -2.6), aT,
  ], COLORS.wireRed);
  scene.add(black, red);

  // --- picking: hover outline + tooltip, click popup ---
  const picker = createPicker({ canvas, camera, scene, outline: st.outline, ui, controls });

  // --- loop ---
  const timer = new THREE.Timer();
  const tickers = new Set();
  let running = true;
  function frame() {
    if (!running) return;
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.1);
    controls.update(dt);
    picker.update(dt);
    for (const t of tickers) t(dt);
    composer.render(dt);
  }
  renderer.setAnimationLoop(frame);

  function onResize() { st.resize(); }
  addEventListener('resize', onResize);
  st.setFrame(ui.sceneFrame);
  st.placeHome();

  // shadows only need recomputing when something moves
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  return {
    stage: st,
    picker,
    parts: { supply, beaker, cathode, anode, small, bag, leads: { black, red }, table },
    resetView() {
      const from = { pos: camera.position.clone(), tgt: controls.target.clone() };
      const d = st.homeDistance();
      const to = { tgt: v(2, 7.2, 0) };
      to.pos = new THREE.Vector3().setFromSpherical(new THREE.Spherical(d, 1.12, 0)).add(to.tgt);
      let t = 0;
      controls.autoRotate = false;
      const tick = (dt) => {
        t = Math.min(1, t + dt / 1.1);
        const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        camera.position.lerpVectors(from.pos, to.pos, k);
        controls.target.lerpVectors(from.tgt, to.tgt, k);
        if (t >= 1) { tickers.delete(tick); controls.autoRotate = true; }
      };
      tickers.add(tick);
    },
    addTicker: (f) => tickers.add(f),
    removeTicker: (f) => tickers.delete(f),
    pause() { running = false; renderer.setAnimationLoop(null); },
    resume() { if (!running) { running = true; timer.update(); renderer.setAnimationLoop(frame); } },
  };
}
