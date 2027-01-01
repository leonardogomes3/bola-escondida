// A casa: divisões, móveis e todos os esconderijos da bola.
// Medidas em metros. x cresce para este, z cresce para sul. rot 0 = frente do móvel virada a sul (+z).
import * as THREE from 'three';
import { Kit } from './kit.js';

export const H = 2.6;
export const ROOMS = {
  quarto: { nome: 'quarto', em: 'no quarto', x0: 0, x1: 5, z0: 0, z1: 4.5, wall: '#f3c6c0', floor: 'wood' },
  wc: { nome: 'casa de banho', em: 'na casa de banho', x0: 5, x1: 8.5, z0: 0, z1: 4.5, wall: '#bfe3e0', floor: 'tile' },
  escritorio: { nome: 'escritório', em: 'no escritório', x0: 8.5, x1: 14, z0: 0, z1: 4.5, wall: '#b9cfa6', floor: 'wood' },
  corredor: { nome: 'corredor', em: 'no corredor', x0: 0, x1: 14, z0: 4.5, z1: 6.2, wall: '#f6ead2', floor: 'wood' },
  sala: { nome: 'sala', em: 'na sala', x0: 0, x1: 8, z0: 6.2, z1: 11.5, wall: '#f2cf7e', floor: 'wood' },
  cozinha: { nome: 'cozinha', em: 'na cozinha', x0: 8, x1: 14, z0: 6.2, z1: 11.5, wall: '#a9cfe6', floor: 'check' },
};
export const SPAWN = [{ x: 6.35, z: 5.35, yaw: Math.PI / 2 }, { x: 7.65, z: 5.35, yaw: -Math.PI / 2 }];

const N = 0, S = Math.PI, E = Math.PI / 2, W = -Math.PI / 2; // para onde a frente aponta: N=sul(+z), S=norte, E=este, W=oeste
const WHITE = '#fbf7ee', OAK = '#c98f52', DARK = '#7a4a2b', TEAL = '#2f8f8b', NAVY = '#33507d', BRICK = '#c65a3f';
const IN = 'Dentro de alguma coisa que se abre.', BEHIND = 'Atrás ou debaixo de alguma coisa.', OPEN = 'Está à vista, para quem olhar bem.';

function floorTexture(kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  if (kind === 'wood') {
    for (let r = 0; r < 8; r++) {
      let x = -rnd() * 200;
      while (x < 512) {
        const w = 170 + rnd() * 150, l = 52 + rnd() * 9;
        g.fillStyle = `hsl(${27 + rnd() * 5} 46% ${l}%)`;
        g.fillRect(x, r * 64, w, 64);
        g.fillStyle = 'rgba(70,35,10,.10)';
        for (let i = 0; i < 4; i++) g.fillRect(x, r * 64 + rnd() * 62, w, 1.5);
        g.fillStyle = 'rgba(60,30,10,.45)';
        g.fillRect(x, r * 64, 2, 64);
        x += w;
      }
      g.fillRect(0, r * 64, 512, 2);
    }
  } else {
    const n = kind === 'check' ? 4 : 8, q = 512 / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = kind === 'check' ? ((i + j) % 2 ? '#f5efe0' : '#5f93b5') : `hsl(178 24% ${84 + rnd() * 5}%)`;
      g.fillRect(i * q, j * q, q, q);
      g.strokeStyle = 'rgba(40,70,80,.28)';
      g.lineWidth = 3;
      g.strokeRect(i * q, j * q, q, q);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function shell(k, scene) {
  const T = 0.07, base = k.at(0, 0);
  const tex = { wood: floorTexture('wood'), tile: floorTexture('tile'), check: floorTexture('check') };
  // Vãos: [centro, largura]
  const doorsTop = [[3.9, 0.9], [6.75, 0.9], [10.6, 0.9]];
  const doorsBottom = [[4, 1.7], [9.2, 0.9]];
  const arch = [[10.2, 1.5]];
  const run = (axis, a0, a1, pos, side, color, gaps) => {
    const seg = (s0, s1, y, h, solid) => {
      if (s1 - s0 < 0.01) return;
      const L = s1 - s0, c = (s0 + s1) / 2, p = pos + (side * T) / 2;
      const [w, d, x, z] = axis === 'x' ? [L, T, c, p] : [T, L, p, c];
      k.box(base, w, h, d, x, y, z, color, { sharp: true });
      if (solid) {
        k.solid(base, w, d, x, z);
        const q = pos + side * (T + 0.008);
        const [bw, bd, bx, bz] = axis === 'x' ? [L, 0.016, c, q] : [0.016, L, q, c];
        k.box(base, bw, 0.1, bd, bx, 0, bz, WHITE, { sharp: true, pick: false });
      }
    };
    let s = a0;
    for (const [c, w] of gaps) {
      seg(s, c - w / 2, 0, H, true);
      seg(c - w / 2, c + w / 2, 2.1, H - 2.1, false);
      s = c + w / 2;
    }
    seg(s, a1, 0, H, true);
  };
  for (const [id, r] of Object.entries(ROOMS)) {
    const inX = (g) => g.filter(([c]) => c > r.x0 && c < r.x1);
    run('x', r.x0, r.x1, r.z0, 1, r.wall, r.z0 === 4.5 ? doorsTop : r.z0 === 6.2 ? inX(doorsBottom) : []);
    run('x', r.x0, r.x1, r.z1, -1, r.wall, r.z1 === 4.5 ? inX(doorsTop) : r.z1 === 6.2 ? doorsBottom : []);
    run('z', r.z0, r.z1, r.x0, 1, r.wall, id === 'cozinha' ? arch : []);
    run('z', r.z0, r.z1, r.x1, -1, r.wall, id === 'sala' ? arch : []);
    const w = r.x1 - r.x0, d = r.z1 - r.z0, t = tex[r.floor].clone();
    t.repeat.set(w / 2, d / 2);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 }));
    f.rotation.x = -Math.PI / 2;
    f.position.set((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2);
    f.receiveShadow = true;
    scene.add(f);
  }
  k.box(base, 14, 0.02, 11.5, 7, -0.03, 5.75, DARK, { sharp: true });
  // Aros das portas
  const frame = (axis, c, w, pos) => {
    const f = k.at(axis === 'x' ? c : pos, axis === 'x' ? pos : c, axis === 'x' ? 0 : E);
    for (const s of [-1, 1]) k.box(f, 0.07, 2.13, 0.2, s * (w / 2 + 0.02), 0, 0, WHITE);
    k.box(f, w + 0.16, 0.08, 0.2, 0, 2.09, 0, WHITE);
  };
  doorsTop.forEach(([c, w]) => frame('x', c, w, 4.5));
  doorsBottom.forEach(([c, w]) => frame('x', c, w, 6.2));
  arch.forEach(([c, w]) => frame('z', c, w, 8));
  // Portas das divisões
  const leaf = (c, z, dir, color, name) => {
    const g = k.at(c, z);
    const col = k.solid(g, 0.9, 0.12);
    const m = k.mover(g, -0.43, 0, 0, { ry: dir * 1.5 }, name, { door: true, collider: col });
    k.box(m, 0.86, 2.06, 0.045, 0.43, 0.01, 0, color);
    for (const y of [0.25, 1.15]) for (const s of [-1, 1]) k.box(m, 0.6, 0.72, 0.012, 0.43, y, s * 0.024, '#ffffff', { pick: false });
    for (const s of [-1, 1]) k.ball(m, 0.035, 0.78, 1.02, s * 0.065, '#e8b64a');
  };
  leaf(3.9, 4.5, 1, '#e58d83', 'a porta do quarto');
  leaf(6.75, 4.5, 1, '#62b3ad', 'a porta da casa de banho');
  leaf(10.6, 4.5, 1, '#7ea063', 'a porta do escritório');
  leaf(9.2, 6.2, -1, '#5f97bd', 'a porta da cozinha');
}

function windowAt(k, scene, x, z, rot, w = 1.5, h = 1.15, y = 0.98) {
  const g = k.at(x, z, rot);
  for (const s of [-1, 1]) k.box(g, 0.07, h + 0.14, 0.07, (s * (w + 0.07)) / 2, y - 0.07, 0.02, WHITE);
  for (const yy of [y - 0.07, y + h]) k.box(g, w + 0.14, 0.07, 0.07, 0, yy, 0.02, WHITE);
  k.box(g, 0.035, h, 0.05, 0, y, 0.02, WHITE);
  k.box(g, w + 0.3, 0.035, 0.16, 0, y - 0.1, 0.06, WHITE);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 200;
  const q = c.getContext('2d'), sky = q.createLinearGradient(0, 0, 0, 200);
  sky.addColorStop(0, '#6cc3ee'); sky.addColorStop(1, '#e6f7ff');
  q.fillStyle = sky; q.fillRect(0, 0, 256, 200);
  q.fillStyle = '#fff';
  for (const [a, b, r] of [[60, 55, 16], [80, 48, 22], [103, 56, 16], [180, 82, 12], [196, 77, 17], [213, 83, 12]]) { q.beginPath(); q.arc(a, b, r, 0, 7); q.fill(); }
  q.fillStyle = '#7fb765'; q.beginPath(); q.ellipse(70, 205, 140, 50, 0, 0, 7); q.fill();
  q.fillStyle = '#5f9c50'; q.beginPath(); q.ellipse(210, 212, 120, 52, 0, 0, 7); q.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
  m.position.set(x + Math.sin(rot) * 0.012, y + h / 2, z + Math.cos(rot) * 0.012);
  m.rotation.y = rot;
  scene.add(m);
  return g;
}

function curtains(k, g, w, color) {
  k.cyl(g, 0.018, 0.018, w + 0.9, 0, 2.24 - (w + 0.9) / 2, 0.12, DARK, { rz: Math.PI / 2, seg: 10, pick: false });
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++)
    k.cyl(g, 0.05, 0.06, 1.42, s * (w / 2 + 0.05 + i * 0.08), 0.84, 0.12, color, { seg: 10 });
}

function picture(k, x, z, rot, w, h, y, frame, bg, art) {
  const g = k.at(x, z, rot);
  k.box(g, w, h, 0.035, 0, y, 0.02, frame);
  k.box(g, w - 0.09, h - 0.09, 0.02, 0, y + 0.045, 0.034, bg, { sharp: true });
  art?.(g, y);
}

function plant(k, x, z, pot, room, where) {
  const g = k.at(x, z);
  k.tub(g, 0.2, 0.15, 0.34, 0, 0, pot);
  k.cyl(g, 0.165, 0.16, 0.05, 0, 0.17, 0, '#5a3c28');
  k.cyl(g, 0.018, 0.025, 0.8, 0, 0.2, 0, '#6d5130', { seg: 8 });
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4, r = 0.13 + (i % 3) * 0.05;
    k.ball(g, 0.15, Math.cos(a) * r, 0.78 + i * 0.07, Math.sin(a) * r, i % 2 ? '#3f8f55' : '#5cab63', { s: [1, 0.34, 0.62] });
  }
  k.solid(g, 0.36, 0.36);
  if (where) k.spot(g, 0.09, 0.3, 0.06, room, where, OPEN);
}

function books(k, g, x0, x1, y, z, seed, maxH = 0.27) {
  const cols = ['#d9533f', '#33507d', '#efb33f', '#2f8f8b', '#f4e7cb', '#8a5a9a', '#6b9c58'];
  let x = x0, i = seed;
  while (x < x1 - 0.03) {
    const w = 0.03 + ((i * 7) % 5) * 0.007, h = maxH * (0.74 + ((i * 13) % 6) * 0.05);
    k.box(g, w - 0.002, h, 0.17, x + w / 2, y, z, cols[(i * 5) % 7], { r: 0.005 });
    x += w; i++;
  }
}

function quarto(k, scene) {
  const R = 'quarto';
  // Cama
  const b = k.at(2, 1.16);
  k.box(b, 1.7, 1.05, 0.08, 0, 0, -1.04, DARK, { r: 0.04 });
  for (const s of [-1, 1]) k.box(b, 0.05, 0.14, 2.05, s * 0.79, 0.3, 0, DARK);
  k.box(b, 1.6, 0.14, 0.05, 0, 0.3, 1.02, DARK);
  for (const s of [-1, 1]) for (const z of [-0.95, 0.98]) k.box(b, 0.08, 0.32, 0.08, s * 0.76, 0, z, DARK);
  k.box(b, 1.56, 0.24, 2.0, 0, 0.34, 0, WHITE, { r: 0.07 });
  k.box(b, 1.66, 0.13, 1.3, 0, 0.5, 0.37, '#e0705f', { r: 0.06 });
  k.box(b, 1.68, 0.05, 0.3, 0, 0.6, -0.2, '#f7d9c4', { r: 0.025 });
  k.solid(b, 1.66, 2.16, 0, -0.02);
  for (const s of [-1, 1]) {
    const p = k.mover(b, s * 0.39, 0.58, -0.66, { dz: 0.5, dy: 0.12, ry: s * 0.3 }, 'a almofada', { verbs: ['Afastar', 'Arrumar'] });
    k.box(p, 0.66, 0.17, 0.42, 0, 0, 0, s < 0 ? '#fff6e6' : '#fbe3a8', { r: 0.08 });
  }
  k.spot(b, -0.39, 0.66, -0.84, R, 'atrás da almofada da cama', BEHIND).needs.push(k.movers.at(-2).id);
  k.spot(b, 0.62, 0.085, 0.55, R, 'debaixo da cama', BEHIND);
  // Mesas de cabeceira
  for (const [x, w] of [[0.8, 'esquerda'], [3.18, 'direita']]) {
    const n = k.at(x, 0.31);
    k.carcass(n, 0.46, 0.5, 0.4, 0, 0.06, 0, WHITE, { shelves: [0.24] });
    const d = k.drawer(n, 0.42, 0.21, 0.34, 0, 0.32, 0.2, '#e58d83', 'a gaveta da mesa de cabeceira');
    k.spot(d, 0, 0.115, -0.16, R, `na gaveta da mesa de cabeceira ${w}`, IN);
    k.cyl(n, 0.07, 0.09, 0.03, 0, 0.56, 0, DARK);
    k.cyl(n, 0.015, 0.015, 0.2, 0, 0.58, 0, DARK, { seg: 8 });
    k.cyl(n, 0.08, 0.14, 0.17, 0, 0.76, 0, '#fff0c2');
    k.solid(n, 0.46, 0.42);
  }
  // Roupeiro
  const r = k.at(4.62, 1.45, W);
  k.carcass(r, 1.8, 2.1, 0.58, 0, 0, 0, '#f4e3c9', { dividers: [0], shelves: [0.34, 1.62] });
  const dl = k.hinged(r, 0.88, 2.02, -0.45, 0.04, 0.3, '#eab7a8', -1, 'o roupeiro', { panel: '#f4d3c6' });
  const dr = k.hinged(r, 0.88, 2.02, 0.45, 0.04, 0.3, '#eab7a8', 1, 'o roupeiro', { panel: '#f4d3c6' });
  k.cyl(r, 0.014, 0.014, 1.7, 0, 0.65, 0, '#9aa0a8', { rz: Math.PI / 2, seg: 8 });
  ['#33507d', '#efb33f', '#2f8f8b', '#d9533f', '#f4f0e4', '#8a5a9a'].forEach((c, i) =>
    k.box(r, 0.07, 0.75, 0.42, -0.72 + i * 0.1, 0.72, 0, c, { r: 0.03 }));
  ['#f4f0e4', '#6b9c58', '#c65a3f'].forEach((c, i) => k.box(r, 0.07, 0.75, 0.42, 0.42 + i * 0.12, 0.72, 0, c, { r: 0.03 }));
  k.box(r, 0.26, 0.11, 0.32, -0.65, 0.03, 0, NAVY); k.box(r, 0.3, 0.16, 0.34, 0.66, 0.03, 0, '#efb33f');
  k.needs(k.spot(r, -0.3, 0.12, 0.05, R, 'no fundo do roupeiro, ao pé dos sapatos', IN), dl);
  k.needs(k.spot(r, 0.28, 0.45, 0.06, R, 'no roupeiro, debaixo dos casacos', IN), dr);
  k.solid(r, 1.8, 0.62);
  // Cómoda
  const c = k.at(0.32, 3.1, E);
  k.carcass(c, 1.2, 0.84, 0.46, 0, 0.05, 0, TEAL, { dividers: [0] });
  const at = ['de cima', 'do meio', 'de baixo'];
  for (let j = 0; j < 3; j++) for (const s of [-1, 1]) {
    const d = k.drawer(c, 0.56, 0.24, 0.4, s * 0.29, 0.61 - j * 0.26, 0.235, '#4fb0aa', 'a gaveta da cómoda');
    k.box(d, 0.2, 0.05, 0.26, -s * 0.13, 0.028, -0.2, j % 2 ? '#f7d9c4' : '#d9533f');
    if ((j + (s > 0 ? 1 : 0)) % 2 === 0) k.spot(d, s * 0.11, 0.115, -0.17, R, `na cómoda, numa gaveta ${at[j]}`, IN);
  }
  k.box(c, 0.5, 0.56, 0.03, 0, 0.98, -0.16, '#e8b64a'); k.box(c, 0.43, 0.49, 0.02, 0, 1.015, -0.146, '#dff1f7');
  k.cyl(c, 0.05, 0.06, 0.14, 0.42, 0.89, 0, '#e58d83');
  k.solid(c, 1.2, 0.5);
  // Arca aos pés da cama
  const t = k.at(2, 2.58);
  k.carcass(t, 1.1, 0.02, 0.42, 0, 0.02, 0, OAK);
  for (const s of [-1, 1]) { k.box(t, 1.1, 0.38, 0.03, 0, 0.04, s * 0.2, OAK); k.box(t, 0.03, 0.38, 0.4, s * 0.535, 0.04, 0, OAK); }
  const lid = k.mover(t, 0, 0.42, -0.21, { rx: -1.25 }, 'a arca');
  k.box(lid, 1.14, 0.05, 0.45, 0, 0, 0.215, '#b67a41'); k.box(lid, 0.1, 0.08, 0.02, 0, -0.02, 0.445, '#e8b64a');
  k.box(t, 0.5, 0.14, 0.3, -0.22, 0.05, 0, '#9ec9e2', { r: 0.05 });
  k.needs(k.spot(t, 0.32, 0.13, 0.04, R, 'dentro da arca aos pés da cama', IN), lid);
  k.solid(t, 1.12, 0.46);
  // Cesto de brinquedos, com bolas a fazer de isco
  const y = k.at(4.55, 3.0);
  k.tub(y, 0.24, 0.2, 0.34, 0, 0, '#efb33f');
  k.ball(y, 0.1, -0.08, 0.15, -0.07, '#2f8f8b'); k.ball(y, 0.09, 0.1, 0.13, -0.08, '#8a5a9a');
  k.box(y, 0.13, 0.13, 0.13, -0.06, 0.12, 0.1, '#6b9c58', { ry: 0.5 });
  k.spot(y, 0.07, 0.15, 0.07, R, 'no cesto dos brinquedos', OPEN);
  k.solid(y, 0.44, 0.44);
  const w = windowAt(k, scene, 0.07, 1.55, E, 1.1);
  curtains(k, w, 1.1, '#e0705f');
  const rug = k.at(2.3, 3.5); k.cyl(rug, 0.75, 0.75, 0.014, 0, 0, 0, '#f7e3cf', { seg: 48 }); k.cyl(rug, 0.55, 0.55, 0.018, 0, 0, 0, '#e58d83', { seg: 48 });
  picture(k, 2, 0.07, N, 0.95, 0.6, 1.4, WHITE, '#33507d', (g, yy) => {
    k.cyl(g, 0.12, 0.12, 0.01, 0.2, yy + 0.34, 0.05, '#fbe3a8', { rx: Math.PI / 2, pick: false });
    k.box(g, 0.84, 0.13, 0.012, 0, yy + 0.05, 0.045, '#2f8f8b', { sharp: true, pick: false });
  });
}

function wc(k, scene) {
  const R = 'wc';
  // Banheira
  const b = k.at(5.5, 1.06, E);
  for (const s of [-1, 1]) { k.box(b, 1.8, 0.56, 0.08, 0, 0, s * 0.35, WHITE, { r: 0.035 }); k.box(b, 0.08, 0.56, 0.7, s * 0.86, 0, 0, WHITE, { r: 0.035 }); }
  k.box(b, 1.7, 0.1, 0.66, 0, 0.02, 0, '#e8f4f4');
  k.cyl(b, 0.016, 0.016, 1.9, 0, 1.05, 0.38, '#9aa0a8', { rz: Math.PI / 2, seg: 8 });
  const cur = k.mover(b, -0.9, 0, 0.42, { dx: 0, rx: 0, sx: 1 }, 'a cortina da banheira', { verbs: ['Abrir', 'Fechar'] });
  cur.userData.mover.open = { dx: 1.02 };
  for (let i = 0; i < 9; i++) k.cyl(cur, 0.055, 0.06, 1.72, 0.05 + i * 0.1, 0.27, 0, i % 2 ? '#f6b8a6' : '#fbe9d8', { seg: 10 });
  for (let i = 0; i < 8; i++) k.cyl(b, 0.055, 0.06, 1.72, 0.14 + i * 0.1, 0.27, 0.34 + 0.02, i % 2 ? '#f6b8a6' : '#fbe9d8', { seg: 10 });
  k.ball(b, 0.06, 0.1, 0.18, -0.18, '#efb33f'); k.ball(b, 0.04, 0.1, 0.27, -0.17, '#efb33f');
  k.needs(k.spot(b, -0.5, 0.2, 0.06, R, 'na banheira, atrás da cortina', BEHIND), cur);
  k.solid(b, 1.8, 0.86, 0, 0.02);
  // Sanita
  const t = k.at(6.72, 0.42);
  k.box(t, 0.42, 0.4, 0.17, 0, 0.4, -0.24, WHITE, { r: 0.04 }); k.box(t, 0.46, 0.04, 0.2, 0, 0.8, -0.24, WHITE);
  k.cyl(t, 0.13, 0.15, 0.2, 0, 0, 0.02, WHITE);
  k.tub(t, 0.21, 0.16, 0.24, 0, 0.06, WHITE, 0.19);
  const lid = k.mover(t, 0, 0.45, -0.13, { rx: -1.5 }, 'a tampa da sanita', { verbs: ['Levantar', 'Baixar'] });
  k.cyl(lid, 0.22, 0.22, 0.035, 0, 0, 0.19, '#f4f4ee'); k.box(lid, 0.3, 0.03, 0.1, 0, 0, 0.03, '#f4f4ee');
  k.needs(k.spot(t, 0, 0.32, 0.06, R, 'dentro da sanita', IN), lid);
  k.solid(t, 0.46, 0.72, 0, -0.01);
  k.cyl(t, 0.05, 0.05, 0.1, 0.42, 0.62, -0.28, WHITE, { rz: Math.PI / 2 });
  // Lavatório
  const v = k.at(8.17, 1.75, W);
  k.carcass(v, 1.2, 0.74, 0.48, 0, 0.08, 0, WHITE, { dividers: [0] });
  const a = k.hinged(v, 0.58, 0.68, -0.3, 0.11, 0.25, '#62b3ad', -1, 'o armário do lavatório');
  const c = k.hinged(v, 0.58, 0.68, 0.3, 0.11, 0.25, '#62b3ad', 1, 'o armário do lavatório');
  k.box(v, 1.26, 0.05, 0.54, 0, 0.82, 0.01, '#f4f4ee'); k.cyl(v, 0.22, 0.17, 0.1, 0, 0.87, 0.02, WHITE);
  k.cyl(v, 0.018, 0.018, 0.22, 0, 0.87, -0.2, '#9aa0a8', { seg: 10 }); k.box(v, 0.03, 0.03, 0.16, 0, 1.07, -0.13, '#9aa0a8');
  k.cyl(v, 0.05, 0.05, 0.24, -0.45, 0.11, -0.05, '#efb33f'); k.cyl(v, 0.045, 0.045, 0.2, -0.34, 0.11, -0.1, '#d9533f'); k.box(v, 0.18, 0.13, 0.2, 0.42, 0.11, -0.08, '#9ec9e2');
  k.needs(k.spot(v, -0.17, 0.2, 0.04, R, 'debaixo do lavatório, do lado esquerdo', IN), a);
  k.needs(k.spot(v, 0.2, 0.2, 0.0, R, 'debaixo do lavatório, do lado direito', IN), c);
  k.solid(v, 1.24, 0.54);
  // Armário com espelho
  const m = k.at(8.33, 1.75, W);
  k.carcass(m, 0.9, 0.66, 0.2, 0, 1.3, 0, WHITE, { shelves: [0.33] });
  const mir = k.hinged(m, 0.9, 0.64, 0, 1.31, 0.115, '#62b3ad', -1, 'o armário do espelho', { panel: '#dff1f7' });
  k.cyl(m, 0.03, 0.03, 0.12, -0.28, 1.33, 0, '#8a5a9a'); k.cyl(m, 0.035, 0.035, 0.15, -0.18, 1.33, 0, '#efb33f'); k.box(m, 0.1, 0.16, 0.08, 0.3, 1.65, 0, '#d9533f');
  k.needs(k.spot(m, 0.16, 1.415, 0, R, 'no armário do espelho', IN), mir);
  // Máquina de lavar
  const q = k.at(8.13, 3.15, W);
  k.carcass(q, 0.62, 0.86, 0.58, 0, 0, 0, '#f4f4ee');
  for (const s of [-1, 1]) k.box(q, 0.12, 0.84, 0.03, s * 0.24, 0.01, 0.28, '#f4f4ee', { sharp: true });
  k.box(q, 0.6, 0.22, 0.03, 0, 0.63, 0.28, '#f4f4ee', { sharp: true }); k.box(q, 0.6, 0.2, 0.03, 0, 0.01, 0.28, '#f4f4ee', { sharp: true });
  k.box(q, 0.2, 0.06, 0.01, -0.15, 0.73, 0.3, '#33507d'); k.cyl(q, 0.035, 0.035, 0.03, 0.18, 0.745, 0.3, '#9aa0a8', { rx: Math.PI / 2 });
  k.box(q, 0.38, 0.02, 0.5, 0, 0.2, 0, '#9aa0a8', { sharp: true });
  const dd = k.mover(q, -0.2, 0.42, 0.31, { ry: -1.9 }, 'a máquina de lavar');
  k.cyl(dd, 0.215, 0.215, 0.04, 0.2, -0.02, 0, '#9aa0a8', { rx: Math.PI / 2, seg: 32 });
  k.cyl(dd, 0.15, 0.15, 0.05, 0.2, -0.02, 0.01, '#5f93b5', { rx: Math.PI / 2, seg: 32 });
  k.box(q, 0.16, 0.07, 0.2, 0.1, 0.22, -0.1, '#e0705f', { r: 0.03 });
  k.needs(k.spot(q, -0.03, 0.31, 0.1, R, 'dentro da máquina de lavar', IN), dd);
  k.solid(q, 0.62, 0.64);
  // Cesto da roupa
  const l = k.at(5.42, 3.55);
  k.tub(l, 0.25, 0.21, 0.52, 0, 0, '#d9a566');
  k.box(l, 0.26, 0.16, 0.24, -0.02, 0.14, -0.04, '#9ec9e2', { r: 0.06 });
  const ll = k.mover(l, 0, 0.53, 0, { dx: 0.24, dz: 0.34, dy: -0.27, rx: 1.15 }, 'o cesto da roupa', { verbs: ['Destapar', 'Tapar'] });
  k.cyl(ll, 0.27, 0.27, 0.035, 0, 0, 0, '#c98f52'); k.ball(ll, 0.03, 0, 0.05, 0, DARK);
  k.needs(k.spot(l, 0.03, 0.385, 0.03, R, 'no cesto da roupa suja', IN), ll);
  k.solid(l, 0.5, 0.5);
  // Estante das toalhas
  const s = k.at(7.68, 0.26);
  k.carcass(s, 0.56, 1.5, 0.36, 0, 0, 0, OAK, { shelves: [0.38, 0.76, 1.14] });
  ['#e0705f', '#fbe9d8', '#62b3ad', '#efb33f'].forEach((col, i) => {
    k.box(s, 0.3, 0.09, 0.25, i % 2 ? 0.08 : -0.08, 0.05 + i * 0.38, 0, col, { r: 0.04 });
    k.box(s, 0.28, 0.09, 0.24, i % 2 ? 0.08 : -0.08, 0.14 + i * 0.38, 0, i % 2 ? '#62b3ad' : '#fbe9d8', { r: 0.04 });
  });
  k.spot(s, -0.165, 0.49, -0.02, R, 'na estante das toalhas', OPEN);
  k.solid(s, 0.56, 0.4);
  const w = windowAt(k, scene, 6.72, 0.07, N, 0.8, 0.6, 1.5);
  k.box(w, 0.01, 0.01, 0.01, 0, 1.5, 0.02, WHITE);
  const rug = k.at(7.05, 2.2); k.box(rug, 0.85, 0.02, 0.6, 0, 0, 0, '#f6b8a6', { r: 0.009 });
}

function escritorio(k, scene) {
  const R = 'escritorio';
  // Secretária
  const d = k.at(11.4, 0.45);
  k.box(d, 1.7, 0.05, 0.72, 0, 0.72, 0, OAK);
  k.box(d, 0.05, 0.72, 0.64, -0.8, 0, 0, OAK);
  k.box(d, 1.6, 0.4, 0.03, 0, 0.3, -0.3, OAK);
  k.carcass(d, 0.46, 0.7, 0.62, 0.6, 0.01, 0, OAK);
  const at = ['de baixo', 'do meio', 'de cima'];
  for (let i = 0; i < 3; i++) {
    const g = k.drawer(d, 0.41, 0.2, 0.52, 0.6, 0.05 + i * 0.215, 0.315, '#e3b67c', 'a gaveta da secretária');
    k.box(g, 0.26, 0.02, 0.2, 0, 0.028, -0.36, WHITE);
    if (i !== 1) k.spot(g, 0.06, 0.115, -0.2, R, `na gaveta ${at[i]} da secretária`, IN);
  }
  k.box(d, 0.62, 0.38, 0.03, -0.15, 0.87, -0.2, '#26324a'); k.box(d, 0.57, 0.33, 0.012, -0.15, 0.895, -0.182, '#7cc4ea'); k.box(d, 0.08, 0.12, 0.05, -0.15, 0.77, -0.21, '#26324a'); k.box(d, 0.24, 0.02, 0.16, -0.15, 0.77, -0.19, '#26324a');
  k.box(d, 0.42, 0.02, 0.14, -0.15, 0.77, 0.1, WHITE); k.cyl(d, 0.04, 0.035, 0.1, 0.5, 0.77, 0.08, BRICK);
  k.solid(d, 1.7, 0.72);
  k.spot(d, -0.5, 0.085, -0.15, R, 'no chão, debaixo da secretária', BEHIND);
  const ch = k.at(11.2, 1.22, S);
  const seat = k.mover(ch, 0, 0, 0, { ry: 1.2 }, 'a cadeira', { verbs: ['Rodar', 'Rodar'] });
  k.cyl(seat, 0.025, 0.025, 0.36, 0, 0.08, 0, '#26324a'); k.box(seat, 0.44, 0.08, 0.42, 0, 0.42, 0, BRICK, { r: 0.035 }); k.box(seat, 0.4, 0.46, 0.06, 0, 0.56, -0.2, BRICK, { r: 0.03 });
  for (let i = 0; i < 5; i++) k.box(seat, 0.04, 0.04, 0.26, Math.sin(i * 1.257) * 0.12, 0.05, Math.cos(i * 1.257) * 0.12, '#26324a', { ry: i * 1.257 });
  k.solid(ch, 0.42, 0.42);
  // Cesto dos papéis
  const p = k.at(10.28, 0.34);
  k.tub(p, 0.17, 0.13, 0.32, 0, 0, '#5f6b7c');
  [[-0.05, 0.08, -0.05], [0.06, 0.1, -0.06], [-0.07, 0.16, 0.05]].forEach(([x, y, z]) => k.ball(p, 0.06, x, y, z, WHITE, { s: [1, 0.8, 0.9] }));
  k.spot(p, 0.04, 0.17, 0.03, R, 'no cesto dos papéis', OPEN);
  k.solid(p, 0.32, 0.32);
  // Estante de livros
  const s = k.at(13.74, 1.5, W);
  k.carcass(s, 2.2, 2.1, 0.36, 0, 0, 0, DARK, { shelves: [0.42, 0.84, 1.26, 1.68], dividers: [0] });
  for (let j = 0; j < 5; j++) for (const q of [-1, 1]) {
    const y = j ? j * 0.42 + 0.022 : 0.03, x0 = q < 0 ? -1.06 : 0.02;
    const special = (j === 1 && q < 0) || (j === 2 && q > 0) || (j === 3 && q < 0);
    if (special) {
      books(k, s, x0 + 0.01, x0 + 0.52, y, 0.03, j * 9 + q);
      const m = k.mover(s, x0 + 0.53, y, 0.06, { dz: 0.26, rx: 0.12 }, 'os livros', { verbs: ['Puxar', 'Empurrar'] });
      books(k, m, 0, 0.44, 0, 0, j * 5 + 3, 0.29);
      k.needs(k.spot(s, x0 + 0.76, y + 0.09, -0.08, R, `atrás dos livros da estante, na ${['', 'segunda', 'terceira', 'quarta'][j]} prateleira`, BEHIND), m);
      m.userData.mover.open = { dz: 0.3, dx: -0.3, ry: 0.35 };
    } else if ((j + q) % 2 === 0) { books(k, s, x0 + 0.01, x0 + 0.62, y, 0.03, j * 7 + q + 3); k.cyl(s, 0.07, 0.05, 0.18, x0 + 0.82, y, 0.03, '#4fb0aa'); }
    else books(k, s, x0 + 0.01, x0 + 1.0, y, 0.03, j * 11 + q + 4);
  }
  k.solid(s, 2.2, 0.38);
  // Arquivador
  const f = k.at(8.84, 2.0, E);
  k.carcass(f, 0.5, 1.14, 0.5, 0, 0, 0, '#6d7f92');
  for (let i = 0; i < 3; i++) {
    const g = k.drawer(f, 0.45, 0.35, 0.44, 0, 0.04 + i * 0.365, 0.255, '#8ba0b5', 'a gaveta do arquivador', '#e9eef2');
    for (let n = 0; n < 4; n++) k.box(g, 0.34, 0.2, 0.012, 0, 0.03, -0.42 + n * 0.03, n % 2 ? '#efd9a0' : '#e3b67c', { sharp: true });
    if (i !== 1) k.spot(g, -0.05, 0.115, -0.17, R, `na gaveta ${at[i]} do arquivador`, IN);
  }
  k.solid(f, 0.5, 0.54);
  k.tub(f, 0.08, 0.07, 0.12, 0, 0, '#f4f0e4', 1.14); k.ball(f, 0.1, 0, 1.34, 0, '#5cab63', { s: [1, 1.1, 1] });
  // Globo que abre ao meio
  const g = k.at(13.5, 3.35);
  for (let i = 0; i < 3; i++) k.box(g, 0.04, 0.5, 0.04, Math.sin(i * 2.09) * 0.16, 0, Math.cos(i * 2.09) * 0.16, DARK);
  k.cyl(g, 0.3, 0.3, 0.03, 0, 0.72, 0, OAK, { open: true });
  const half = (grp, y, up) => {
    const geoR = 0.27, rings = 5;
    for (let i = 0; i < rings; i++) {
      const a0 = (i / rings) * (Math.PI / 2), a1 = ((i + 1) / rings) * (Math.PI / 2);
      const r0 = Math.cos(a0) * geoR, r1 = Math.max(0.01, Math.cos(a1) * geoR), y0 = Math.sin(a0) * geoR, h = Math.sin(a1) * geoR - y0;
      for (let n = 0; n < 16; n++) {
        const t = (n / 16) * Math.PI * 2, r = (r0 + r1) / 2;
        const land = (n * 7 + i * 5) % 6 < 2;
        k.box(grp, (2 * Math.PI * Math.max(r0, 0.05)) / 16 + 0.01, h + 0.012, 0.022, grp.userData.cx + Math.sin(t) * r, up ? y + y0 : y - y0 - h, grp.userData.cz + Math.cos(t) * r, land ? '#7ea063' : '#3f86b5', { ry: t, r: 0.006 });
      }
    }
  };
  g.userData.cx = g.userData.cz = 0; half(g, 0.73, false);
  const top = k.mover(g, 0, 0.74, -0.27, { rx: -1.5 }, 'o globo');
  top.userData.cx = 0; top.userData.cz = 0.27; half(top, 0, true);
  k.needs(k.spot(g, 0, 0.6, 0.02, R, 'dentro do globo', IN), top);
  k.solid(g, 0.56, 0.56);
  // Quadro com cofre
  const c = k.at(8.57, 3.45, E);
  k.carcass(c, 0.44, 0.44, 0.2, 0, 1.15, 0.1, '#5f6b7c');
  const pic = k.hinged(c, 0.66, 0.56, 0, 1.09, 0.215, '#e8b64a', -1, 'o quadro', { panel: '#f6ead2', verbs: ['Afastar', 'Endireitar'], knobY: -9 });
  k.cyl(pic, 0.09, 0.09, 0.012, 0.28, 1.0 - 0.72, 0.022, '#d9533f', { rx: Math.PI / 2 });
  k.needs(k.spot(c, 0, 1.27, 0.1, R, 'no cofre atrás do quadro', BEHIND), pic);
  // Caixas
  const x = k.at(12.6, 4.1, S);
  for (const q of [-1, 1]) { k.box(x, 0.6, 0.4, 0.02, 0, 0, q * 0.22, '#d2a56b'); k.box(x, 0.02, 0.4, 0.44, q * 0.29, 0, 0, '#d2a56b'); }
  k.box(x, 0.58, 0.02, 0.44, 0, 0, 0, '#d2a56b');
  const cl = k.mover(x, 0, 0.4, -0.22, { rx: -1.7 }, 'a caixa de cartão');
  k.box(cl, 0.62, 0.02, 0.46, 0, 0, 0.225, '#c39255'); k.box(cl, 0.08, 0.022, 0.46, 0, 0.001, 0.225, '#efd9a0');
  k.box(x, 0.24, 0.16, 0.3, -0.14, 0.02, 0, '#9ec9e2');
  k.needs(k.spot(x, 0.13, 0.1, 0, R, 'dentro da caixa de cartão', IN), cl);
  k.solid(x, 0.62, 0.48);
  // Poltrona
  const a = k.at(9.15, 0.72, E * 0.5);
  k.box(a, 0.78, 0.3, 0.72, 0, 0.08, 0, NAVY, { r: 0.06 }); k.box(a, 0.78, 0.6, 0.18, 0, 0.3, -0.3, NAVY, { r: 0.08 });
  for (const q of [-1, 1]) k.box(a, 0.15, 0.3, 0.7, q * 0.34, 0.3, 0.02, NAVY, { r: 0.06 });
  const cu = k.mover(a, 0, 0.38, 0.04, { dy: 0.2, rx: -0.9, dz: -0.08 }, 'a almofada da poltrona', { verbs: ['Levantar', 'Pousar'] });
  k.box(cu, 0.5, 0.16, 0.5, 0, 0.1, 0.02, '#efb33f', { r: 0.06 });
  k.needs(k.spot(a, 0, 0.455, 0.2, R, 'debaixo da almofada da poltrona', BEHIND), cu);
  k.colliders.push({ x0: 8.72, x1: 9.6, z0: 0.3, z1: 1.16 });
  curtains(k, windowAt(k, scene, 11.4, 0.07, N, 1.6, 1.0, 1.35), 1.6, '#7ea063');
  const rug = k.at(11.2, 2.7); k.box(rug, 2.2, 0.016, 1.4, 0, 0, 0, '#33507d', { r: 0.007 }); k.box(rug, 1.9, 0.02, 1.1, 0, 0, 0, '#efd9a0', { r: 0.009 });
}

function corredor(k, scene) {
  const R = 'corredor';
  const c = k.at(13.72, 5.35, W);
  k.carcass(c, 0.95, 0.26, 0.38, 0, 0.56, 0, TEAL, { dividers: [0] });
  for (const q of [-1, 1]) for (const z of [-0.15, 0.15]) k.box(c, 0.05, 0.56, 0.05, q * 0.44, 0, z, TEAL);
  for (const q of [-1, 1]) {
    const d = k.drawer(c, 0.44, 0.21, 0.32, q * 0.23, 0.585, 0.195, '#4fb0aa', 'a gaveta da consola');
    k.spot(d, 0.05 * q, 0.115, -0.14, R, `na gaveta ${q < 0 ? 'esquerda' : 'direita'} da consola do corredor`, IN);
  }
  k.cyl(c, 0.07, 0.05, 0.2, 0.3, 0.82, 0, BRICK); for (let i = 0; i < 5; i++) k.ball(c, 0.05, 0.3 + Math.sin(i * 1.3) * 0.07, 1.12 + (i % 2) * 0.07, Math.cos(i * 1.3) * 0.07, i % 2 ? '#efb33f' : '#e58d83');
  k.solid(c, 0.95, 0.42);
  picture(k, 13.93, 5.35, W, 0.55, 0.7, 1.35, '#e8b64a', '#dff1f7', (g, y) => k.ball(g, 0.14, 0, y + 0.3, 0.04, '#33507d', { s: [1, 1, 0.1], pick: false }));
  // Banco com arrumação
  const b = k.at(0.34, 5.42, E);
  for (const q of [-1, 1]) { k.box(b, 1.0, 0.4, 0.03, 0, 0.02, q * 0.2, OAK); k.box(b, 0.03, 0.4, 0.4, q * 0.485, 0.02, 0, OAK); }
  k.box(b, 1, 0.02, 0.4, 0, 0.02, 0, OAK);
  const l = k.mover(b, 0, 0.42, -0.2, { rx: -1.3 }, 'o banco', { verbs: ['Abrir', 'Fechar'] });
  k.box(l, 1.04, 0.1, 0.46, 0, 0, 0.21, '#e0705f', { r: 0.045 });
  k.box(b, 0.26, 0.12, 0.13, 0.28, 0.04, 0.08, '#26324a', { r: 0.04 }); k.box(b, 0.26, 0.12, 0.13, 0.28, 0.04, -0.08, '#26324a', { r: 0.04 });
  k.needs(k.spot(b, -0.2, 0.125, 0, R, 'dentro do banco do corredor', IN), l);
  k.solid(b, 1.04, 0.46);
  // Cabide com casacos
  const h = k.at(1.7, 4.57);
  k.box(h, 1.3, 0.1, 0.03, 0, 1.68, 0.03, DARK);
  const coats = ['#efb33f', '#33507d', '#d9533f'];
  k.box(h, 0.5, 0.03, 0.2, 0, 0.62, 0.13, OAK);
  coats.forEach((col, i) => {
    const m = k.mover(h, -0.42 + i * 0.42, 1.68, 0.14, i === 1 ? { dx: 0.3, rz: 0.25, dz: 0.06 } : { rz: i ? 0.22 : -0.22 }, 'o casaco', { verbs: ['Afastar', 'Largar'] });
    k.box(m, 0.36, 1.02, 0.1, 0, -1.02, 0.07, col, { r: 0.045 }); k.box(m, 0.02, 0.9, 0.11, 0, -0.95, 0.07, WHITE, { r: 0.005 });
    if (i === 1) k.needs(k.spot(h, -0.03, 0.73, 0.13, R, 'atrás do casaco pendurado', BEHIND), m);
  });
  // Bengaleiro
  const u = k.at(0.32, 4.76);
  k.tub(u, 0.13, 0.12, 0.42, 0, 0, '#5f93b5');
  k.cyl(u, 0.02, 0.02, 0.8, -0.06, 0.03, -0.05, '#d9533f', { seg: 8, rz: 0.08 });
  k.spot(u, 0.02, 0.3, 0.02, R, 'no suporte dos guarda-chuvas', OPEN);
  k.solid(u, 0.28, 0.28);
  k.cyl(u, 0.1, 0.1, 0.02, 0.02, 0.2, 0.02, '#5f93b5');
  for (const x of [3.2, 7, 11]) { const r = k.at(x, 5.35); k.box(r, 2.2, 0.014, 0.75, 0, 0, 0, BRICK, { r: 0.006 }); k.box(r, 2.0, 0.018, 0.55, 0, 0, 0, '#efd9a0', { r: 0.008 }); }
  picture(k, 8.65, 4.57, N, 0.5, 0.65, 1.3, WHITE, '#f6b8a6', (g, y) => k.box(g, 0.16, 0.3, 0.01, 0, y + 0.16, 0.046, TEAL, { pick: false }));
  picture(k, 6.5, 6.13, S, 1.0, 0.6, 1.35, DARK, '#9ec9e2', (g, y) => k.box(g, 0.9, 0.2, 0.01, 0, y + 0.05, 0.046, '#6b9c58', { pick: false }));
}

function sala(k, scene) {
  const R = 'sala';
  // Móvel da televisão
  const t = k.at(0.34, 8.85, E);
  k.carcass(t, 2.0, 0.5, 0.46, 0, 0.06, 0, DARK, { dividers: [-0.33, 0.33] });
  for (const q of [-1, 1]) {
    const d = k.hinged(t, 0.64, 0.45, q * 0.66, 0.085, 0.245, OAK, q, 'o móvel da televisão');
    k.box(t, 0.2, 0.14, 0.28, q * 0.84, 0.09, -0.02, q < 0 ? '#9ec9e2' : '#efb33f');
    k.needs(k.spot(t, q * 0.56, 0.175, 0.02, R, `no móvel da televisão, do lado ${q < 0 ? 'esquerdo' : 'direito'}`, IN), d);
  }
  k.box(t, 0.5, 0.08, 0.3, 0, 0.1, 0, '#26324a');
  k.box(t, 1.5, 0.86, 0.05, 0, 0.66, -0.08, '#1d2433'); k.box(t, 1.42, 0.78, 0.01, 0, 0.7, -0.052, '#3c5b8c'); k.box(t, 0.5, 0.03, 0.24, 0, 0.56, -0.05, '#1d2433');
  k.solid(t, 2.0, 0.5);
  // Sofá
  const s = k.at(3.85, 8.85, W);
  k.box(s, 2.3, 0.28, 0.9, 0, 0.1, 0, TEAL, { r: 0.05 }); k.box(s, 2.3, 0.72, 0.24, 0, 0.12, -0.36, TEAL, { r: 0.09 });
  for (const q of [-1, 1]) k.box(s, 0.22, 0.5, 0.88, q * 1.05, 0.1, 0.02, TEAL, { r: 0.08 });
  for (const q of [-1, 1]) k.box(s, 0.92, 0.16, 0.64, q * 0.47, 0.36, 0.1, '#4fb0aa', { r: 0.06 });
  [['#efb33f', -0.62], ['#e0705f', 0.6]].forEach(([c, x], i) => {
    const m = k.mover(s, x, 0.52, 0.06, { dx: i ? -0.46 : 0.46, dz: 0.06, rz: i ? 0.2 : -0.2 }, 'a almofada do sofá', { verbs: ['Afastar', 'Arrumar'] });
    k.box(m, 0.46, 0.44, 0.15, 0, 0, 0, c, { r: 0.07, rx: -0.15 });
    k.needs(k.spot(s, x, 0.605, -0.13, R, `atrás da almofada ${i ? 'vermelha' : 'amarela'} do sofá`, BEHIND), m);
  });
  k.spot(s, 0.7, 0.085, -0.59, R, 'no chão, atrás do sofá', BEHIND);
  k.solid(s, 2.3, 0.94, 0, -0.01);
  // Mesa de centro
  const c = k.at(2.3, 8.85, E);
  k.box(c, 1.05, 0.04, 0.58, 0, 0.4, 0, OAK); k.carcass(c, 0.95, 0.2, 0.5, 0, 0.2, 0, OAK);
  for (const q of [-1, 1]) for (const z of [-0.22, 0.22]) k.box(c, 0.05, 0.22, 0.05, q * 0.45, 0, z, DARK);
  const cd = k.drawer(c, 0.9, 0.18, 0.42, 0, 0.212, 0.26, '#e3b67c', 'a gaveta da mesa de centro');
  k.box(cd, 0.22, 0.03, 0.28, -0.22, 0.028, -0.2, '#d9533f'); k.spot(cd, 0.2, 0.11, -0.2, R, 'na gaveta da mesa de centro', IN);
  k.box(c, 0.28, 0.03, 0.2, -0.2, 0.44, 0.02, '#d9533f'); k.box(c, 0.26, 0.03, 0.19, -0.2, 0.47, 0.02, '#f4e7cb', { ry: 0.2 }); k.cyl(c, 0.05, 0.04, 0.09, 0.26, 0.44, 0.05, WHITE);
  k.solid(c, 1.05, 0.58);
  // Lareira
  const f = k.at(2.3, 11.22, S);
  for (const q of [-1, 1]) k.box(f, 0.3, 1.0, 0.42, q * 0.6, 0, 0, BRICK);
  k.box(f, 1.5, 0.3, 0.42, 0, 0.8, 0, BRICK); k.box(f, 0.9, 1.5, 0.3, 0, 1.1, -0.05, BRICK); k.box(f, 1.7, 0.08, 0.52, 0, 1.08, 0.03, DARK);
  k.box(f, 0.92, 0.82, 0.02, 0, 0, -0.17, '#3a2e2b', { sharp: true }); k.box(f, 0.92, 0.04, 0.42, 0, 0, 0, '#3a2e2b', { sharp: true });
  [[-0.1, 0.05, 0.08], [0.1, 0.05, -0.04], [0, 0.15, 0.04]].forEach(([x, y, z], i) => k.cyl(f, 0.055, 0.055, 0.56, x * 0.6, y - 0.22, z, i === 2 ? '#8b5a34' : '#6d4427', { rz: Math.PI / 2, seg: 10 }));
  k.spot(f, 0.33, 0.13, -0.08, R, 'na lareira, ao lado da lenha', OPEN);
  k.cyl(f, 0.05, 0.07, 0.24, -0.6, 1.16, 0.03, '#62b3ad'); k.box(f, 0.24, 0.3, 0.03, 0.5, 1.16, 0, '#e8b64a');
  k.solid(f, 1.5, 0.46);
  // Piano
  const p = k.at(5.6, 11.13, S);
  for (const q of [-1, 1]) k.box(p, 0.06, 1.16, 0.56, q * 0.72, 0, 0, '#3b2a2a');
  k.box(p, 1.4, 1.14, 0.04, 0, 0, -0.24, '#3b2a2a', { sharp: true }); k.box(p, 1.4, 1.14, 0.04, 0, 0, 0.03, '#4a3434', { sharp: true });
  k.box(p, 1.4, 0.05, 0.26, 0, 0.84, -0.1, '#3b2a2a', { sharp: true });
  k.box(p, 1.4, 0.07, 0.24, 0, 0.64, 0.16, '#3b2a2a'); k.box(p, 1.34, 0.03, 0.15, 0, 0.71, 0.19, WHITE, { r: 0.005 });
  for (let i = 0; i < 18; i++) if (i % 7 !== 2 && i % 7 !== 6) k.box(p, 0.03, 0.02, 0.09, -0.62 + i * 0.073, 0.735, 0.16, '#1d2433', { r: 0.004, pick: false });
  const pl = k.mover(p, 0, 1.16, -0.26, { rx: -1.35 }, 'a tampa do piano', { verbs: ['Levantar', 'Baixar'] });
  k.box(pl, 1.5, 0.035, 0.33, 0, 0, 0.155, '#3b2a2a');
  k.needs(k.spot(p, 0.34, 0.985, -0.1, R, 'dentro do piano', IN), pl);
  k.solid(p, 1.5, 0.58);
  const ben = k.at(5.6, 10.42); k.box(ben, 0.7, 0.08, 0.32, 0, 0.42, 0, BRICK, { r: 0.035 }); for (const q of [-1, 1]) k.box(ben, 0.06, 0.42, 0.28, q * 0.28, 0, 0, '#3b2a2a'); k.solid(ben, 0.7, 0.32);
  // Aparador
  const a = k.at(6.55, 6.52);
  k.carcass(a, 1.6, 0.8, 0.44, 0, 0.08, 0, OAK, { dividers: [0], shelves: [0.4] });
  for (const q of [-1, 1]) {
    const d = k.hinged(a, 0.78, 0.74, q * 0.4, 0.11, 0.23, '#efb33f', q, 'o aparador', { panel: '#f6cf78' });
    k.cyl(a, 0.09, 0.05, 0.08, q * 0.56, 0.5, 0, '#9ec9e2'); k.box(a, 0.24, 0.16, 0.24, q * 0.58, 0.11, 0, '#c65a3f');
    k.needs(k.spot(a, q * 0.28, q < 0 ? 0.2 : 0.585, 0.03, R, `no aparador, do lado ${q < 0 ? 'esquerdo' : 'direito'}`, IN), d);
  }
  k.cyl(a, 0.1, 0.07, 0.24, 0.5, 0.88, 0, TEAL); k.box(a, 0.3, 0.22, 0.2, -0.45, 0.88, 0, BRICK); k.cyl(a, 0.07, 0.07, 0.01, -0.45, 0.94, 0.1, '#f6ead2', { rx: Math.PI / 2 });
  k.solid(a, 1.6, 0.48);
  // Relógio de pé
  const r = k.at(1.9, 6.47);
  k.carcass(r, 0.48, 1.5, 0.3, 0, 0, 0, DARK); k.box(r, 0.56, 0.48, 0.34, 0, 1.5, 0, DARK, { r: 0.05 });
  k.cyl(r, 0.19, 0.19, 0.02, 0, 1.73, 0.175, WHITE, { rx: Math.PI / 2, seg: 32 }); k.box(r, 0.02, 0.14, 0.01, 0, 1.74, 0.19, '#1d2433', { pick: false }); k.box(r, 0.1, 0.02, 0.01, 0.045, 1.735, 0.19, '#1d2433', { pick: false });
  const rd = k.hinged(r, 0.44, 1.44, 0, 0.03, 0.16, '#9a6238', -1, 'o relógio', { panel: '#e8cf9a' });
  k.cyl(r, 0.01, 0.01, 0.8, 0, 0.6, 0, '#e8b64a', { seg: 8 }); k.cyl(r, 0.08, 0.08, 0.02, 0, 0.58, 0, '#e8b64a', { rx: Math.PI / 2 });
  k.needs(k.spot(r, 0.05, 0.115, 0.02, R, 'dentro do relógio de pé', IN), rd);
  k.solid(r, 0.5, 0.34);
  // Pufe com tampa
  const o = k.at(0.75, 7.2);
  k.tub(o, 0.28, 0.27, 0.34, 0, 0, '#e0705f'); k.box(o, 0.24, 0.1, 0.2, -0.08, 0.03, -0.06, '#f6ead2', { r: 0.04 });
  const ol = k.mover(o, 0, 0.35, 0, { dx: 0.4, dz: 0.1, dy: -0.13, rz: -1.2 }, 'o pufe', { verbs: ['Destapar', 'Tapar'] });
  k.cyl(ol, 0.3, 0.3, 0.09, 0, 0, 0, '#f6b8a6');
  k.needs(k.spot(o, 0.08, 0.11, 0.1, R, 'dentro do pufe', IN), ol);
  k.solid(o, 0.56, 0.56);
  plant(k, 0.42, 11.05, BRICK, R, 'no vaso da planta grande');
  plant(k, 7.55, 11.05, NAVY);
  const lamp = k.at(4.1, 7.3); k.cyl(lamp, 0.14, 0.16, 0.03, 0, 0, 0, DARK); k.cyl(lamp, 0.016, 0.016, 1.5, 0, 0.03, 0, DARK, { seg: 8 }); k.cyl(lamp, 0.13, 0.22, 0.28, 0, 1.45, 0, '#fff0c2'); k.solid(lamp, 0.24, 0.24);
  const rug = k.at(2.3, 8.85); k.box(rug, 2.3, 0.016, 2.7, 0, 0, 0, '#f6ead2', { r: 0.007 }); k.box(rug, 2.0, 0.02, 2.4, 0, 0, 0, '#e58d83', { r: 0.009 }); k.box(rug, 1.6, 0.024, 2.0, 0, 0, 0, '#f6ead2', { r: 0.011 });
  curtains(k, windowAt(k, scene, 4.05, 11.43, S, 1.1), 1.1, '#c65a3f');
  picture(k, 7.93, 8.0, W, 1.1, 0.75, 1.15, DARK, '#f6b8a6', (g, y) => { k.ball(g, 0.13, 0.2, y + 0.42, 0.04, '#d9533f', { s: [1, 1, 0.1], pick: false }); k.box(g, 1.0, 0.22, 0.01, 0, y + 0.05, 0.046, NAVY, { pick: false }); });
}

function cozinha(k, scene) {
  const R = 'cozinha', FR = '#f7f3e8', CAB = '#e98d6b', TOP = '#fbf7ee';
  // Bancada a sul, com módulos virados a norte (x do móvel cresce para oeste)
  const b = k.at(11.85, 11.1, S);
  const X = (i) => 1.4 - i * 0.7; // i = 0 é o módulo mais a oeste
  for (let i = 0; i < 5; i++) k.carcass(b, 0.7, 0.8, 0.58, X(i), 0.07, 0, FR);
  k.box(b, 3.54, 0.045, 0.64, 0, 0.87, 0.01, TOP); k.box(b, 3.5, 0.07, 0.5, 0, 0, -0.02, '#26324a', { sharp: true });
  k.box(b, 3.5, 0.5, 0.015, 0, 0.915, -0.3, '#dff1f7', { sharp: true });
  for (let j = 0; j < 3; j++) {
    const d = k.drawer(b, 0.65, 0.24, 0.5, X(0), 0.1 + j * 0.255, 0.3, CAB, 'a gaveta da cozinha');
    if (j === 2) for (let n = 0; n < 4; n++) k.box(d, 0.02, 0.012, 0.28, -0.25 + n * 0.07, 0.028, -0.26, '#9aa0a8', { r: 0.004 });
    else k.box(d, 0.2, 0.07, 0.26, -0.18, 0.028, -0.3, j ? '#9ec9e2' : '#efb33f');
    if (j !== 1) k.spot(d, 0.14, 0.115, -0.22, R, `na gaveta ${j ? 'de cima' : 'de baixo'} da cozinha`, IN);
  }
  const sink = k.hinged(b, 0.66, 0.74, X(1), 0.1, 0.3, CAB, -1, 'o armário do lava-loiça');
  k.cyl(b, 0.05, 0.05, 0.26, X(1) + 0.2, 0.1, -0.1, '#6b9c58'); k.cyl(b, 0.04, 0.05, 0.24, X(1) + 0.08, 0.1, -0.14, '#efb33f');
  k.needs(k.spot(b, X(1) - 0.12, 0.185, 0.06, R, 'debaixo do lava-loiça', IN), sink);
  k.box(b, 0.5, 0.012, 0.38, X(1), 0.912, 0.02, '#8d979f'); k.cyl(b, 0.018, 0.018, 0.28, X(1), 0.91, -0.22, '#9aa0a8', { seg: 10 }); k.box(b, 0.03, 0.03, 0.2, X(1), 1.17, -0.13, '#9aa0a8');
  const flap = (i, color, name) => { const m = k.mover(b, X(i), 0.1, 0.3, { rx: 1.45 }, name); k.box(m, 0.66, 0.74, 0.035, 0, 0, 0, color); k.box(m, 0.5, 0.025, 0.04, 0, 0.64, 0.03, '#9aa0a8'); return m; };
  const oven = flap(2, '#3b4556', 'o forno'); k.box(oven, 0.5, 0.4, 0.01, 0, 0.14, 0.018, '#6f8aa3');
  k.box(b, 0.62, 0.015, 0.5, X(2), 0.38, 0, '#9aa0a8', { sharp: true });
  k.needs(k.spot(b, X(2) + 0.12, 0.475, 0.08, R, 'dentro do forno', IN), oven);
  const dish = flap(3, '#cfd6dc', 'a máquina da loiça');
  k.box(b, 0.62, 0.015, 0.5, X(3), 0.18, 0, '#9ec9e2', { sharp: true }); for (let n = 0; n < 4; n++) k.cyl(b, 0.11, 0.11, 0.012, X(3) - 0.22 + n * 0.05, 0.3, -0.1, WHITE, { rz: Math.PI / 2 - 0.1 });
  k.needs(k.spot(b, X(3) + 0.13, 0.275, 0.06, R, 'dentro da máquina da loiça', IN), dish);
  const cup = k.hinged(b, 0.66, 0.74, X(4), 0.1, 0.3, CAB, 1, 'o armário dos tachos');
  k.cyl(b, 0.14, 0.13, 0.15, X(4) + 0.14, 0.1, -0.08, '#d9533f'); k.cyl(b, 0.1, 0.1, 0.12, X(4) + 0.12, 0.25, -0.08, '#8d979f');
  k.needs(k.spot(b, X(4) - 0.16, 0.185, 0.02, R, 'no armário dos tachos', IN), cup);
  // Placa, panela, micro-ondas, caixa do pão
  k.box(b, 0.58, 0.012, 0.48, X(2), 0.913, 0.02, '#26324a');
  k.tub(b, 0.14, 0.135, 0.17, X(2) + 0.12, 0.04, '#d9533f', 0.926);
  const pl = k.mover(b, X(2) + 0.12, 1.1, 0.04, { dx: -0.3, dy: -0.16, dz: 0.06 }, 'a panela', { verbs: ['Destapar', 'Tapar'] });
  k.cyl(pl, 0.15, 0.15, 0.022, 0, 0, 0, '#b8422f'); k.ball(pl, 0.024, 0, 0.04, 0, '#26324a');
  k.needs(k.spot(b, X(2) + 0.12, 1.03, 0.04, R, 'dentro da panela', IN), pl);
  k.carcass(b, 0.54, 0.31, 0.36, X(4) + 0.02, 0.915, -0.08, '#cfd6dc');
  const mw = k.hinged(b, 0.5, 0.28, X(4) + 0.02, 0.93, 0.115, '#3b4556', -1, 'o micro-ondas');
  k.needs(k.spot(b, X(4) + 0.02, 1.03, -0.06, R, 'dentro do micro-ondas', IN), mw);
  k.carcass(b, 0.46, 0.03, 0.26, X(0), 0.915, -0.08, OAK); k.box(b, 0.46, 0.22, 0.02, X(0), 0.94, -0.2, OAK); for (const q of [-1, 1]) k.box(b, 0.02, 0.22, 0.26, X(0) + q * 0.22, 0.94, -0.08, OAK);
  const br = k.mover(b, X(0), 1.15, -0.2, { rx: -1.3 }, 'a caixa do pão'); k.box(br, 0.46, 0.02, 0.27, 0, 0, 0.13, '#b67a41'); k.box(br, 0.46, 0.2, 0.02, 0, -0.2, 0.26, '#b67a41');
  k.box(b, 0.14, 0.09, 0.16, X(0) - 0.12, 0.945, -0.08, '#d9a566', { r: 0.045 });
  k.needs(k.spot(b, X(0) + 0.07, 1.03, -0.07, R, 'na caixa do pão', IN), br);
  k.solid(b, 3.54, 0.66, 0, 0.02);
  // Armários de cima
  const u = k.at(11.85, 11.24, S);
  [0, 1, 3, 4].forEach((i) => {
    k.carcass(u, 0.7, 0.66, 0.34, X(i), 1.5, 0, FR, { shelves: [0.34] });
    const m = k.hinged(u, 0.68, 0.64, X(i), 1.51, 0.185, CAB, i % 2 ? 1 : -1, 'o armário de cima', { knobY: 0.15 });
    k.cyl(u, 0.06, 0.05, 0.1, X(i) + 0.2, 1.53, 0, i % 2 ? '#62b3ad' : '#efb33f'); k.cyl(u, 0.12, 0.08, 0.05, X(i), 1.86, 0, WHITE);
    if (i !== 1) k.needs(k.spot(u, X(i) - 0.1, 1.615, 0.06, R, `no armário de cima, ${['por cima da caixa do pão', '', '', 'ao lado do exaustor', 'por cima do micro-ondas'][i]}`, IN), m);
  });
  k.box(u, 0.66, 0.1, 0.4, X(2), 1.55, 0.02, '#cfd6dc'); k.box(u, 0.26, 0.9, 0.26, X(2), 1.65, -0.02, '#cfd6dc');
  // Frigorífico
  const f = k.at(13.6, 7.0, W);
  k.carcass(f, 0.72, 1.86, 0.64, 0, 0.02, 0, '#f2b8a0', { shelves: [0.62, 0.98, 1.34], back: WHITE });
  const fl = k.hinged(f, 0.7, 1.28, 0, 0.58, 0.34, '#f2b8a0', 1, 'o frigorífico', { knob: '#cfd6dc' });
  const ff = k.hinged(f, 0.7, 0.53, 0, 0.04, 0.34, '#f2b8a0', 1, 'o congelador', { knob: '#cfd6dc' });
  k.box(f, 0.1, 0.24, 0.1, 0.24, 1.02, 0, WHITE); k.cyl(f, 0.04, 0.05, 0.25, 0.12, 1.02, -0.1, '#6b9c58'); k.box(f, 0.26, 0.09, 0.2, -0.16, 0.66, -0.05, '#efb33f'); k.box(f, 0.3, 0.18, 0.3, 0.14, 0.05, -0.08, '#9ec9e2'); k.ball(f, 0.05, 0.2, 1.43, 0, '#6b9c58'); k.ball(f, 0.05, 0.1, 1.43, 0.05, '#efb33f');
  k.needs(k.spot(f, -0.14, 1.11, 0.1, R, 'dentro do frigorífico', IN), fl);
  k.needs(k.spot(f, -0.17, 0.135, 0.1, R, 'no congelador', IN), ff);
  k.solid(f, 0.72, 0.7);
  // Despensa
  const p = k.at(13.66, 8.0, W);
  k.carcass(p, 0.9, 2.1, 0.52, 0, 0, 0, FR, { shelves: [0.45, 0.9, 1.35, 1.75] });
  const pa = k.hinged(p, 0.44, 2.04, -0.225, 0.03, 0.28, CAB, -1, 'a despensa'), pb = k.hinged(p, 0.44, 2.04, 0.225, 0.03, 0.28, CAB, 1, 'a despensa');
  ['#d9533f', '#efb33f', '#6b9c58', '#33507d', '#62b3ad'].forEach((c, i) => { k.cyl(p, 0.05, 0.05, 0.14, -0.34 + i * 0.16, 1.373, -0.1, c); k.box(p, 0.11, 0.22, 0.07, -0.34 + i * 0.16, 0.923, -0.14, c); });
  k.box(p, 0.3, 0.24, 0.3, 0.22, 0.03, -0.04, OAK); k.cyl(p, 0.07, 0.07, 0.16, 0.05, 0.473, -0.08, WHITE);
  k.needs(k.spot(p, -0.22, 0.56, 0.06, R, 'na despensa, do lado esquerdo', IN), pa);
  k.needs(k.spot(p, 0.2, 1.01, 0.08, R, 'na despensa, à frente dos pacotes', IN), pb);
  k.solid(p, 0.9, 0.56);
  // Balde do lixo
  const l = k.at(13.66, 8.95, W);
  k.tub(l, 0.2, 0.17, 0.48, 0, 0, '#8d979f'); k.cyl(l, 0.17, 0.17, 0.02, 0, 0.26, 0, '#5f6b7c');
  const ll = k.mover(l, 0, 0.49, -0.2, { rx: -1.4 }, 'o balde do lixo'); k.cyl(ll, 0.215, 0.215, 0.035, 0, 0, 0.2, '#5f6b7c');
  k.needs(k.spot(l, 0.02, 0.365, 0.02, R, 'no balde do lixo', IN), ll);
  k.solid(l, 0.4, 0.4);
  // Mesa e cadeiras
  const t = k.at(10.85, 8.5);
  k.box(t, 1.5, 0.05, 0.9, 0, 0.72, 0, OAK, { r: 0.022 }); for (const q of [-1, 1]) for (const z of [-0.36, 0.36]) k.box(t, 0.07, 0.72, 0.07, q * 0.66, 0, z, OAK);
  k.tub(t, 0.24, 0.16, 0.12, 0, 0, '#5f97bd', 0.77);
  [[-0.1, -0.08, '#6b9c58'], [0.1, -0.09, '#efb33f'], [-0.12, 0.08, '#e9a13b'], [0.0, -0.02, '#d9533f']].forEach(([x, z, c], i) => k.ball(t, 0.065, x, i === 3 ? 0.93 : 0.86, z, c));
  k.spot(t, 0.09, 0.87, 0.07, R, 'na fruteira, no meio da fruta', OPEN);
  k.solid(t, 1.5, 0.9);
  [[-0.4, 0.62, S], [0.4, 0.62, S], [-0.4, -0.62, N], [0.4, -0.62, N]].forEach(([x, z, r], i) => {
    const c = k.at(10.85 + x, 8.5 + z, r), col = ['#d9533f', '#efb33f', '#62b3ad', '#33507d'][i];
    k.box(c, 0.4, 0.05, 0.4, 0, 0.44, 0, col); k.box(c, 0.4, 0.36, 0.04, 0, 0.56, -0.18, col, { r: 0.018 });
    for (const a of [-1, 1]) for (const d of [-1, 1]) k.box(c, 0.035, a && d < 0 ? 0.6 : 0.44, 0.035, a * 0.17, 0, d * 0.17, DARK);
    k.solid(c, 0.4, 0.4);
  });
  k.spot(t, 0.1, 0.085, 0.05, R, 'no chão, debaixo da mesa da cozinha', BEHIND);
  windowAt(k, scene, 13.93, 10.05, W, 1.2);
  picture(k, 11.6, 6.27, N, 0.9, 0.6, 1.35, '#e8b64a', WHITE, (g, y) => ['#d9533f', '#efb33f', '#6b9c58'].forEach((c, i) => k.ball(g, 0.09, -0.24 + i * 0.24, y + 0.3, 0.04, c, { s: [1, 1, 0.1], pick: false })));
}

export function buildHouse(scene) {
  const k = new Kit(scene);
  shell(k, scene);
  quarto(k, scene); wc(k, scene); escritorio(k, scene); corredor(k, scene); sala(k, scene); cozinha(k, scene);
  // Tetos e candeeiros (escondem-se na vista de cima do menu)
  const ceiling = new THREE.Group();
  const cm = new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 1 });
  const glow = new THREE.MeshBasicMaterial({ color: '#fff3cf' });
  for (const r of Object.values(ROOMS)) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0, x = (r.x0 + r.x1) / 2, z = (r.z0 + r.z1) / 2;
    const c = new THREE.Mesh(new THREE.PlaneGeometry(w, d), cm);
    c.rotation.x = Math.PI / 2; c.position.set(x, H, z);
    ceiling.add(c);
    for (const lx of w > 7 ? [x - w / 4, x + w / 4] : [x]) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.07, 32), glow);
      l.position.set(lx, H - 0.05, z);
      ceiling.add(l);
      const p = new THREE.PointLight('#ffe3b5', 5.2, 7.5, 1.5);
      p.position.set(lx, H - 0.4, z);
      scene.add(p);
    }
  }
  scene.add(ceiling);
  k.root.updateMatrixWorld(true);
  k.bake();
  return { kit: k, ceiling, colliders: k.colliders, movers: k.movers, spots: k.spots, picks: k.picks };
}
