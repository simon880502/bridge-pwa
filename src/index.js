import { DurableObject } from 'cloudflare:workers';
import * as G from './game.js';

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
      try { ws.send(JSON.stringify(G.viewFor(this.st, seat >= 0 ? seat : null, on))); } catch {}
    }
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
    const d = G.pendingDelay(this.st, on, this.offSince, now);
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
          case 'start': G.start(st); break;
          case 'call': G.call(st, seat, String(m.call)); break;
          case 'play': G.play(st, seat, +m.card); break;
          case 'next': G.nextBoard(st); break;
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
    G.autoStep(this.st, this.online());
    await this.commit();
  }
}
