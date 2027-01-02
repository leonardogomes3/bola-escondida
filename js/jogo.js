// O jogo: menu, movimento, rondas e pontuação.
// Quem cria a sala arbitra: escolhe o esconderijo e decide quem ganhou, em função do tempo de cada um.
import * as THREE from 'three';
import { buildHouse, ROOMS, SPAWN } from './casa.js';
import { PICK } from './kit.js';
import { prepareDark, setDark } from './escuro.js';
import { makeHider } from './esconder.js';
import { DirectNet, ClaudeNet, inClaude, newCode } from './rede.js?v=3';

const WINS = 3, COUNT = 5, HINT1 = 60, HINT2 = 120, REACH = 2.3, RADIUS = 0.24, BALL = 0.085;
const EYE = 1.58, LOW = 0.72, SPEED = 3.3, COLORS = ['#ffb52e', '#2f8f8b'];
const VERSION = 6; // subir quando os dois precisam da mesma versão para jogar
const HIDE = 45; // segundos para esconder a bola, no modo em que cada um esconde a sua
const TRICK_AT = 15, DARK = 8, LOCK = 6, FAKE = 12; // partidas: quando ficam disponíveis e quanto duram, em segundos
const $ = (id) => document.getElementById(id);
const store = { get(k) { try { return localStorage.getItem('bola-' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('bola-' + k, v); } catch {} } };
const session = { get(k) { try { return JSON.parse(sessionStorage.getItem('bola-' + k)); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem('bola-' + k, JSON.stringify(v)); } catch {} } };

// ---------- cena ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#7cc7e8');
const camera = new THREE.PerspectiveCamera(72, 1, 0.04, 60);
camera.rotation.order = 'YXZ';
scene.add(new THREE.HemisphereLight('#fdf6ff', '#c9a98a', 1.35));
const sun = new THREE.DirectionalLight('#fff1d6', 1.15);
sun.position.set(4.5, 14, 2.5); sun.target.position.set(7, 0, 5.75);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 9, bottom: -9, near: 1, far: 20 });
sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.03; sun.castShadow = true;
scene.add(sun, sun.target);

const house = buildHouse(scene);
const { movers, spots, colliders, picks, kit } = house;
for (const p of picks) { let g = p; while (g && !g.userData.mover) g = g.parent; p.userData.mv = g?.userData.mover; }

// A bola
const ball = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ff2e7e'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#fff'; g.fillRect(0, 50, 256, 28);
  g.fillStyle = '#ffd23f'; for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(16 + i * 32, 64, 8, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.SphereGeometry(BALL, 32, 20), new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, emissive: '#ff2e7e', emissiveIntensity: 0.12 }));
  m.rotation.set(0.5, 0.3, 0.35); m.castShadow = true;
  const p = new THREE.Mesh(new THREE.SphereGeometry(BALL + 0.008, 12, 8), new THREE.MeshBasicMaterial());
  p.layers.set(PICK); p.userData.ball = true; m.add(p); m.userData.pick = p;
  return m;
})();
const targets = [...picks, ball.userData.pick];
// Sombra da bola no sítio para onde se aponta, ao esconder
const ghost = new THREE.Mesh(ball.geometry, new THREE.MeshBasicMaterial({ color: '#ff2e7e', transparent: true, opacity: 0.55 }));
ghost.visible = false; scene.add(ghost);
const hider = makeHider({ scene, house, camera, reach: REACH, R: BALL });

// O outro jogador
function makeAvatar(color) {
  const g = new THREE.Group(), body = new THREE.Group();
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
  const add = (geo, c, x, y, z) => { const m = new THREE.Mesh(geo, mat(c)); m.position.set(x, y, z); body.add(m); return m; };
  add(new THREE.CapsuleGeometry(0.2, 0.5, 6, 20), color, 0, 0.86, 0);
  add(new THREE.SphereGeometry(0.2, 24, 18), '#f6c9a4', 0, 1.47, 0);
  const hair = add(new THREE.SphereGeometry(0.215, 24, 14, 0, 7, 0, 1.45), '#5a3825', 0, 1.49, 0.02); hair.rotation.x = 0.35;
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.026, 10, 8), '#1b2a4a', s * 0.075, 1.49, -0.185);
  const legs = [-1, 1].map((s) => add(new THREE.CapsuleGeometry(0.075, 0.34, 4, 12), '#33507d', s * 0.1, 0.27, 0));
  g.add(body);
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  tag.scale.set(0.9, 0.225, 1); tag.position.y = 1.98; g.add(tag);
  g.visible = false; scene.add(g);
  return { g, body, legs, tag, color, walk: 0, label(t) {
    if (this.text === t) return; this.text = t;
    const x = c.getContext('2d'); x.clearRect(0, 0, 512, 128);
    x.font = '600 64px Fredoka, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 14; x.lineJoin = 'round'; x.strokeStyle = '#1b2a4a'; x.strokeText(t, 256, 66); x.fillStyle = '#fff'; x.fillText(t, 256, 66); tex.needsUpdate = true;
  } };
}
const avatars = COLORS.map(makeAvatar);
prepareDark(scene, ball);

// ---------- sons ----------
let ac;
const sound = (notes, type = 'triangle', vol = 0.12) => {
  try {
    ac ??= new AudioContext(); ac.resume();
    notes.forEach(([f, at, len]) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
      o.type = type; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len + 0.02);
    });
  } catch {}
};
const sfx = {
  move: (d = 0) => sound([[190, 0, 0.07], [130, 0.07, 0.1]], 'triangle', Math.max(0.005, 0.1 / (1 + d * d * 0.35))),
  tick: () => sound([[520, 0, 0.09]]), go: () => sound([[780, 0, 0.3]]),
  win: () => sound([[523, 0, 0.16], [659, 0.12, 0.16], [784, 0.24, 0.16], [1047, 0.36, 0.45]]),
  lose: () => sound([[392, 0, 0.2], [330, 0.18, 0.4]]), hint: () => sound([[660, 0, 0.15], [880, 0.14, 0.25]]),
  trick: () => sound([[330, 0, 0.1], [247, 0.09, 0.1], [185, 0.18, 0.28]], 'square', 0.05),
  place: () => sound([[420, 0, 0.08], [300, 0.07, 0.14]]),
  stuck: () => sound([[150, 0, 0.05], [140, 0.08, 0.05], [150, 0.16, 0.06]], 'square', 0.06),
};

// ---------- estado ----------
let net = null, mode = 'home', role = 0;      // role 0 = quem criou a sala, 1 = convidado
let g = null;                                   // estado do jogo, publicado por quem arbitra
let round = null;                               // ronda local: { k, t0, spot, done, ... }
let claimAt = 0, nextAt = 0, peerSession = null, used = [];
const me = { x: 7, z: 5.35, yaw: 0, pitch: 0, eye: EYE, low: false };
const keys = new Set();
let sens = Number(store.get('sens')) || 1, opened = { k: 0, m: {} }, applied = {};
const myName = () => $('name').value.trim() || (role ? 'Convidado' : 'Jogador 1');
const names = () => role === 0 ? [myName(), String(net?.peer?.name || 'Convidado').slice(0, 16)] : [String(net?.peer?.name || 'Jogador 1').slice(0, 16), myName()];
const now = () => performance.now();

function show(section) {
  for (const s of ['home', 'lobby', 'over', 'pause']) $(s).hidden = s !== section;
  $('keys').hidden = section === 'over';
  // Quem criou a sala escolhe o modo e as partidas antes do primeiro jogo e antes de cada desforra.
  if (section === 'over') $('over').insertBefore($('opts'), $('again')); else if (section === 'lobby') $('lobby').insertBefore($('opts'), $('start'));
  refreshTricks();
}
const tricksOn = () => role === 0 ? $('trickson').checked : !!net?.peer?.pr;
const modeOn = () => role === 0 ? ($('mode-c').checked ? 'c' : 'e') : net?.peer?.md === 'c' ? 'c' : 'e';
function refreshTricks() {
  const md = modeOn();
  $('modes').hidden = role !== 0; $('modeguest').hidden = role === 0;
  $('modeguest').textContent = md === 'c' ? 'Modo: corrida' : 'Modo: esconder';
  $('modeinfo').textContent = md === 'c' ? 'A bola aparece num sítio à sorte e procuram os dois a mesma.' : `Cada um esconde uma bola em ${HIDE} segundos. Depois procuram os dois ao mesmo tempo a bola do outro.`;
  $('opts').hidden = !net || (role === 1 && net.status !== 'on');
  $('trickslabel').hidden = role !== 0; $('tricksguest').hidden = role === 0;
  $('tricksguest').textContent = tricksOn() ? 'Partidas ativadas' : 'Partidas desativadas';
  $('tricksinfo').hidden = !tricksOn();
  $('tricksinfo').textContent = `${md === 'c' ? 'Apagar a luz, trancar uma porta ou mandar uma pista falsa. Cada um tem uma por ronda, com as teclas 1, 2 e 3.' : 'Apagar a luz ou trancar uma porta. Cada um tem uma por ronda, com as teclas 1 e 2.'}`;
}
function setMode(m) {
  mode = m;
  document.body.className = (m === 'play' ? 'play' : 'menu') + (net ? '' : ' solo');
  house.ceiling.visible = m === 'play';
  if (m !== 'play') { document.exitPointerLock?.(); keys.clear(); }
}

// ---------- ligação ----------
function connect(asHost, code) {
  role = asHost ? 0 : 1;
  store.set('name', $('name').value.trim());
  net = inClaude() ? new ClaudeNet() : new DirectNet();
  net.me.name = myName(); net.me.ver = VERSION;
  net.onstatus = onStatus; net.onpeer = onPeer;
  g = null; round = null; peerSession = null; used = [];
  if (asHost) {
    const old = session.get('host');
    if (old?.code === code && old.g) { g = old.g; }
    session.set('host', { code });
    net.me.pr = tricksOn(); net.me.md = modeOn();
  }
  net[asHost ? 'host' : 'join'](code);
  setMode('lobby'); show('lobby');
  $('bigcode').textContent = code.toUpperCase();
  $('invite').hidden = !asHost; $('copy').hidden = inClaude();
  $('lobbytext').textContent = asHost
    ? (inClaude() ? 'A sala está aberta. Quem abrir esta página vê-a na lista, ou entra com este código.' : 'Manda este link à outra pessoa. Quem o abrir entra logo nesta sala.')
    : 'A entrar na sala ' + code.toUpperCase() + '.';
  try { history.replaceState(null, '', '#sala-' + code); } catch {}
  refreshLobby();
}
function refreshLobby(why) {
  const on = net?.status === 'on', other = names()[1 - role];
  const v = net?.peer?.ver ?? 0, old = on && net.peer?.name && v !== VERSION;
  $('start').hidden = !(on && role === 0) || old; refreshTricks();
  $('netnote').textContent = why || (old && (v < VERSION ? `${other} tem uma versão antiga do jogo. Pede-lhe que faça Ctrl+F5.` : 'Tens uma versão antiga do jogo. Faz Ctrl+F5.')) || { waiting: role ? 'À procura da sala…' : 'À espera do outro jogador…', on: role ? `Ligado. ${other} começa o jogo.` : `${other} já entrou.`, lost: 'A ligação caiu. A tentar outra vez…', full: 'Esta sala já tem dois jogadores.' }[net?.status] || '';
}
function onStatus(s, why) {
  refreshLobby(why);
  $('warn').textContent = s === 'on' ? '' : mode === 'play' && net ? `${names()[1 - role]} ficou sem ligação. À espera que volte.` : '';
  if (s === 'on' && role === 0 && g) publish();
}
function onPeer(p, patch) {
  if (p.s !== peerSession) { // entrou agora, ou recarregou a página
    const back = peerSession !== null; peerSession = p.s;
    if (role === 0 && g && (g.ph === 'play' || g.ph === 'hide' || (!back && g.ph !== 'over'))) startRound(g.k + 1);
  }
  if ('name' in patch) { refreshLobby(net.why); drawScore(); }
  if ('pr' in patch || 'md' in patch) refreshTricks();
  if (role === 1 && p.g && typeof p.g === 'object') applyGame(p.g);
  if (role === 0 && p.rq && g?.ph === 'over' && p.rq === g.k) newGame();
}
function publish() {
  net?.set({ g });
  if (net) session.set('host', { code: net.code, g });
  applyGame(g);
}
function leave() {
  net?.leave(); net = null; g = null; round = null; ball.removeFromParent(); ghost.visible = false;
  session.set('host', null);
  avatars.forEach((a) => (a.g.visible = false));
  try { history.replaceState(null, '', location.pathname + location.search); } catch {}
  resetHouse(); setMode('home'); show('home'); $('warn').textContent = ''; listRooms();
}

// ---------- rondas (só quem arbitra) ----------
function newGame() { used = []; g = { k: g?.k ?? 0, sc: [0, 0], pr: !!net && tricksOn(), md: net ? modeOn() : 'c' }; startRound(g.k + 1); }
function pickSpot() {
  const last = spots[used.at(-1)]?.room;
  const free = spots.filter((s) => !used.includes(s.id) && s.room !== last);
  const rooms = [...new Set(free.map((s) => s.room))], r = rooms[Math.floor(Math.random() * rooms.length)];
  const list = free.filter((s) => s.room === r), s = list[Math.floor(Math.random() * list.length)];
  used.push(s.id); if (used.length > spots.length / 2) used.shift();
  return s.id;
}
function startRound(k) {
  claimAt = 0;
  if (g.md === 'e') { g = { ...g, k, ph: 'hide', balls: null, win: null, t: 0 }; return publish(); }
  g = { ...g, k, ph: 'play', spot: pickSpot(), win: null, t: 0 }; publish();
}
// Acabou o tempo de esconder, ou já estão os dois prontos. Quem não escondeu fica com um sítio à sorte.
function startSearch(a, b) {
  claimAt = 0;
  const ok = (x) => hider.valid(x) ? x : { s: pickSpot(), auto: 1 };
  g = { ...g, ph: 'play', balls: [ok(a), ok(b)] }; publish();
}
function endRound(win, t) {
  const sc = [...g.sc]; if (win !== null) sc[win]++;
  g = { ...g, ph: 'end', win, t, sc }; nextAt = now() + 6000; publish();
}
function referee() {
  if (!g || role !== 0 || mode === 'home') return;
  if (g.ph === 'hide') {
    if (round?.ph !== 'hide' || net?.status !== 'on') return;
    const h = net.peer?.h, his = h?.k === g.k ? h : null;
    if ((round.ready && his?.ok) || now() > round.t0 + HIDE * 1000 + (net.slow ? 1500 : 800)) startSearch(round.mine, his?.b);
  } else if (g.ph === 'play') {
    const mine = round?.found ?? null, c = net?.peer?.c, his = c && c.k === g.k && Number.isFinite(c.t) ? c.t : null;
    if (mine === null && his === null) return;
    // Espera um instante: o outro pode ter clicado antes e a mensagem ainda vir a caminho.
    if (net && (mine === null || his === null)) { claimAt ||= now(); if (now() - claimAt < (net.slow ? 1000 : 450)) return; }
    endRound(his === null || (mine !== null && mine <= his) ? 0 : 1, Math.min(mine ?? Infinity, his ?? Infinity));
  } else if (g.ph === 'end') {
    nextAt ||= now() + 6000;
    if (now() < nextAt) return;
    if (net && net.status !== 'on') return;
    if (net && Math.max(...g.sc) >= WINS) { g = { ...g, ph: 'over' }; publish(); }
    else startRound(g.k + 1);
  }
}

// ---------- o que os dois fazem com o estado ----------
function applyGame(s) {
  const spot = spots[s.spot], e = s.md === 'e';
  if (!Array.isArray(s.sc) || (!e && !spot) || (e && s.ph === 'play' && !(Array.isArray(s.balls) && s.balls.length === 2 && s.balls.every(hider.valid)))) return;
  const fresh = round?.k !== s.k || round?.ph !== s.ph;
  g = s;
  if (!fresh) return;
  if (s.ph === 'hide') beginHide(s.k);
  else if (s.ph === 'play') {
    const own = e ? s.balls[role] : null, late = e && !!own.auto;
    beginRound(s.k, e ? null : spot, e ? s.balls[1 - role] : { s: s.spot });
    if (late) toast(`Não escondeste a bola a tempo. Foi parar ${whereIs(own)}.`, 7000);
  }
  else if (s.ph === 'end') {
    round = { ...(round ?? {}), k: s.k, ph: 'end', spot }; hint(); ghost.visible = false;
    const n = names(), secs = (s.t / 1000).toFixed(1).replace('.', ',');
    const title = s.win === null ? 'Ronda saltada' : !net ? 'Encontraste!' : s.win === role ? 'Ganhaste a ronda!' : `${n[s.win]} ganhou a ronda`;
    const at = e ? s.balls?.[1 - role] : { s: s.spot };
    banner(title, !at ? '' : `A bola ${e ? 'que procuravas ' : ''}estava ${whereIs(at)}${s.win === null ? '.' : `. Foram ${secs} segundos.`}`);
    (s.win === role ? sfx.win : sfx.lose)();
  } else if (s.ph === 'over') {
    round = { k: s.k, ph: 'over' }; banner(); setMode('over'); show('over');
    const won = s.sc[role] > s.sc[1 - role], n = names();
    $('overtitle').textContent = won ? 'Ganhaste o jogo!' : `${n[1 - role]} ganhou o jogo`;
    $('overtext').textContent = `${n[0]} ${s.sc[0]}, ${n[1]} ${s.sc[1]}.`;
    $('again').disabled = false; $('again').textContent = 'Desforra';
  }
  drawScore();
}
function resetHouse() {
  opened = { k: round?.k ?? 0, m: {} }; applied = {};
  locks = {}; dark = []; played = { k: round?.k ?? 0, l: [] }; toast(); setDark(dark);
  for (const m of movers) { m.target = 0; kit.setMover(m, 0); if (m.collider) m.collider.off = false; }
  renderer.shadowMap.needsUpdate = true;
}
// Onde está uma bola, por palavras.
function whereIs(a) {
  if (Number.isInteger(a.s)) return spots[a.s].where;
  const w = new THREE.Vector3(...a.p); if (a.m >= 0) movers[a.m].g.localToWorld(w);
  return ROOMS[roomAt(w.x, w.z)]?.em ?? 'na casa';
}
function hint(t = '', heat = '') { if ($('hint').textContent !== t) $('hint').textContent = t; $('hint').dataset.heat = heat; }
function toSpawn() {
  const s = SPAWN[role]; Object.assign(me, { x: s.x, z: s.z, yaw: s.yaw, pitch: 0, low: false, eye: EYE });
  hint(); ghost.visible = false;
  setMode('play'); document.body.classList.remove('paused'); drawScore();
}
function beginRound(k, spot, at) {
  round = { k, ph: 'play', spot, t0: now() + COUNT * 1000, found: null, hint: 0, beep: COUNT + 1, got: 0, fake: null };
  resetHouse(); net?.set({ o: opened, j: played });
  hider.put(ball, at); toSpawn();
}

// ---------- esconder ----------
// Cada um anda na sua cópia da casa: portas abertas e posições só passam a ser comuns na procura.
function beginHide(k) {
  round = { k, ph: 'hide', t0: now() + 3000, mine: null, ready: false, cand: null, beep: 6, found: null };
  resetHouse(); ball.removeFromParent(); net?.set({ h: { k, b: null, ok: false } });
  toSpawn();
}
const hiding = () => round?.ph === 'hide' && !round.ready && now() >= round.t0 && now() < round.t0 + HIDE * 1000;
function place() {
  if (!active() || !hiding()) return;
  const c = hider.candidate();
  if (!c) return toast('Aí a bola não fica. Aponta para uma superfície onde ela possa pousar.', 2200);
  const no = hider.check(c); if (no) return toast(no, 2200);
  round.mine = c.at; hider.put(ball, c.at); toast(); sfx.place();
  net.set({ h: { k: round.k, b: c.at, ok: false } });
}
function ready() {
  if (!active() || !hiding()) return;
  if (!round.mine) return toast('Primeiro esconde a bola.', 2000);
  round.ready = true; net.set({ h: { k: round.k, b: round.mine, ok: true } }); sfx.go();
}
function hideFrame(t) {
  const e = (t - round.t0) / 1000, left = Math.max(0, HIDE - e), other = names()[1 - role], out = !active() && !document.body.classList.contains('paused');
  $('clock').textContent = clock(Math.ceil(Math.min(HIDE, left)));
  if (e < 0) banner('Esconde a bola', out ? 'Clica no ecrã para entrares.' : `Tens ${HIDE} segundos.`);
  else if (round.ready || left <= 0) { banner(round.mine ? 'Bola escondida' : 'Acabou o tempo', `À espera de ${other}…`); hint(); }
  else {
    if (out) banner('Clica no ecrã', 'O tempo para esconder já começou.'); else banner();
    hint(round.mine ? 'Bola escondida. Carrega em Enter se estás pronto, ou muda-a de sítio.' : 'Clique abre os móveis. Botão direito ou F esconde a bola.');
    const n = Math.ceil(left); if (n <= 5 && n < round.beep) { round.beep = n; sfx.tick(); }
  }
}
// Quente ou frio, pela distância em linha reta.
const HEAT = [[1.5, 'A escaldar!', 5], [2.8, 'Quente', 4], [4.5, 'Morno', 3], [7, 'Frio', 2], [Infinity, 'Gelado', 1]];
function heat(e) {
  if (e < HINT1) return;
  if (!round.hint) { round.hint = 1; sfx.hint(); }
  const w = ball.getWorldPosition(new THREE.Vector3()), d = Math.hypot(w.x - me.x, w.z - me.z), h = HEAT.find((x) => d < x[0]);
  hint(h[1], h[2]);
}
function toggle(mv) {
  const v = Math.max(opened.m[mv.id] ?? 0, applied[mv.id] ?? 0) + 1;
  opened.m[mv.id] = v; if (round?.ph !== 'hide') net?.set({ o: opened }); setOpen(mv, v); sfx.move();
}
function setOpen(mv, v) { applied[mv.id] = v; mv.target = v % 2; if (mv.collider) mv.collider.off = !!mv.target; if (mv.target) delete locks[mv.id]; }
function syncDoors() {
  const o = net?.peer?.o;
  if (!o || !round || round.ph === 'hide' || o.k !== round.k || typeof o.m !== 'object') return;
  for (const id in o.m) {
    const mv = movers[id], v = o.m[id];
    if (!mv || !Number.isFinite(v) || v <= (applied[id] ?? 0)) continue;
    const l = locks[id], p = net.peer.p;
    if (v % 2 && l?.by === role && now() < l.until && Array.isArray(p) && inside(mv, roomAt(p[0], p[1]))) toast(`${names()[1 - role]} abriu ${mv.name} por dentro.`);
    setOpen(mv, v);
    const w = mv.g.getWorldPosition(new THREE.Vector3()); sfx.move(Math.hypot(w.x - me.x, w.z - me.z));
  }
}

// ---------- partidas ----------
// Cada um publica a lista das que fez nesta ronda; o outro aplica as que ainda não viu.
let locks = {}, dark = [], played = { k: 0, l: [] }, toastT = 0;
const TRICKS = ['luz', 'porta', 'pista'];
const roomAt = (x, z) => Object.keys(ROOMS).find((r) => x >= ROOMS[r].x0 && x <= ROOMS[r].x1 && z >= ROOMS[r].z0 && z <= ROOMS[r].z1);
function toast(s = '', ms = 3500) { $('toast').textContent = s; clearTimeout(toastT); if (s) toastT = setTimeout(() => ($('toast').textContent = ''), ms); }
// Uma por ronda, ou duas para quem está a perder por duas rondas.
const tricksLeft = () => !net || !g?.pr ? 0 : (g.sc[1 - role] - g.sc[role] >= 2 ? 2 : 1) - played.l.length;
// Uma porta trancada só impede o outro, e só do lado do corredor: quem está lá dentro sai sempre.
const lockLeft = (mv) => { const l = locks[mv.id]; return l && l.by !== role && !mv.target && roomAt(me.x, me.z) === 'corredor' ? Math.max(0, Math.ceil((l.until - now()) / 1000)) : 0; };
// A sala e a cozinha comunicam, por isso as duas ficam do lado de dentro da porta da cozinha.
function inside(mv, room) {
  const c = mv.collider, z = (c.z0 + c.z1) / 2, r = roomAt((c.x0 + c.x1) / 2, z < 5 ? z - 0.6 : z + 0.6);
  return room === r || (r === 'cozinha' && room === 'sala');
}
function trick(i) {
  if (!active() || round?.ph !== 'play' || round.found !== null || !net || !g?.pr) return;
  const e = (now() - round.t0) / 1000, other = names()[1 - role], p = net.peer?.p;
  if (tricksLeft() < 1) return toast('Já usaste a tua partida nesta ronda.', 2000);
  if (e < TRICK_AT) return toast(`As partidas começam aos ${TRICK_AT} segundos.`, 2000);
  if (net.status !== 'on' || !Array.isArray(p)) return;
  const his = roomAt(p[0], p[1]), what = TRICKS[i];
  if (what === 'pista' && g.md === 'e') return;
  let a;
  if (what === 'luz') {
    if (!his) return;
    a = his; darken(a); toast(`Apagaste a luz ${ROOMS[a].em}.`);
  } else if (what === 'porta') {
    const mv = aim()?.mv;
    if (!mv?.door) return toast('Aponta para uma porta de uma divisão.', 2000);
    if (inside(mv, his)) return toast(`${other} está lá dentro e consegue abri-la. Tranca-a quando estiver cá fora.`);
    if (mv.target) toggle(mv);
    a = mv.id; locks[a] = { by: role, until: now() + LOCK * 1000 }; toast(`Trancaste ${mv.name}. ${other} não consegue entrar durante ${LOCK} segundos.`);
  } else {
    const list = Object.keys(ROOMS).filter((r) => r !== round.spot.room && r !== his);
    a = list[Math.floor(Math.random() * list.length)];
    toast(e < HINT1 ? `Pista falsa pronta. ${other} recebe-a no lugar da próxima pista.` : `${other} recebeu uma pista falsa.`);
  }
  sfx.trick();
  played = { k: round.k, l: [...played.l, [what, a]] }; net.set({ j: played });
}
function darken(room) { dark = dark.filter((d) => d.room !== room); dark.push({ ...ROOMS[room], room, a: 0, until: now() + DARK * 1000 }); }
function syncTricks() {
  const j = net?.peer?.j;
  if (!j || !g?.pr || round?.ph !== 'play' || j.k !== round.k || !Array.isArray(j.l)) return;
  const who = names()[1 - role];
  while (round.got < Math.min(2, j.l.length)) {
    const [what, a] = j.l[round.got++] ?? [];
    if (what === 'luz' && Object.hasOwn(ROOMS, a)) { darken(a); toast(`${who} apagou a luz ${ROOMS[a].em}!`); sfx.trick(); }
    else if (what === 'porta' && movers[a]?.door) {
      // Se a abri no mesmo instante em que foi trancada, ganha a tranca.
      if (movers[a].target && roomAt(me.x, me.z) === 'corredor') toggle(movers[a]);
      locks[a] = { by: 1 - role, until: now() + LOCK * 1000 }; toast(`${who} trancou ${movers[a].name}!`); sfx.trick(); }
    else if (what === 'pista' && g.md !== 'e' && Object.hasOwn(ROOMS, a)) round.fake = { room: a, until: 0 };
  }
}
// As pistas: a falsa é igual à verdadeira, e só passado um bocado se sabe quem a mandou.
function hints(e) {
  if (g.md === 'e') return heat(e);
  const real = e >= HINT2 ? 2 : e >= HINT1 ? 1 : 0, f = round.fake;
  const say = (room, n) => { $('hint').textContent = n < 2 ? `Pista: a bola está ${ROOMS[room].em}.` : `Pista: está ${ROOMS[room].em}. ${round.spot.hint}`; sfx.hint(); };
  if (f && real && !f.until) { f.until = now() + FAKE * 1000; round.hint = real; say(f.room, real); return; }
  if (f?.until) {
    if (now() < f.until) return;
    round.fake = null; round.hint = 0; toast(`A última pista era falsa. Foi ${names()[1 - role]}!`, 5000);
  }
  if (round.hint < real) { round.hint = real; say(round.spot.room, real); }
}
function drawTricks(e) {
  const on = !!net && !!g?.pr && round?.ph === 'play' && e >= 0;
  $('tricks').hidden = !on; if (!on) return;
  $('trick3').hidden = g.md === 'e';
  const left = tricksLeft(), wait = Math.ceil(TRICK_AT - e);
  $('tricks').classList.toggle('off', left < 1 || wait > 0);
  const s = left < 1 ? 'Partida usada' : wait > 0 ? `Partidas daqui a ${wait} s` : left > 1 ? 'Tens 2 partidas' : 'Tens 1 partida';
  if ($('tricksleft').textContent !== s) $('tricksleft').textContent = s;
}

// ---------- ecrã ----------
function banner(t, sub = '') { $('big').classList.toggle('on', !!t); if (t) { $('bigtitle').textContent = t; $('bigtext').textContent = sub; } }
function drawScore() {
  if (!g) return;
  const n = names();
  for (const i of [0, 1]) {
    $('n' + i).textContent = net ? (i === role ? n[i] + ' (tu)' : n[i]) : i ? '' : 'Treino';
    $('p' + i).replaceChildren(...Array.from({ length: WINS }, (_, j) => { const e = document.createElement('i'); if (j < g.sc[i]) e.className = 'on'; return e; }));
  }
}
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- controlos ----------
let drag = false, dragging = null, lockTry = 0;
const locked = () => document.pointerLockElement === canvas;
async function lock() {
  if (locked()) return true;
  try { await canvas.requestPointerLock(); lockTry = 0; drag = false; return true; }
  catch { // logo a seguir ao Esc o browser recusa; à segunda recusa passa-se a olhar arrastando o rato
    if (++lockTry >= 2) { drag = true; $('warn').textContent = 'Arrasta o rato para olhar em volta.'; setTimeout(() => ($('warn').textContent = ''), 4000); }
    else setTimeout(() => mode === 'play' && !locked() && lock(), 1400);
  }
}
const active = () => mode === 'play' && (locked() || drag) && !document.body.classList.contains('paused');
document.addEventListener('pointerlockchange', () => { if (!locked() && mode === 'play' && !drag) pause(); else document.body.classList.remove('paused'); });
function pause() { if (mode !== 'play') return; keys.clear(); document.body.classList.add('paused'); show('pause'); $('skip').hidden = role !== 0; $('pause').querySelector('p').hidden = !net; }
function resume() { document.body.classList.remove('paused'); lock(); }
const look = (dx, dy, f) => { me.yaw -= dx * f * sens; me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - dy * f * sens)); };
document.addEventListener('mousemove', (e) => {
  if (locked()) { if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) look(e.movementX, e.movementY, 0.0021); }
  else if (drag && dragging) { look(e.clientX - dragging.x, e.clientY - dragging.y, -0.005); dragging.x = e.clientX; dragging.y = e.clientY; dragging.d += 1; }
});
canvas.addEventListener('mousedown', (e) => {
  if (mode !== 'play') return;
  if (e.button === 2) return place();
  if (e.button) return;
  if (locked()) act(); else if (drag) dragging = { x: e.clientX, y: e.clientY, d: 0 }; else resume();
});
addEventListener('contextmenu', (e) => { if (mode === 'play') e.preventDefault(); });
addEventListener('mouseup', () => { if (dragging && dragging.d < 4) act(); dragging = null; });
addEventListener('keydown', (e) => {
  if (mode !== 'play' || e.target.tagName === 'INPUT') return;
  if (e.code === 'Escape' && drag) return pause();
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'KeyC', 'KeyE', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyE' && !e.repeat && active()) act();
  if (e.code === 'KeyF' && !e.repeat) place();
  if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat && round?.ph === 'hide' && active()) { e.preventDefault(); ready(); }
  const n = e.code.match(/^(?:Digit|Numpad)([123])$/)?.[1]; if (n && !e.repeat) trick(n - 1);
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const ray = new THREE.Raycaster(); ray.layers.set(PICK); ray.far = REACH;
const mid = new THREE.Vector2();
function aim() {
  camera.updateMatrixWorld(); ray.setFromCamera(mid, camera);
  const h = ray.intersectObjects(ball.parent && round?.ph !== 'hide' ? targets : picks, false)[0];
  return !h ? null : h.object.userData.ball ? { ball: true } : h.object.userData.mv ? { mv: h.object.userData.mv } : null;
}
function act() {
  if (hiding() && active()) { const a = aim(); if (a?.mv) toggle(a.mv); return; }
  if (!active() || !round || round.ph !== 'play' || now() < round.t0) return;
  const a = aim();
  if (a?.mv) { if (lockLeft(a.mv)) sfx.stuck(); else toggle(a.mv); }
  else if (a?.ball && round.found === null) { round.found = Math.round(now() - round.t0); net?.set({ c: { k: round.k, t: round.found } }); referee(); }
}

// ---------- movimento ----------
function free(x, z) {
  for (let n = 0; n < 3; n++) for (const c of colliders) {
    if (c.off) continue;
    const px = Math.max(c.x0, Math.min(x, c.x1)), pz = Math.max(c.z0, Math.min(z, c.z1));
    const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
    if (d >= RADIUS) continue;
    if (d > 1e-5) { x = px + (dx / d) * RADIUS; z = pz + (dz / d) * RADIUS; }
    else { // ficou dentro (porta a fechar): sai pelo lado mais próximo
      const o = [x - c.x0, c.x1 - x, z - c.z0, c.z1 - z], i = o.indexOf(Math.min(...o));
      if (i === 0) x = c.x0 - RADIUS; else if (i === 1) x = c.x1 + RADIUS; else if (i === 2) z = c.z0 - RADIUS; else z = c.z1 + RADIUS;
    }
  }
  return [x, z];
}
function walk(dt) {
  const has = (...k) => k.some((c) => keys.has(c)) ? 1 : 0, can = active() && round && (round.ph !== 'play' || now() >= round.t0);
  me.low = active() && !!has('ShiftLeft', 'ShiftRight', 'KeyC');
  me.eye += ((me.low ? LOW : EYE) - me.eye) * Math.min(1, dt * 12);
  if (!can) return;
  let f = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown'), s = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft');
  if (!f && !s) return;
  const l = Math.hypot(f, s), v = (SPEED * (me.low ? 0.5 : 1) * dt) / l, sn = Math.sin(me.yaw), cs = Math.cos(me.yaw);
  [me.x, me.z] = free(me.x + (-sn * f + cs * s) * v, me.z + (-cs * f - sn * s) * v);
}

// ---------- ciclo ----------
let last = now(), sent = 0, orbit = 0.5, aimed = 0;
function frame() {
  requestAnimationFrame(frame);
  const t = now(), dt = Math.min(0.05, (t - last) / 1000); last = t;
  const w = innerWidth, h = innerHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
  camera.aspect = w / h;
  syncDoors(); syncTricks();
  if (dark.length) {
    dark = dark.filter((d) => t < d.until || d.a > 0);
    for (const d of dark) d.a = Math.max(0, Math.min(1, d.a + (t < d.until ? dt * 8 : -dt * 3)));
    setDark(dark);
  }
  let moving = false;
  for (const m of movers) if (m.k !== m.target) { kit.setMover(m, m.target ? Math.min(1, m.k + dt * 3.6) : Math.max(0, m.k - dt * 3.6)); moving = true; }
  if (moving) renderer.shadowMap.needsUpdate = true;

  if (mode === 'play') {
    walk(dt);
    camera.fov = 72; camera.position.set(me.x, me.eye, me.z); camera.rotation.set(me.pitch, me.yaw, 0); camera.clearViewOffset();
    if (round?.ph === 'hide') hideFrame(t);
    if (round?.ph === 'play') {
      const e = (t - round.t0) / 1000;
      if (e < 0) {
        const n = Math.ceil(-e); if (n !== round.beep) { round.beep = n; if (n <= 3) sfx.tick(); }
        banner(n > 3 ? 'Prepara-te' : String(n), locked() || drag ? g.md === 'e' ? `Encontra a bola de ${names()[1 - role]}.` : 'Encontra a bola cor-de-rosa.' : 'Clica no ecrã para entrares.');
      } else {
        if (round.beep) { round.beep = 0; banner(); sfx.go(); }
        if (!active() && !document.body.classList.contains('paused')) banner('Clica no ecrã', 'O jogo já começou.'); else if ($('bigtitle').textContent === 'Clica no ecrã') banner();
        hints(e);
      }
      if (round.found === null) $('clock').textContent = clock(Math.max(0, e));
    }
    if (t - aimed > 60) {
      aimed = t;
      const hide = active() && hiding(), a = hide || (active() && round?.ph === 'play' && t >= round.t0) ? aim() : null;
      const c = hide ? hider.candidate() : null; ghost.visible = !!c && !(round.mine && ball.getWorldPosition(new THREE.Vector3()).distanceTo(c.c) < BALL); if (c) ghost.position.copy(c.c);
      $('cross').classList.toggle('on', !!a);
      drawTricks(round ? (t - round.t0) / 1000 : -1);
      $('prompt').textContent = a?.ball ? 'Apanhar a bola!' : a?.mv && lockLeft(a.mv) ? `Trancada, faltam ${lockLeft(a.mv)} s` : a?.mv ? `${a.mv.verbs[a.mv.target]} ${a.mv.name}` : '';
    }
    if (net && t - sent > 50) { sent = t; net.set({ p: [+me.x.toFixed(2), +me.z.toFixed(2), +me.yaw.toFixed(2), +me.eye.toFixed(2)] }); }
  } else {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) orbit += dt * 0.05;
    const wide = w > 820, a = Math.sin(orbit) * 0.5 + 0.1;
    camera.fov = 38; const r = wide ? 21 : 27;
    camera.position.set(7 + Math.sin(a) * r * 0.62, r * 0.78, 5.9 + Math.cos(a) * r * 0.62); camera.lookAt(7, 0, 5.9);
    if (wide) camera.setViewOffset(w, h, -w * 0.17, 0, w, h); else camera.clearViewOffset();
  }
  camera.updateProjectionMatrix();

  // O outro jogador, com movimento suavizado
  avatars.forEach((a, i) => {
    const p = net?.peer?.p, on = mode === 'play' && i !== role && round?.ph !== 'hide' && net?.status === 'on' && Array.isArray(p) && p.every(Number.isFinite);
    if (on && !a.g.visible) a.g.position.set(p[0], 0, p[1]);
    a.g.visible = on; if (!on) return;
    const k = Math.min(1, dt * 12), dx = p[0] - a.g.position.x, dz = p[1] - a.g.position.z;
    if (Math.hypot(dx, dz) > 3) a.g.position.set(p[0], 0, p[1]); else { a.g.position.x += dx * k; a.g.position.z += dz * k; }
    const dy = Math.atan2(Math.sin(p[2] - a.g.rotation.y), Math.cos(p[2] - a.g.rotation.y)); a.g.rotation.y += dy * k;
    a.walk += Math.hypot(dx, dz) * k * 9; const sw = Math.min(0.6, Math.hypot(dx, dz) * 4);
    a.legs[0].rotation.x = Math.sin(a.walk) * sw; a.legs[1].rotation.x = -Math.sin(a.walk) * sw;
    const q = Math.max(0.55, Math.min(1, p[3] / EYE)); a.body.scale.y += (q - a.body.scale.y) * k; a.tag.position.y = 1.98 * a.body.scale.y;
    a.label(names()[i]);
  });
  renderer.render(scene, camera);
}
setInterval(referee, 100); // fora do ciclo de desenho, para funcionar com o separador em segundo plano

// ---------- menu ----------
$('name').value = store.get('name') ?? '';
$('sens').value = sens;
$('sens').oninput = () => { sens = +$('sens').value; store.set('sens', sens); };
$('trickson').checked = store.get('partidas2') === '1';
$(store.get('modo') === 'c' ? 'mode-c' : 'mode-e').checked = true;
for (const m of ['c', 'e']) $('mode-' + m).onchange = () => { store.set('modo', modeOn()); net?.set({ md: modeOn() }); refreshTricks(); };
$('trickson').onchange = () => { store.set('partidas2', $('trickson').checked ? '1' : '0'); net?.set({ pr: $('trickson').checked }); refreshTricks(); };
$('create').onclick =() => connect(true, newCode());
// O campo aceita o código ou o link inteiro.
const readCode = (v) => (v.match(/#sala-([a-z0-9]{5})\b/i) ?? v.match(/^\s*([a-z0-9]{5})\s*$/i))?.[1].toLowerCase();
$('joinform').onsubmit = (e) => {
  e.preventDefault(); const c = readCode($('code').value);
  if (c) return connect(false, c);
  $('code').setCustomValidity('Cola aqui o link ou o código de 5 letras e números.'); $('code').reportValidity();
};
$('code').oninput = () => $('code').setCustomValidity('');
// Colar o link de uma sala com o jogo já aberto não recarrega a página por si só.
addEventListener('hashchange', () => { const c = readCode(location.hash); if (c && c !== net?.code) location.reload(); });
$('solo').onclick = () => { role = 0; net = null; g = null; newGame(); lock(); };
$('start').onclick = () => { newGame(); lock(); };
$('again').onclick = () => { if (role === 0) { if (net.status === 'on') { newGame(); lock(); } } else { net.set({ rq: g.k }); $('again').disabled = true; $('again').textContent = 'À espera…'; lock(); } };
$('resume').onclick = resume;
$('skip').onclick = () => { if (g?.ph === 'play' || g?.ph === 'hide') endRound(null, 0); resume(); };
document.querySelectorAll('.leave').forEach((b) => (b.onclick = leave));
$('copy').onclick = async () => {
  const url = location.href.split('#')[0] + '#sala-' + net.code;
  try { await navigator.clipboard.writeText(url); $('copy').textContent = 'Copiado'; } catch { $('lobbytext').textContent = url; }
  setTimeout(() => ($('copy').textContent = 'Copiar link'), 1800);
};
let offRooms;
async function listRooms() {
  if (!inClaude()) return;
  offRooms?.();
  offRooms = await ClaudeNet.rooms((list) => $('open').replaceChildren(...(list ?? []).slice(0, 4).map((r) => {
    const b = document.createElement('button'); b.textContent = `Entrar na sala de ${r.name.slice(0, 16)}`; b.onclick = () => /^[a-z0-9]{5}$/.test(r.code) && connect(false, r.code); return b;
  })));
}
listRooms();
resetHouse(); setMode('home'); show('home');
const invited = location.hash.match(/^#sala-([a-z0-9]{5})$/)?.[1];
if (invited && session.get('host')?.code === invited) connect(true, invited);
else if (invited) { // convidado: falta só dizer o nome
  $('code').value = invited; $('joinform').querySelector('button').textContent = 'Entrar na sala';
  $('create').hidden = $('solo').hidden = true;
}
$('load').remove();
frame();
window.jogo = { spots, movers, colliders, picks, kit, me, scene, camera, ball, free, get round() { return round; }, get g() { return g; }, get net() { return net; }, get mode() { return mode; }, act, aim, hider, place, ghost, get locks() { return locks; }, get dark() { return dark; }, THREE, renderer, setDrag: (v) => (drag = v) };
