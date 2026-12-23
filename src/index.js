import { DurableObject } from 'cloudflare:workers';
import * as G from './game.js';
import * as B from './big2.js';
const isB2 = st => st.mode === 'big2';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/ws\/(\d{4})$/);
    if (m) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('需要 WebSocket', { status: 426 });
      const stub = env.ROOM.get(env.ROOM.idFromName(m[1]));
      return stub.fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
  // 部署輔助：有綁定 SRC（KV）時，把前端檔案複製一份到 KV，方便之後用 API 增量更新
  async scheduled(event, env) {
    if (!env.SRC) return;
    for (const f of ['/index.html', '/style.css', '/app.js', '/manifest.webmanifest', '/sw.js', '/tutorial.html']) {
      const r = await env.ASSETS.fetch(new Request('https://assets.local' + f));
      if (r.ok) await env.SRC.put(f, await r.text());
    }
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.st = null;
    this.closed = new WeakSet();
    this.offSince = {};
    ctx.blockConcurrencyWhile(async () => { this.st = (await ctx.storage.get('st')) || null; this.offSince = (await ctx.storage.get('off')) || {}; });
  }

  async fetch(req) {
    const code = new URL(req.url).pathname.slice(4);
    if (!this.st) this.st = G.newRoom(code);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ token: null });
    return new Response(null, { status: 101, webSocket: client });
  }

  sockets(except) {
    return this.ctx.getWebSockets().filter(ws => {
      if (ws === except || ws.readyState !== 1 || this.closed.has(ws)) return false;
      const a = ws.deserializeAttachment();
      return !(a && a.closed);
    });
  }
  online(except) {
    const s = new Set();
    for (const ws of this.sockets(except)) {
      const { token } = ws.deserializeAttachment() || {};
      const seat = token ? G.seatOfToken(this.st, token) : -1;
      if (seat >= 0) s.add(seat);
    }
    return s;
  }
  broadcast(except) {
    const on = this.online(except);
    for (const ws of this.sockets(except)) {
      const { token } = ws.deserializeAttachment() || {};
      const seat = token ? G.seatOfToken(this.st, token) : -1;
      try { ws.send(JSON.stringify(this.view(seat >= 0 ? seat : null, on))); } catch {}
    }
  }
  view(seat, on) {
    const st = this.st;
    if (isB2(st) && st.phase !== 'lobby') {
      const base = G.viewFor({ ...st, phase: 'lobby' }, seat, on);
      base.phase = st.phase;
      return B.viewFor(st, seat, on, base);
    }
    const v = G.viewFor(st, seat, on);
    if (st.phase === 'lobby') { v.b2scores = st.b2scores || null; v.b2size = [2, 3].includes(st.b2size) ? st.b2size : 4; }
    return v;
  }
  async commit(except) {
    await this.ctx.storage.put('st', this.st);
    this.broadcast(except);
    const on = this.online(except), now = Date.now();
    for (let i = 0; i < 4; i++) {
      if (on.has(i)) delete this.offSince[i];
      else if (this.offSince[i] == null) this.offSince[i] = now;
    }
    await this.ctx.storage.put('off', this.offSince);
    const d = isB2(this.st) ? B.pendingDelay(this.st, on, this.offSince, now) : G.pendingDelay(this.st, on, this.offSince, now);
    if (d != null) await this.ctx.storage.setAlarm(Date.now() + d);
    else await this.ctx.storage.deleteAlarm();
  }

  async webSocketMessage(ws, raw) {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const att = ws.deserializeAttachment() || {};
    const st = this.st;
    try {
      if (m.t === 'join') {
        const token = String(m.token || '').slice(0, 64);
        if (!token) throw new Error('缺少識別碼');
        ws.serializeAttachment({ token });
        const seat = G.join(st, token, m.name);
        if (seat == null) ws.send(JSON.stringify({ t: 'err', msg: '房間已滿，你目前是旁觀者' }));
      } else {
        const seat = att.token ? G.seatOfToken(st, att.token) : -1;
        if (seat < 0) throw new Error('你沒有座位');
        switch (m.t) {
          case 'seat': G.moveSeat(st, att.token, +m.seat); break;
          case 'mode':
            if (st.phase !== 'lobby') throw new Error('牌局進行中不能換玩法');
            if (m.mode !== 'bridge' && m.mode !== 'big2') throw new Error('沒有這個玩法');
            st.mode = m.mode; break;
          case 'b2size':
            if (st.phase !== 'lobby') throw new Error('牌局進行中不能改人數');
            st.b2size = [2, 3].includes(+m.n) ? +m.n : 4; break;
          case 'start': isB2(st) ? B.start(st) : G.start(st); break;
          case 'b2play': B.play(st, seat, Array.isArray(m.cards) ? m.cards.slice(0, 5) : []); break;
          case 'b2pass': B.pass(st, seat); break;
          case 'call': G.call(st, seat, String(m.call)); break;
          case 'play': G.play(st, seat, +m.card); break;
          case 'next': isB2(st) ? B.next(st) : G.nextBoard(st); break;
          case 'lobby':
            if (!['result', 'b2result'].includes(st.phase)) throw new Error('打完這副才能回大廳');
            st.phase = 'lobby';
            st.seats = st.seats.map(p => (p && !p.bot ? p : null));
            break;
          case 'leave': G.leave(st, att.token); break;
          case 'ping': return;
          default: return;
        }
      }
    } catch (e) {
      ws.send(JSON.stringify({ t: 'err', msg: e.message || '發生錯誤' }));
    }
    await this.commit();
  }

  async webSocketClose(ws) {
    this.closed.add(ws);
    try { ws.serializeAttachment({ ...(ws.deserializeAttachment() || {}), closed: true }); } catch {}
    try { ws.close(); } catch {}
    if (this.st) await this.commit(ws);
  }
  async webSocketError(ws) { await this.webSocketClose(ws); }

  async alarm() {
    if (!this.st) return;
    if (isB2(this.st)) B.autoStep(this.st, this.online()); else G.autoStep(this.st, this.online());
    await this.commit();
  }
}
