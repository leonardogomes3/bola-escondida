// Ligação entre os dois jogadores. Cada um publica o seu estado completo; o outro lê-o.
// Como nunca se enviam "acontecimentos", uma mensagem perdida não estraga o jogo.
// Há dois transportes com a mesma cara: direto entre browsers (PeerJS) e página do Claude (room).
// Quando as redes não deixam ligar diretamente, o primeiro passa as mensagens por um servidor público (Relay).
const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
const PREFIX = 'bola-escondida-v1-';
const MQTT = 'https://cdn.jsdelivr.net/npm/mqtt@5.18.1/dist/mqtt.min.js';
const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];

const script = (src) => new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => no(new Error('offline'));
  document.head.append(s);
});
const rand = () => Math.random().toString(36).slice(2, 11);
// Identifica o separador, para um convidado que recarrega não ser tomado por um terceiro jogador.
function tabId() {
  try { const v = sessionStorage.getItem('bola-id') || rand(); sessionStorage.setItem('bola-id', v); return v; } catch { return rand(); }
}

export const inClaude = () => typeof window.claude?.use === 'function';
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

class Base {
  constructor() {
    this.me = { s: Math.random().toString(36).slice(2, 9) };
    this.peer = null;       // último estado conhecido do outro
    this.status = 'off';    // off, waiting, on, lost, full, error
    this.onstatus = () => {};
    this.onpeer = () => {};
  }
  setStatus(s, why) { if (s !== this.status || why) { this.status = s; this.why = why; this.onstatus(s, why); } }
  take(p) { this.peer = { ...(this.peer ?? {}), ...p }; this.onpeer(this.peer, p); }
}

// Uma ligação pelo servidor, com a mesma cara de uma ligação do PeerJS.
class RelayConn {
  constructor(post) { this.relay = true; this.open = false; this.post = post; this.on_ = {}; this.last = 0; }
  on(k, f) { this.on_[k] = f; }
  emit(k, v) { this.on_[k]?.(v); }
  start() { this.open = true; this.emit('open'); }
  send(d) {
    if (!this.open) return;
    if (Object.keys(d).join() === 'p') { if (Date.now() - this.last < 95) return; this.last = Date.now(); }
    this.post('d', d);
  }
  end() { if (!this.open) return; this.open = false; this.emit('close'); }
  close() { if (this.open) this.post('bye'); this.end(); }
}

// Os servidores são públicos, por isso tudo vai cifrado com uma chave tirada do código da sala.
class Relay {
  constructor(net) { this.net = net; this.n = rand(); this.clients = []; this.out = Promise.resolve(); }
  async start() {
    const code = this.net.code, enc = new TextEncoder(), sha = (t) => crypto.subtle.digest('SHA-256', enc.encode(t));
    const hex = Array.from(new Uint8Array(await sha('bola-sala-' + code)), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
    this.key = await crypto.subtle.importKey('raw', await sha('bola-chave-' + code), 'AES-GCM', false, ['encrypt', 'decrypt']);
    if (!window.mqtt) await script(MQTT);
    if (this.net.closed) return;
    const host = this.net.isHost, base = `bola-escondida/${hex}/`;
    this.topic = base + (host ? 'g' : 'h');
    for (const url of BROKERS) {
      const cl = window.mqtt.connect(url, { reconnectPeriod: 3000, connectTimeout: 10000, keepalive: 30 });
      let chain = Promise.resolve();
      cl.on('connect', () => cl.subscribe(base + (host ? 'h' : 'g'), { qos: 1 }));
      cl.on('error', () => {});
      cl.on('message', (_, buf) => { chain = chain.then(() => this.#read(cl, buf)).catch(() => {}); });
      this.clients.push(cl);
    }
    if (!host) this.timer = setInterval(() => this.#knock(), 2000);
  }
  #post(cl, n, k, d) {
    const text = JSON.stringify({ n, k, d }), fast = k === 'd' && Object.keys(d).join() === 'p';
    this.out = this.out.then(async () => {
      if (!cl.connected) return;
      const iv = crypto.getRandomValues(new Uint8Array(12)), e = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, new TextEncoder().encode(text));
      const m = new Uint8Array(12 + e.byteLength); m.set(iv); m.set(new Uint8Array(e), 12);
      cl.publish(this.topic, m, { qos: fast ? 0 : 1 });
    }).catch(() => {});
  }
  // Convidado: bate à porta enquanto não houver ligação, e dá primeiro uns segundos à ligação direta.
  #knock() {
    const net = this.net;
    if (net.closed || net.c?.open || Date.now() - net.since < 4000) return;
    for (const cl of this.clients) this.#post(cl, this.n, 'hi', { id: net.me.id });
  }
  #conn(cl, n) { const c = new RelayConn((k, d) => this.#post(cl, n, k, d)); c.n = n; c.cl = cl; return c; }
  async #read(cl, buf) {
    const b = new Uint8Array(buf), net = this.net;
    const { n, k, d } = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, this.key, b.slice(12))));
    if (net.closed) return;
    const mine = this.c && this.c.n === n && this.c.cl === cl ? this.c : null;
    if (net.isHost) {
      if (k === 'hi') this.#post(cl, n, net.taken(d?.id) ? 'full' : 'ok');
      else if (k === 'go' && !mine?.open && !net.taken(d?.id)) { this.c = this.#conn(cl, n); net.wire(this.c); this.c.start(); }
    } else {
      if (n !== this.n) return;
      if (k === 'full' && !net.c?.open) return net.refuse();
      if (k === 'ok' && !net.c?.open) {
        this.n = rand(); // cada ligação tem o seu número, para não misturar restos da anterior
        this.#post(cl, this.n, 'go', { id: net.me.id });
        this.c = this.#conn(cl, this.n); net.wire(this.c); this.c.start();
        return;
      }
    }
    if (k === 'd') mine?.emit('data', d); else if (k === 'bye') mine?.end();
  }
  stop() { clearInterval(this.timer); setTimeout(() => this.clients.forEach((c) => c.end()), 600); }
}

export class DirectNet extends Base {
  constructor() { super(); this.me.id = tabId(); }
  async host(code) { this.code = code; this.isHost = true; this.#relay(); await this.#open(PREFIX + code); }
  async join(code) { this.code = code; this.isHost = false; this.#relay(); await this.#open(); }
  get slow() { return !!this.c?.relay; }
  #relay() { this.since = Date.now(); this.relay = new Relay(this); this.relay.start().catch(() => {}); }
  taken(id) { return !!this.c?.open && Date.now() - this.seen < 4000 && !!this.peer && this.peer.id !== id; }
  refuse() { this.setStatus('full'); this.leave(); }

  async #open(id) {
    this.setStatus('waiting');
    try { if (!window.Peer) await script(PEERJS); } catch { if (!this.c?.open) this.setStatus('error', 'Não consegui carregar a ligação. Confirma a internet.'); return; }
    if (this.closed) return;
    const p = (this.p = id ? new window.Peer(id) : new window.Peer());
    p.on('open', () => { if (!this.isHost) this.#dial(); });
    p.on('connection', (c) => {
      if (this.taken(c.metadata?.id)) {
        c.on('open', () => { c.send({ full: 1 }); setTimeout(() => c.close(), 500); });
        return;
      }
      this.wire(c);
    });
    p.on('disconnected', () => { if (!this.closed && !p.destroyed) setTimeout(() => { try { p.reconnect(); } catch {} }, 1500); });
    p.on('error', (e) => {
      if (this.closed) return;
      if (this.c?.open && e.type === 'peer-unavailable') return;
      if (e.type === 'peer-unavailable') { // a sala ainda não existe ou o dono está a recarregar
        if (this.status !== 'lost') this.setStatus('waiting', `Não encontro a sala ${this.code.toUpperCase()}. Confirma o código, e que quem a criou ainda a tem aberta. Vou continuar a tentar.`);
        this.#again();
      } else if (e.type === 'unavailable-id') { p.destroy(); setTimeout(() => !this.closed && this.#open(id), 2500); }
      else if (e.type === 'browser-incompatible') this.setStatus('error', 'Este browser não permite a ligação. Experimenta o Chrome ou o Edge.');
      else if (p.destroyed) setTimeout(() => !this.closed && this.#open(id), 2500);
    });
  }
  #again(ms = 2500) { clearTimeout(this.t); this.t = setTimeout(() => !this.closed && !this.c?.open && this.#dial(), ms); }
  #dial() {
    if (this.closed || !this.p || this.p.destroyed) return;
    if (this.p.disconnected) return this.#again();
    this.pending?.close();
    const c = (this.pending = this.p.connect(PREFIX + this.code, { reliable: true, metadata: { id: this.me.id } }));
    this.wire(c);
    // Dá tempo às redes lentas: um novo pedido a meio estragava o anterior.
    clearTimeout(this.t);
    this.t = setTimeout(() => {
      if (this.closed || this.c?.open) return;
      if (this.status !== 'lost') this.setStatus('waiting', 'A sala existe, mas não está a responder. Confirma que a página de quem a criou continua aberta, ou criem uma sala nova. Vou continuar a tentar.');
      this.#dial();
    }, 12000);
  }
  wire(c) {
    c.on('open', () => {
      if (this.c && this.c !== c) this.c.close();
      if (this.pending && this.pending !== c) { this.pending.close(); this.pending = null; }
      this.c = c; this.seen = Date.now();
      c.send(this.me);
      clearInterval(this.beat);
      this.beat = setInterval(() => {
        if (!c.open) return;
        c.send(c.relay ? this.me : {}); // pelo servidor pode perder-se uma mensagem: repete tudo
        if (Date.now() - this.seen > 6000) { c.close(); this.#lost(c); }
      }, 1000);
    });
    c.on('data', (d) => {
      if (!d || typeof d !== 'object') return;
      if (d.full) return this.refuse();
      if (c !== this.c) return;
      this.seen = Date.now();
      if (Object.keys(d).length) this.take(d);
      if (this.peer) this.setStatus('on');
    });
    c.on('close', () => this.#lost(c));
  }
  #lost(c) {
    if (this.closed || this.c !== c) return;
    this.c = null; clearInterval(this.beat);
    this.setStatus('lost');
    if (!this.isHost) this.#again();
  }
  set(patch) {
    Object.assign(this.me, patch);
    // Posições atrasadas não interessam: se a fila encher, salta-as.
    if (this.c?.open && !(Object.keys(patch).join() === 'p' && this.c.dataChannel?.bufferedAmount > 20000)) this.c.send(patch);
  }
  leave() { if (this.c?.relay) this.c.close(); this.closed = true; clearInterval(this.beat); clearTimeout(this.t); this.relay?.stop(); this.p?.destroy(); }
}

export class ClaudeNet extends Base {
  static async rooms(cb) { // salas abertas por quem tem a página aberta
    const room = await window.claude.use('room');
    if (!room) return cb(null);
    const show = () => cb(room.peers().filter((p) => !p.sameTab && p.presence.sala?.c).map((p) => ({ code: String(p.presence.sala.c), name: String(p.presence.sala.n || 'Alguém') })));
    const off = room.onPeers(show, () => cb(null));
    return off;
  }
  host(code) { return this.#open(code, true); }
  join(code) { return this.#open(code, false); }
  async #open(code, isHost) {
    this.code = code; this.isHost = isHost;
    this.setStatus('waiting');
    const lobby = (this.lobby = await window.claude.use('room'));
    if (!lobby) return this.setStatus('error', 'Nesta vista não consigo ligar os dois. Cada um tem de abrir a página com a sua conta do Claude.');
    try { this.room = await lobby.join(code); } catch { return this.setStatus('error', 'Não consegui entrar na sala. Tenta outra vez.'); }
    if (this.closed) return this.room.leave();
    this.room.presence({ ...this.me, host: isHost });
    if (isHost) lobby.presence({ sala: { c: code, n: this.me.name } });
    this.room.onPeers(({ peers }) => this.#peers(peers), () => this.setStatus('lost'));
  }
  #peers(peers) {
    const others = peers.filter((p) => !p.sameTab && p.presence.s && !!p.presence.host !== this.isHost);
    const mine = peers.find((p) => p.sameTab)?.peer;
    let o = others.find((p) => p.peer === this.pid) ?? others[0];
    if (!o) { if (this.peer && this.status === 'on') this.setStatus('lost'); return; }
    if (!this.isHost && o.presence.guest && mine && o.presence.guest !== mine && peers.some((p) => p.peer === o.presence.guest)) { this.setStatus('full'); this.leave(); return; }
    const isNew = o.peer !== this.pid;
    this.pid = o.peer;
    if (this.isHost && isNew) { this.room.presence({ guest: o.peer }); this.lobby.presence({ sala: null }); }
    if (o.presence !== this.last) { this.last = o.presence; this.peer = null; this.take(o.presence); }
    this.setStatus('on');
  }
  set(patch) { Object.assign(this.me, patch); this.room?.presence(patch)?.catch?.(() => {}); }
  leave() { this.closed = true; this.lobby?.presence({ sala: null })?.catch?.(() => {}); this.room?.leave(); }
}
