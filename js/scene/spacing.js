// Electrode spacing: drag the anode (red clip, with its tube) sideways. Spacing
// is the model's centre-to-centre distance at the rod bottoms; 38 mm in my runs.
// A press with no drag opens the part's popup like any other click.
import * as THREE from 'three';
import * as State from '../state.js';
import { SPACING_RANGE } from '../physics.js';

const PARTS = new Set(['anode', 'tubeO2']);

export function createSpacing({ canvas, controls, camera, picker, ui }) {
  const host = canvas.parentElement;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -6);   // horizontal, through the middle of the rods
  const hit = new THREE.Vector3();
  let drag = null;

  function worldX(x, y) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // looking nearly level, a horizontal plane is a poor guide; use a vertical one
    const flat = Math.abs(ray.ray.direction.y) < 0.18;
    const pl = flat ? new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.3) : plane;
    return ray.ray.intersectPlane(pl, hit) ? hit.x : null;
  }
  const show = (e) => ui.showTip('Rod spacing', `${State.get().spacingMm.toFixed(0)} mm between the rods`, e.clientX, e.clientY);

  host.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const id = picker.partAt(e.clientX, e.clientY);
    if (!PARTS.has(id)) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const x0 = worldX(e.clientX, e.clientY);
    drag = { id, pid: e.pointerId, x0, s0: State.get().spacingMm, sx: e.clientX, sy: e.clientY, moved: 0, warned: false };
    picker.hold(id);
    controls.dispatchEvent({ type: 'start' });
  }, { capture: true });

  canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy));
    if (drag.moved < 4) return;
    if (State.locked()) {
      if (!drag.warned) { ui.toast('Settings stay fixed while a trial runs'); drag.warned = true; }
      return;
    }
    const x = worldX(e.clientX, e.clientY);
    if (x == null || drag.x0 == null) return;
    const s = Math.round(Math.min(SPACING_RANGE[1], Math.max(SPACING_RANGE[0], drag.s0 + (x - drag.x0) * 10)));
    State.set({ spacingMm: s }, 'drag');
    show(e);
  });

  function end(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    drag = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    picker.hold(null);
    ui.hideTooltip();
    controls.dispatchEvent({ type: 'end' });
    if (d.moved <= 7 && e.type === 'pointerup') {
      picker.select(d.id);
      ui.openPopup(d.id, e.clientX, e.clientY);
    }
  }
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  return { get dragging() { return !!drag; } };
}
