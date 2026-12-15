// Geometry helpers: lathe profiles for thick glass, knobs and rounded cylinders.
import * as THREE from 'three';

const V2 = (x, y) => new THREE.Vector2(x, y);

function arc(pts, cx, cy, r, a0, a1, steps) {
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (a1 - a0) * (i / steps);
    pts.push(V2(Math.max(0, cx + r * Math.cos(a)), cy + r * Math.sin(a)));
  }
}

// A thick-walled vessel (beaker or test tube) as one closed solid of revolution:
// outer bottom, outer wall, a rounded lip at the rim, inner wall, inner floor.
// Because the profile is closed, the wall thickness shows at the rim.
//   rOut: outer radius   h: height   wall: wall thickness   floor: floor thickness
//   cOut / cIn: corner radius outside / inside (cOut = rOut gives a round bottom)
export function vesselGeometry({ rOut, h, wall, floor, cOut = 0.6, cIn = 0.4, lip = 1.15, segs = 64 }) {
  const rIn = rOut - wall;
  const pts = [];
  pts.push(V2(0, 0));
  arc(pts, rOut - cOut, cOut, cOut, -Math.PI / 2, 0, 10);
  // the lip is a little bead, slightly fatter than the wall
  const lr = (wall / 2) * lip;
  const lc = rOut - wall / 2;
  pts.push(V2(rOut, h - lr * 1.2));
  arc(pts, lc, h - lr * 0.2, lr, -0.35, Math.PI + 0.35, 16);
  pts.push(V2(rIn, h - lr * 1.2));
  arc(pts, rIn - cIn, floor + cIn, cIn, 0, -Math.PI / 2, 10);
  pts.push(V2(0, floor));
  const g = new THREE.LatheGeometry(pts, segs);
  g.computeVertexNormals();
  return g;
}

// Solid with rounded top and bottom edges (knob caps, binding posts, buttons).
export function roundedCylinder(r, h, bevel = 0.2, segs = 40, topScale = 1) {
  const rt = r * topScale;
  const pts = [V2(0, 0)];
  arc(pts, r - bevel, bevel, bevel, -Math.PI / 2, 0, 6);
  arc(pts, rt - bevel, h - bevel, bevel, 0, Math.PI / 2, 6);
  pts.push(V2(0, h));
  const g = new THREE.LatheGeometry(pts, segs);
  g.computeVertexNormals();
  return g;
}

// Open-ended band of a cylinder, for decals (graduation marks) that wrap a vessel.
export function bandGeometry(r, y0, y1, arcLen, center = 0) {
  const g = new THREE.CylinderGeometry(r, r, y1 - y0, 48, 1, true, center - arcLen / 2, arcLen);
  g.translate(0, (y0 + y1) / 2, 0);
  return g;
}

// Smooth tube along points, used for the test leads.
export function cableGeometry(points, radius = 0.22, segs = 200) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  return { geometry: new THREE.TubeGeometry(curve, segs, radius, 12, false), curve };
}

// Orient an object so its +Y axis points along dir.
export function alignY(obj, dir) {
  obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
}
