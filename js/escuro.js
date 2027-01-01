// Escurece divisões inteiras. Os móveis estão fundidos em poucas malhas, por isso não dá para
// mudar a luz de uma divisão só: cada pixel vê em que divisão está e escurece-se a si próprio.
import * as THREE from 'three';

const MAX = 4;
const box = { value: Array.from({ length: MAX }, () => new THREE.Vector4()) }, amount = { value: new Array(MAX).fill(0) };

function patch(shader) {
  shader.uniforms.escBox = box; shader.uniforms.escAmt = amount;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vEsc;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvEsc = (modelMatrix * vec4(transformed, 1.0)).xz;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec2 vEsc; uniform vec4 escBox[${MAX}]; uniform float escAmt[${MAX}];`)
    .replace('#include <opaque_fragment>', `#include <opaque_fragment>
      float esc = 0.0;
      for (int i = 0; i < ${MAX}; i++) if (vEsc.x > escBox[i].x && vEsc.x < escBox[i].y && vEsc.y > escBox[i].z && vEsc.y < escBox[i].w) esc = max(esc, escAmt[i]);
      gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.036, 0.044, 0.075), esc);`);
}

// Chamar depois de tudo estar na cena e antes do primeiro desenho.
export function prepareDark(...roots) {
  const seen = new Set();
  for (const r of roots) r.traverse((o) => {
    for (const m of [o.material].flat()) if (m && !seen.has(m) && (m.isMeshStandardMaterial || m.isMeshBasicMaterial)) { seen.add(m); m.onBeforeCompile = patch; }
  });
}

// rooms: lista de divisões às escuras ({ x0, x1, z0, z1, a }), com a entre 0 e 1.
export function setDark(rooms) {
  for (let i = 0; i < MAX; i++) {
    const r = rooms[i]; amount.value[i] = r ? r.a : 0;
    if (r) box.value[i].set(r.x0, r.x1, r.z0, r.z1);
  }
}
