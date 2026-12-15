// Hover: soft lavender outline + tooltip. Click (or tap on touch screens): popup card.
import * as THREE from 'three';

// Parts that sit inside the beaker win over the beaker glass in front of them.
const INNER = new Set(['cathode', 'anode', 'tubeH2', 'tubeO2', 'clips', 'leads',
  'iCathode', 'iAnode', 'iTubeH2', 'iTubeO2', 'iClips', 'iLeads', 'holder']);
// parts you drag (knobs turn, the anode slides) show a grab cursor
const GRAB = new Set(['knob_vCoarse', 'knob_vFine', 'anode', 'tubeO2']);

export function createPicker({ canvas, camera, scene, outline, ui, controls }) {
  const roots = new Map(); // part id -> [objects]
  scene.traverse((o) => {
    const id = o.userData.part;
    if (!id) return;
    // only the outermost object carrying a given id
    let p = o.parent, nested = false;
    while (p) { if (p.userData.part === id) { nested = true; break; } p = p.parent; }
    if (nested) return;
    if (!roots.has(id)) roots.set(id, []);
    roots.get(id).push(o);
  });
  const pickables = [...roots.values()].flat();

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pointer = { x: 0, y: 0, inside: false, dirty: false, type: 'mouse' };
  let hovered = null;      // part id under the pointer
  let selected = null;     // part id whose popup is open
  let dragging = false;
  let held = null;         // part id being manipulated (a knob mid-drag)
  let strength = 0;

  function partAt(x, y) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(pickables, true);
    let first = null;
    for (const h of hits) {
      let o = h.object, id = null;
      if (o.userData.noPick) continue;
      let shown = true;     // skip parts that are hidden (the setup not in use)
      for (let a = o; a; a = a.parent) if (!a.visible) { shown = false; break; }
      if (!shown) continue;
      while (o && !id) { id = o.userData.part; o = o.parent; }
      if (!id) continue;
      if (!first) first = id;
      if (first === 'beaker' && INNER.has(id)) return id;
      if (first !== 'beaker') return first;
    }
    return first;
  }

  // outline only real geometry (not contact-shadow planes or other helpers)
  const outlineMeshes = new Map();
  for (const [id, objs] of roots) {
    const list = [];
    objs.forEach((o) => o.traverse((m) => { if (m.isMesh && !m.userData.noPick && !m.userData.noOutline) list.push(m); }));
    outlineMeshes.set(id, list);
  }
  function setOutline(id) {
    outline.selectedObjects = id ? outlineMeshes.get(id) || [] : [];
  }

  // Track the pointer on the whole window: "inside" means the canvas itself is
  // under it (not a card or the control bar on top). Boundary events alone can
  // be skipped right after a pointer capture ends (e.g. after turning a knob).
  addEventListener('pointermove', (e) => {
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.type = e.pointerType;
    pointer.inside = e.target === canvas;
    pointer.dirty = true;
  }, { passive: true });
  canvas.addEventListener('pointerleave', () => { pointer.inside = false; pointer.dirty = true; });
  document.addEventListener('pointerleave', () => { pointer.inside = false; pointer.dirty = true; });
  controls.addEventListener('start', () => { dragging = true; });
  controls.addEventListener('end', () => { dragging = false; pointer.dirty = true; });

  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 7) return; // a drag, not a click
    const id = partAt(e.clientX, e.clientY);
    if (id) {
      selected = id;
      setOutline(id);
      ui.hideTooltip();
      ui.openPopup(id, e.clientX, e.clientY);
    } else {
      selected = null;
      ui.closePopup();
    }
  });

  return {
    update(dt) {
      if (held) {
        pointer.dirty = false;
      } else if (pointer.dirty && pointer.type === 'mouse') {
        pointer.dirty = false;
        const id = pointer.inside && !dragging ? partAt(pointer.x, pointer.y) : null;
        if (id !== hovered) {
          hovered = id;
          canvas.classList.toggle('is-pointing', !!id);
          canvas.classList.toggle('is-grab', GRAB.has(id));
          if (!selected && id) setOutline(id);
        }
        if (id && !selected) ui.showTooltip(id, pointer.x, pointer.y); else ui.hideTooltip();
      }
      // ease the outline in and out
      const target = hovered || selected || held ? 3.2 : 0;
      strength += (target - strength) * Math.min(1, dt * 10);
      if (!hovered && !selected && !held && strength < 0.05) { strength = 0; setOutline(null); }
      outline.edgeStrength = strength;
      outline.enabled = strength > 0.01;
    },
    clearSelection() {
      selected = null;
      if (hovered) setOutline(hovered);
    },
    // while a knob is being turned: keep its outline, pause hover tooltips
    hold(id) {
      held = id;
      canvas.classList.toggle('is-turning', !!id);
      if (id) { setOutline(id); ui.closePopup(); }
      else { pointer.dirty = true; hovered = null; }
    },
    select(id) { selected = id; setOutline(id); },
    partAt,
    roots,
  };
}
