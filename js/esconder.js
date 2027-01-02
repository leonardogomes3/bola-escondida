// Onde se pode esconder a bola. Um sítio só serve se quem esconde vir a bola a partir de onde está,
// ao alcance da mão e com os móveis abertos como estão: assim o outro consegue sempre encontrá-la.
// Um sítio é { s: esconderijo da casa } ou { m: peça móvel ou -1, p: [x, y, z] }, no referencial dessa peça.
import * as THREE from 'three';
import { PICK } from './kit.js';

export function makeHider({ scene, house, camera, reach, R }) {
  const { picks, movers, spots, kit } = house;
  const ray = new THREE.Raycaster(), UP = new THREE.Vector3(0, 1, 0), N = new THREE.Matrix3();
  const around = [UP, ...Array.from({ length: 12 }, (_, i) => new THREE.Vector3(Math.sin(i * Math.PI / 6), 0, Math.cos(i * Math.PI / 6))),
    ...Array.from({ length: 6 }, (_, i) => new THREE.Vector3(Math.sin(i * Math.PI / 3), 1, Math.cos(i * Math.PI / 3)).normalize())];
  const visible = [];
  scene.updateMatrixWorld(true);
  kit.root.traverse((o) => { if (o.isMesh && !o.userData.pick) visible.push(o); });

  const cast = (from, dir, far, objs, layer = PICK) => {
    ray.layers.set(layer); ray.far = far; ray.set(from, dir);
    return ray.intersectObjects(objs, false)[0];
  };
  const normal = (h) => h.face.normal.clone().applyNormalMatrix(N.getNormalMatrix(h.object.matrixWorld));
  const s = new THREE.Sphere();
  const near = (c, r, skip) => picks.filter((p) => {
    if (skip && p.userData.mv === skip) return false;
    if (!p.geometry.boundingSphere) p.geometry.computeBoundingSphere();
    return s.copy(p.geometry.boundingSphere).applyMatrix4(p.matrixWorld).center.distanceTo(c) < s.radius + r;
  });
  // De 5 pontos da bola, quantos se veem da câmara.
  function seen(c, objs, layer) {
    const eye = camera.position, d = c.clone().sub(eye).normalize();
    const side = new THREE.Vector3().crossVectors(d, UP).normalize(), up = new THREE.Vector3().crossVectors(side, d);
    return [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].filter(([a, b]) => {
      const q = c.clone().addScaledVector(side, a * R).addScaledVector(up, b * R), v = q.sub(eye), l = v.length();
      if (l > reach) return false;
      const h = cast(eye, v.divideScalar(l), l, objs, layer);
      return !h || h.distance > l - R * 0.75;
    }).length;
  }
  // Empurra a bola para fora do que lhe tocar; devolve false se não couber.
  function settle(c, objs, tight = 0.8) {
    for (let n = 0; n < 4; n++) {
      const push = new THREE.Vector3(); let worst = R;
      for (const d of around) { const h = cast(c, d, R, objs); if (h) { worst = Math.min(worst, h.distance); if (d.y < 0.9) push.addScaledVector(d, -(R - h.distance) * 0.6); } }
      if (worst > R * 0.97) return true;
      if (n === 3) return worst > R * tight;
      push.y = 0; c.add(push);
    }
  }
  const spotPos = (i) => spots[i].g.localToWorld(spots[i].p.clone());

  // O sítio para onde se está a apontar, ou null.
  function candidate() {
    camera.updateMatrixWorld();
    const eye = camera.position, dir = camera.getWorldDirection(new THREE.Vector3());
    const close = near(eye, reach);
    let best = null, off = 0.09;
    for (const sp of spots) {
      const w = spotPos(sp.id), v = w.clone().sub(eye), t = v.dot(dir);
      if (t < 0.1 || t > reach) continue;
      const q = v.addScaledVector(dir, -t).length();
      if (q < off && seen(w, close) >= 2) { off = q; best = { at: { s: sp.id }, c: w }; }
    }
    if (best) return best;
    let h = cast(eye, dir, reach, close);
    if (!h) return null;
    let n = normal(h);
    if (n.y < 0.75) { // parede ou lado de um móvel: experimenta pousá-la logo abaixo
      if (n.y < -0.3) return null;
      const from = h.point.clone().addScaledVector(n, R + 0.005);
      h = cast(from, new THREE.Vector3(0, -1, 0), 0.4, close);
      if (!h || (n = normal(h)).y < 0.75) return null;
    }
    const mv = h.object.userData.mv, c = h.point.clone().addScaledVector(UP, R + 0.001);
    if (mv && (mv.door || mv.k !== mv.target)) return null;
    if (!settle(c, near(c, R + 0.05))) return null;
    // Depois de empurrada, tem de continuar apoiada, e não em equilíbrio numa borda fina.
    const held = (x, z) => !!cast(c.clone().add(new THREE.Vector3(x, 0, z)), new THREE.Vector3(0, -1, 0), R + 0.03, close);
    const e = R * 0.35;
    if (!held(0, 0) || [[e, 0], [-e, 0], [0, e], [0, -e]].filter(([x, z]) => held(x, z)).length < 3 || seen(c, close) < 2) return null;
    const parent = mv ? mv.g : scene, p = parent.worldToLocal(c.clone());
    return { at: { m: mv ? mv.id : -1, p: p.toArray().map((x) => +x.toFixed(4)) }, c };
  }
  // Verificação mais demorada, só ao pousar: vê-se mesmo, e o móvel fecha com a bola lá dentro?
  function check(k) {
    if (seen(k.c, visible, 0) < 2) return 'Aí a bola não se via. Experimenta um pouco ao lado.';
    const mv = k.at.m >= 0 ? movers[k.at.m] : null;
    if (!mv) return '';
    const was = mv.k, move = (x) => { kit.setMover(mv, x); mv.g.updateMatrixWorld(true); };
    move(0);
    const c = mv.g.localToWorld(new THREE.Vector3(...k.at.p)), objs = near(c, R + 0.05, mv);
    const bad = around.some((d) => (cast(c, d, R, objs)?.distance ?? R) < R * 0.6);
    move(was);
    return bad ? 'Aí o móvel não fechava com a bola.' : '';
  }
  const valid = (a) => !!a && typeof a === 'object' && (Number.isInteger(a.s) ? !!spots[a.s]
    : (a.m === -1 || !!movers[a.m]) && Array.isArray(a.p) && a.p.length === 3 && a.p.every(Number.isFinite));
  function put(ball, a) {
    if (Number.isInteger(a.s)) { spots[a.s].g.add(ball); ball.position.copy(spots[a.s].p); }
    else { (a.m < 0 ? scene : movers[a.m].g).add(ball); ball.position.set(...a.p); }
  }
  return { candidate, check, valid, put };
}
