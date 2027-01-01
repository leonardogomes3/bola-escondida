// Peças de construção: caixas, cilindros, gavetas, portas e tampas.
// Cada forma tem uma versão visível e uma versão simples, invisível, que serve para apontar e clicar.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PICK = 1; // camada das formas invisíveis
const unit = new THREE.BoxGeometry(1, 1, 1);
const pickMat = new THREE.MeshBasicMaterial();
const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });

export class Kit {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.colliders = [];
    this.movers = [];
    this.spots = [];
    this.picks = [];
  }

  // Grupo de um móvel: a frente fica virada para +z quando rot = 0.
  at(x, z, rot = 0, y = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rot;
    g.userData.bake = true;
    this.root.add(g);
    return g;
  }

  #add(g, geo, color, pickGeo, place, pick) {
    const m = new THREE.Mesh(geo, matte);
    place(m, false);
    m.userData.color = color;
    g.add(m);
    if (pick !== false) {
      const p = new THREE.Mesh(pickGeo, pickMat);
      place(p, true);
      p.layers.set(PICK);
      p.userData.pick = true;
      g.add(p);
      this.picks.push(p);
    }
    return m;
  }

  // y é sempre a base da peça.
  box(g, w, h, d, x, y, z, color, o = {}) {
    const r = Math.min(o.r ?? 0.018, w / 2.1, h / 2.1, d / 2.1);
    const geo = o.sharp ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, r);
    return this.#add(g, geo, color, unit, (m, p) => {
      m.position.set(x, y + h / 2, z);
      if (p) m.scale.set(w, h, d);
      if (o.rx) m.rotation.x = o.rx;
      if (o.ry) m.rotation.y = o.ry;
      if (o.rz) m.rotation.z = o.rz;
    }, o.pick);
  }

  cyl(g, rt, rb, h, x, y, z, color, o = {}) {
    const geo = new THREE.CylinderGeometry(rt, rb, h, o.seg ?? 24, 1, !!o.open);
    return this.#add(g, geo, color, geo, (m) => {
      m.position.set(x, y + h / 2, z);
      if (o.rx) m.rotation.x = o.rx;
      if (o.rz) m.rotation.z = o.rz;
    }, o.pick);
  }

  ball(g, r, x, y, z, color, o = {}) {
    const geo = new THREE.SphereGeometry(r, 18, 12);
    return this.#add(g, geo, color, geo, (m) => {
      m.position.set(x, y, z);
      if (o.s) m.scale.set(...o.s);
    }, o.pick);
  }

  // Recipiente aberto por cima, feito de ripas (cesto, balde, vaso).
  tub(g, rt, rb, h, x, z, color, y = 0) {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, r = (rt + rb) / 2;
      this.box(g, (2 * Math.PI * rt) / n + 0.012, h, 0.022, x + Math.sin(a) * r, y, z + Math.cos(a) * r, color,
        { ry: a, r: 0.008 });
    }
    this.cyl(g, rb, rb, 0.02, x, y, z, color);
  }

  // Zona que bloqueia a passagem, em coordenadas do móvel.
  solid(g, w, d, x = 0, z = 0) {
    const s = Math.abs(Math.sin(g.rotation.y)) > 0.5;
    const c = new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y).add(g.position);
    const hw = (s ? d : w) / 2, hd = (s ? w : d) / 2;
    const box = { x0: c.x - hw, x1: c.x + hw, z0: c.z - hd, z1: c.z + hd };
    this.colliders.push(box);
    return box;
  }

  // Peça que se mexe. `open` diz quanto roda ou desliza ao abrir.
  mover(g, x, y, z, open, name, o = {}) {
    const m = new THREE.Group();
    m.position.set(x, y, z);
    m.userData.bake = true;
    g.add(m);
    const mv = {
      id: this.movers.length, g: m, name, open, k: 0, target: 0,
      base: m.position.clone(), verbs: o.verbs ?? ['Abrir', 'Fechar'], collider: o.collider ?? null, door: !!o.door,
    };
    m.userData.mover = mv;
    this.movers.push(mv);
    return m;
  }

  drawer(g, w, h, d, x, y, z, color, name = 'a gaveta', knob = '#f4d58a') {
    const m = this.mover(g, x, y, z, { dz: d * 0.72 }, name);
    const t = 0.016, inner = '#e9d9bd';
    this.box(m, w, h, 0.024, 0, 0, 0, color);
    this.box(m, w - 0.05, t, d, 0, 0.012, -d / 2, inner, { sharp: true });
    this.box(m, t, h * 0.62, d, -w / 2 + 0.03, 0.012, -d / 2, inner, { sharp: true });
    this.box(m, t, h * 0.62, d, w / 2 - 0.03, 0.012, -d / 2, inner, { sharp: true });
    this.box(m, w - 0.05, h * 0.62, t, 0, 0.012, -d + 0.01, inner, { sharp: true });
    this.box(m, Math.min(0.16, w * 0.4), 0.022, 0.03, 0, h * 0.58, 0.024, knob);
    return m;
  }

  // Porta com dobradiça à esquerda (side = -1) ou à direita (side = 1), vista de frente.
  hinged(g, w, h, x, y, z, color, side = -1, name = 'a porta', o = {}) {
    const m = this.mover(g, x + (side * w) / 2, y, z, { ry: side * (o.angle ?? 1.95) }, name, o);
    this.box(m, w - 0.008, h, 0.026, (-side * w) / 2, 0, 0, color);
    if (o.panel) this.box(m, w * 0.68, h * 0.8, 0.012, (-side * w) / 2, h * 0.1, 0.014, o.panel);
    this.box(m, 0.022, Math.min(0.2, h * 0.4), 0.03, -side * (w - 0.055), h * (o.knobY ?? 0.5) - 0.06, 0.024,
      o.knob ?? '#f4d58a');
    return m;
  }

  // Móvel oco, aberto à frente.
  carcass(g, w, h, d, x, y, z, color, o = {}) {
    const t = 0.03;
    this.box(g, t, h, d, x - w / 2 + t / 2, y, z, color);
    this.box(g, t, h, d, x + w / 2 - t / 2, y, z, color);
    this.box(g, w - 2 * t, h, 0.02, x, y, z - d / 2 + 0.01, o.back ?? color, { sharp: true });
    this.box(g, w, t, d, x, y, z, color);
    this.box(g, w, t, d, x, y + h - t, z, color);
    for (const s of o.shelves ?? []) this.box(g, w - 2 * t, 0.022, d - 0.05, x, y + s, z, color, { sharp: true });
    for (const v of o.dividers ?? []) this.box(g, 0.022, h - 2 * t, d - 0.01, x + v, y + t, z, color, { sharp: true });
  }

  // Esconderijo: posição do centro da bola dentro do grupo g.
  spot(g, x, y, z, room, where, hint) {
    let m = g;
    while (m && !m.userData.mover) m = m.parent;
    this.spots.push({ id: this.spots.length, g, p: new THREE.Vector3(x, y, z), room, where, hint,
      needs: m ? [m.userData.mover.id] : [] });
    return this.spots.at(-1);
  }
  needs(spot, moverGroup) { spot.needs.push(moverGroup.userData.mover.id); return spot; }

  // Junta as peças fixas de cada grupo numa só malha, para o jogo correr leve.
  bake() {
    const col = new THREE.Color();
    const collect = (node, rel, out) => {
      for (const c of [...node.children]) {
        if (c.userData.mover) continue;
        c.updateMatrix();
        const mat = rel.clone().multiply(c.matrix);
        if (c.isMesh && c.userData.color) {
          let geo = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
          geo.applyMatrix4(mat);
          const n = geo.attributes.position.count, a = new Float32Array(n * 3);
          col.set(c.userData.color);
          for (let i = 0; i < n; i++) col.toArray(a, i * 3);
          geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
          geo.deleteAttribute('uv');
          out.push(geo);
          node.remove(c);
        } else if (!c.isMesh) collect(c, mat, out);
      }
    };
    const merge = (target) => {
      const out = [];
      collect(target, new THREE.Matrix4(), out);
      if (!out.length) return;
      const mesh = new THREE.Mesh(mergeGeometries(out), matte);
      mesh.castShadow = mesh.receiveShadow = true;
      target.add(mesh);
    };
    for (const m of this.movers) merge(m.g);
    merge(this.root);
  }

  setMover(mv, k) {
    mv.k = k;
    const e = k * k * (3 - 2 * k), o = mv.open;
    mv.g.position.set(mv.base.x + (o.dx ?? 0) * e, mv.base.y + (o.dy ?? 0) * e, mv.base.z + (o.dz ?? 0) * e);
    mv.g.rotation.set((o.rx ?? 0) * e, (o.ry ?? 0) * e, (o.rz ?? 0) * e);
  }
}
