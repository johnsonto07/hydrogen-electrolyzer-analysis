// Canvas textures: graduation marks, power-supply faceplate, 7-segment display, bag label.
import * as THREE from 'three';

const UI = '"Rubik", system-ui, sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, aniso = 4) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// Graduation marks for a vessel band. marks: [{ v: 0..1 from band bottom, len: 0..1, label }]
// The band spans the canvas; labels sit right of the long marks.
export function graduationTexture(marks, { w = 512, h = 1024, color = 'rgba(236,230,245,0.88)', font = 34, x0 = 0.34, header = null } = {}) {
  const [c, g] = canvas(w, h);
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineCap = 'round';
  g.textBaseline = 'middle';
  g.font = `600 ${font}px ${UI}`;
  for (const m of marks) {
    const y = (1 - m.v) * h;
    g.lineWidth = m.len > 0.5 ? 6 : 4;
    g.beginPath();
    g.moveTo(w * x0, y);
    g.lineTo(w * x0 + w * 0.3 * m.len, y);
    g.stroke();
    if (m.label) g.fillText(m.label, w * x0 + w * 0.3 * m.len + font * 0.4, y + 1);
  }
  if (header) {
    g.font = `600 ${font * 0.9}px ${UI}`;
    g.fillText(header.text, w * x0, (1 - header.v) * h);
  }
  return tex(c, 8);
}

// Faceplate of the bench supply. layout gives positions in panel units (cm):
// x from -W/2..W/2, y from 0..H (bottom up). Returns a texture for a plane of size W x H.
export function supplyFaceTexture(W, H, L) {
  const s = 64; // px per cm
  const [c, g] = canvas(Math.round(W * s), Math.round(H * s));
  const px = (x) => (x + W / 2) * s;
  const py = (y) => (H - y) * s;
  // dark faceplate with soft rounded corners
  roundRect(g, 0, 0, c.width, c.height, 0.7 * s);
  g.fillStyle = '#211b2a';
  g.fill();
  // display bezel
  const d = L.display;
  roundRect(g, px(d.x - d.w / 2 - 0.35), py(d.y + d.h / 2 + 0.35), (d.w + 0.7) * s, (d.h + 0.7) * s, 0.45 * s);
  g.fillStyle = '#16111d';
  g.fill();

  g.fillStyle = 'rgba(217,205,234,0.72)';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `600 ${0.42 * s}px ${UI}`;
  for (const k of L.knobs) g.fillText(k.label, px(k.x), py(k.labelBelow ? k.y - k.r - 0.5 : k.y + k.r + 0.5));
  g.font = `500 ${0.36 * s}px ${UI}`;
  g.fillText('5V/2A', px(L.usb.x), py(L.usb.y - 0.75));
  // power symbol above the button
  g.strokeStyle = 'rgba(217,205,234,0.72)';
  g.lineWidth = 0.07 * s;
  g.beginPath();
  g.arc(px(L.power.x), py(L.power.y + 1.25), 0.22 * s, -Math.PI * 0.3, Math.PI * 1.3);
  g.stroke();
  g.beginPath();
  g.moveTo(px(L.power.x), py(L.power.y + 1.55));
  g.lineTo(px(L.power.x), py(L.power.y + 1.25));
  g.stroke();
  // binding-post labels
  g.font = `700 ${0.5 * s}px ${UI}`;
  for (const p of L.posts) g.fillText(p.label, px(p.x), py(p.y + 1.05));
  // model line
  g.font = `600 ${0.4 * s}px ${UI}`;
  g.fillStyle = 'rgba(185,163,214,0.85)';
  g.textAlign = 'left';
  g.fillText('DC POWER SUPPLY', px(-W / 2 + 1.0), py(L.brandY));
  g.textAlign = 'right';
  g.fillStyle = 'rgba(217,205,234,0.55)';
  g.font = `500 ${0.34 * s}px ${UI}`;
  g.fillText('0–30 V  0–10 A', px(W / 2 - 1.0), py(L.brandY));
  // divider above the output posts
  g.strokeStyle = 'rgba(185,163,214,0.14)';
  g.lineWidth = 0.05 * s;
  g.beginPath();
  g.moveTo(px(-W / 2 + 0.9), py(L.posts[0].y + 1.55));
  g.lineTo(px(W / 2 - 0.9), py(L.posts[0].y + 1.55));
  g.stroke();
  return tex(c, 8);
}

/* ---------------- 7-segment display ---------------- */
//    aaa
//   f   b
//    ggg
//   e   c
//    ddd
const SEG = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd',
  '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '',
};
function segPath(g, x, y, w, h, t, seg) {
  const hh = h / 2;
  const p = {
    a: [[x + t, y], [x + w - t, y], [x + w - t * 1.6, y + t], [x + t * 1.6, y + t]],
    d: [[x + t * 1.6, y + h - t], [x + w - t * 1.6, y + h - t], [x + w - t, y + h], [x + t, y + h]],
    g: [[x + t, y + hh], [x + t * 1.6, y + hh - t / 2], [x + w - t * 1.6, y + hh - t / 2], [x + w - t, y + hh], [x + w - t * 1.6, y + hh + t / 2], [x + t * 1.6, y + hh + t / 2]],
    f: [[x, y + t * 0.6], [x + t, y + t * 1.4], [x + t, y + hh - t * 0.8], [x, y + hh - t * 0.25]],
    e: [[x, y + hh + t * 0.25], [x + t, y + hh + t * 0.8], [x + t, y + h - t * 1.4], [x, y + h - t * 0.6]],
    b: [[x + w, y + t * 0.6], [x + w, y + hh - t * 0.25], [x + w - t, y + hh - t * 0.8], [x + w - t, y + t * 1.4]],
    c: [[x + w, y + hh + t * 0.25], [x + w, y + h - t * 0.6], [x + w - t, y + h - t * 1.4], [x + w - t, y + hh + t * 0.8]],
  }[seg];
  g.beginPath();
  g.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]);
  g.closePath();
}

export class SegmentDisplay {
  constructor() {
    [this.canvas, this.g] = canvas(640, 448);
    this.texture = tex(this.canvas, 8);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.last = '';
  }
  // rows: array of strings like "05.50"
  draw(rows) {
    const key = rows.join('|');
    if (key === this.last) return;
    this.last = key;
    const { g, canvas: c } = this;
    g.fillStyle = '#120d16';
    g.fillRect(0, 0, c.width, c.height);
    const on = '#ff5a52', off = 'rgba(255,90,82,0.07)';
    const units = ['V', 'A', 'W'];
    const rowH = 96, top = 40, gap = 46, dw = 56, t = 11, x0 = 150;
    g.save();
    rows.forEach((str, r) => {
      const y = top + r * (rowH + gap);
      // split into digit cells; a '.' lights the decimal point of the previous cell
      const cells = [];
      for (const ch of str) {
        if (ch === '.') { if (cells.length) cells[cells.length - 1].dp = true; } else cells.push({ ch, dp: false });
      }
      cells.forEach((cell, i) => {
        const x = x0 + i * (dw + 30);
        g.save();
        g.translate(x, y);
        g.transform(1, 0, -0.08, 1, 0, 0); // slight italic like real LED digits
        for (const s of 'abcdefg') {
          segPath(g, 0, 0, dw, rowH, t, s);
          g.fillStyle = SEG[cell.ch] && SEG[cell.ch].includes(s) ? on : off;
          g.fill();
        }
        g.beginPath();
        g.arc(dw + 11, rowH - 6, 7, 0, Math.PI * 2);
        g.fillStyle = cell.dp ? on : off;
        g.fill();
        g.restore();
      });
      g.fillStyle = 'rgba(255,90,82,0.85)';
      g.font = `600 44px ${UI}`;
      g.textBaseline = 'middle';
      g.fillText(units[r], 548, y + rowH / 2 + 4);
    });
    // C.V / C.C labels with the green constant-voltage LED
    g.font = `600 26px ${UI}`;
    g.fillStyle = 'rgba(236,230,245,0.6)';
    g.fillText('C.V', 26, top + 30);
    g.fillText('C.C', 26, top + rowH + gap + 30);
    g.beginPath();
    g.arc(52, top + 66, 9, 0, Math.PI * 2);
    g.fillStyle = '#5fd17a';
    g.shadowColor = 'rgba(95,209,122,0.8)';
    g.shadowBlur = 12;
    g.fill();
    g.restore();
    this.texture.needsUpdate = true;
  }
}

export function bagLabelTexture() {
  const [c, g] = canvas(512, 420);
  roundRect(g, 8, 8, 496, 404, 64);
  g.fillStyle = '#6b5292';
  g.fill();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 92px ${UI}`;
  g.fillText('BAKING', 256, 120);
  g.fillText('SODA', 256, 220);
  g.font = `600 58px ${UI}`;
  g.fillStyle = '#e4dbf1';
  // "NaHCO" + subscript 3 (the subscript glyph isn't in the font subset)
  const base = 'NaHCO';
  const w = g.measureText(base).width;
  g.fillText(base, 256 - 12, 320);
  g.font = `600 38px ${UI}`;
  g.fillText('3', 256 - 12 + w / 2 + 14, 336);
  return tex(c, 8);
}
