// Ligação entre os dois jogadores. Cada um publica o seu estado completo; o outro lê-o.
// Como nunca se enviam "acontecimentos", uma mensagem perdida não estraga o jogo.
// Há dois transportes com a mesma cara: direto entre browsers (PeerJS) e página do Claude (room).
const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
const PREFIX = 'bola-escondida-v1-';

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

export class DirectNet extends Base {
  async #lib() {
    if (window.Peer) return;
    await new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = PEERJS; s.onload = ok; s.onerror = () => no(new Error('offline'));
      document.head.append(s);
    });
  }
  async host(code) { this.code = code; this.isHost = true; await this.#open(PREFIX + code); }
  async join(code) { this.code = code; this.isHost = false; await this.#open(); }

  async #open(id) {
    this.setStatus('waiting');
    try { await this.#lib(); } catch { return this.setStatus('error', 'Não consegui carregar a ligação. Confirma a internet.'); }
    if (this.closed) return;
    const p = (this.p = id ? new window.Peer(id) : new window.Peer());
    p.on('open', () => { if (!this.isHost) this.#dial(); });
    p.on('connection', (c) => {
      if (this.c?.open && Date.now() - this.seen < 4000) {
        c.on('open', () => { c.send({ full: 1 }); setTimeout(() => c.close(), 500); });
        return;
      }
      this.#wire(c);
    });
    p.on('disconnected', () => { if (!this.closed && !p.destroyed) setTimeout(() => { try { p.reconnect(); } catch {} }, 1500); });
    p.on('error', (e) => {
      if (this.closed) return;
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
    if (this.closed || this.p.destroyed) return;
    if (this.p.disconnected) return this.#again();
    this.pending?.close();
    const c = (this.pending = this.p.connect(PREFIX + this.code, { reliable: true }));
    this.#wire(c);
    // Dá tempo às redes lentas: um novo pedido a meio estragava o anterior.
    clearTimeout(this.t);
    this.t = setTimeout(() => {
      if (this.closed || this.c?.open) return;
      if (this.status !== 'lost') this.setStatus('waiting', 'A sala existe, mas as duas redes não se estão a conseguir ligar. Vou continuar a tentar. Se não der, experimentem outra rede, por exemplo a internet do telemóvel.');
      this.#dial();
    }, 12000);
  }
  #wire(c) {
    c.on('open', () => {
      if (this.c && this.c !== c) this.c.close();
      this.c = c; this.seen = Date.now();
      c.send(this.me);
      clearInterval(this.beat);
      this.beat = setInterval(() => {
        if (!c.open) return;
        c.send({});
        if (Date.now() - this.seen > 6000) { c.close(); this.#lost(c); }
      }, 1000);
    });
    c.on('data', (d) => {
      if (!d || typeof d !== 'object') return;
      if (d.full) { this.setStatus('full'); this.leave(); return; }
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
  leave() { this.closed = true; clearInterval(this.beat); clearTimeout(this.t); this.p?.destroy(); }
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
