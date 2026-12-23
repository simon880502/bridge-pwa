'use strict';
const SEAT = ['北', '東', '南', '西'];
const SYM = ['♣', '♦', '♥', '♠', '無王'];
const SYM_SHORT = ['♣', '♦', '♥', '♠', 'NT'];
const SC = ['C', 'D', 'H', 'S', 'N'];
const RANK = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const VUL_SHORT = { none: '無身價', ns: '南北身價', ew: '東西身價', both: '雙方身價' };
const VUL_TXT = { none: '雙方無身價', ns: '南北有身價', ew: '東西有身價', both: '雙方有身價' };
const suitOf = c => Math.floor(c / 13), rankOf = c => c % 13;
const isRed = s => s === 1 || s === 2;
const $ = id => document.getElementById(id);

let token = localStorage.getItem('bt');
if (!token) { token = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()); localStorage.setItem('bt', token); }

let ws = null, room = null, S = null, retry = 0, pingTimer = null, wantOpen = false;
let selCard = null, bidLevel = null, bidStrain = null;
let lastBoardShown = 0, wakeLock = null;

// ---------- 工具 ----------
function toast(msg, ms = 2200) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), ms);
}
function show(id) {
  for (const s of ['home', 'lobby', 'table']) $(s).classList.toggle('hidden', s !== id);
}
function callText(c) {
  if (c === 'P') return '不叫';
  if (c === 'X') return '加倍';
  if (c === 'XX') return '再加倍';
  return c[0] + SYM_SHORT[SC.indexOf(c[1])];
}
function callHTML(c) {
  if (c === 'P') return '<td class="p">不叫</td>';
  if (c === 'X' || c === 'XX') return `<td class="x">${c === 'X' ? '加倍' : '再加倍'}</td>`;
  const s = SC.indexOf(c[1]);
  return `<td${isRed(s) ? ' style="color:#ff8b95"' : ''}>${c[0]}${SYM_SHORT[s]}</td>`;
}
function contractText(c) {
  if (!c) return '';
  return `${c.level}${SYM[c.strain]}${c.dbl === 1 ? ' 加倍' : c.dbl === 2 ? ' 再加倍' : ''}`;
}
function cardHTML(c) {
  const s = suitOf(c);
  return `<div class="card${isRed(s) ? ' red' : ''}" data-c="${c}"><div class="r">${RANK[rankOf(c)]}<small>${SYM[s]}</small></div><div class="big">${SYM[s]}</div></div>`;
}
const rel = seat => S && S.you != null ? (seat - S.you + 4) % 4 : (seat - 2 + 4) % 4;
const sideName = s => s % 2 === 0 ? '南北' : '東西';

// ---------- 連線 ----------
function connect(code) {
  room = code; wantOpen = true;
  location.hash = code;
  localStorage.setItem('lastRoom', code);
  openSocket();
}
function openSocket() {
  if (!wantOpen) return;
  try { ws && ws.close(); } catch {}
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws/${room}`);
  $('conn').classList.remove('hidden');
  ws.onopen = () => {
    retry = 0; $('conn').classList.add('hidden');
    ws.send(JSON.stringify({ t: 'join', token, name: myName() }));
    clearInterval(pingTimer);
    pingTimer = setInterval(() => ws.readyState === 1 && ws.send('{"t":"ping"}'), 25000);
  };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'err') return toast(m.msg);
    if (m.t === 'state') { S = m; render(); }
  };
  ws.onclose = () => {
    clearInterval(pingTimer);
    if (!wantOpen) return;
    $('conn').classList.remove('hidden');
    setTimeout(openSocket, Math.min(8000, 500 * 2 ** retry++));
  };
}
function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); else toast('連線中，請稍候'); }
function myName() { return ($('nameInput').value || localStorage.getItem('name') || '玩家').trim().slice(0, 10); }
function leaveRoom() {
  send({ t: 'leave' });
  wantOpen = false; room = null; S = null;
  setTimeout(() => { try { ws.close(); } catch {} }, 150);
  history.replaceState(null, '', location.pathname);
  localStorage.removeItem('lastRoom');
  closeModals(); show('home');
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wantOpen && (!ws || ws.readyState > 1)) { retry = 0; openSocket(); }
  if (document.visibilityState === 'visible' && S && S.phase !== 'lobby') requestWake();
});

// ---------- 畫面 ----------
function render() {
  if (!S) return;
  if (S.phase === 'lobby') { show('lobby'); renderLobby(); $('resultModal').classList.add('hidden'); return; }
  show('table');
  requestWake();
  if (S.mode === 'big2') { renderB2(); return; }
  $('b2Table').classList.add('hidden'); $('b2Box').classList.add('hidden');
  ['tag1', 'tag2', 'tag3'].forEach(t => $(t).parentElement.classList.remove('hidden'));
  renderBar(); renderTags(); renderCenter(); renderBidBox(); renderHand(); renderResult();
}

function renderLobby() {
  $('lobbyCode').textContent = S.code;
  document.querySelectorAll('.seat-btn').forEach(el => {
    const i = +el.dataset.seat, p = S.players[i];
    el.className = 'seat-btn ' + ['n', 'e', 's', 'w'][i] + (p ? ' taken' : '') + (i === S.you ? ' me' : '');
    el.innerHTML = `<span class="dir">${SEAT[i]}</span>${p ? escapeHTML(p.name) + (p.online ? '' : '（離線）') : '空位'}`;
  });
  $('startBtn').disabled = S.you == null;
  document.querySelectorAll('#modePick button').forEach(b => b.classList.toggle('on', b.dataset.mode === (S.mode || 'bridge')));
  const b2 = S.mode === 'big2', size = [2, 3].includes(S.b2size) ? S.b2size : 4;
  $('sizePick').classList.toggle('hidden', !b2);
  document.querySelectorAll('#sizePick button').forEach(b => b.classList.toggle('on', +b.dataset.n === size));
  const humans = S.players.filter(p => p && !p.bot).length;
  $('modeHint').textContent = b2
    ? `大老二 ${size} 人桌：各自為戰，先出完牌的人贏。現在 ${humans} 位真人${humans < size ? `，${size - humans} 位電腦補上` : ''}。${size === 3 ? '每人 17 張，多的 1 張給拿到 ♣3 的人。' : size === 2 ? '每人 13 張，拿到最小那張牌的人先出。' : ''}`
    : '橋牌：南北一隊、東西一隊。空位會由電腦補上。';
}
document.querySelectorAll('#sizePick button').forEach(b => b.addEventListener('click', () => {
  if (!S || S.you == null) return toast('先坐下才能選人數');
  send({ t: 'b2size', n: +b.dataset.n });
}));
document.querySelectorAll('#modePick button').forEach(b => b.addEventListener('click', () => {
  if (!S || S.you == null) return toast('先坐下才能選玩法');
  send({ t: 'mode', mode: b.dataset.mode });
}));
function escapeHTML(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function renderBar() {
  $('barCode').textContent = '房號 ' + S.code;
  $('barBoard').textContent = `第${S.board}副・${SEAT[S.dealer]}發・${VUL_SHORT[S.vul]}`;
  const c = S.contract;
  const cb = $('contractBtn');
  if (c) {
    cb.innerHTML = `<span style="color:${isRed(c.strain) ? '#ff8b95' : 'inherit'}">${contractText(c)}</span> <small style="font-size:13px;color:var(--muted)">${SEAT[c.declarer]}</small>`;
  } else cb.textContent = S.phase === 'bidding' ? '叫牌中' : '';
  const won = S.won || [0, 0];
  $('barScore').innerHTML = `南北 <b>${S.totals.ns}</b>${S.phase === 'playing' ? `・${won[0]}墩` : ''}<br>東西 <b>${S.totals.ew}</b>${S.phase === 'playing' ? `・${won[1]}墩` : ''}`;
}

function renderTags() {
  for (let seat = 0; seat < 4; seat++) {
    const el = $('tag' + rel(seat));
    const p = S.players[seat] || { name: '空位' };
    const role = S.contract ? (seat === S.contract.declarer ? '<span class="role">莊</span>' : '') : (seat === S.dealer ? '<span class="role">發</span>' : '');
    const count = S.counts ? S.counts[seat] : 0;
    const showBacks = rel(seat) !== 0 || S.you == null;
    let backs = '';
    if (showBacks && S.phase !== 'result') backs = `<div class="backs">${'<i></i>'.repeat(Math.min(count, 13))}</div>`;
    el.innerHTML = `<div class="nm">${escapeHTML(p.name)}${role}</div><div class="meta">${SEAT[seat]}${p.bot ? '・電腦' : p.online ? '' : '・離線'}${showBacks ? '' : ''}</div>${backs}`;
    el.classList.toggle('turn', S.turn === seat);
    el.classList.toggle('off', !p.bot && !p.online);
  }
  // 自己（南方位置）不顯示背面，手牌在下面；名牌縮小
  $('tag0').parentElement.classList.toggle('hidden', S.you != null);
}

let showAuctionDuringPlay = false;
function renderCenter() {
  const ab = $('auctionBox'), tb = $('trickBox'), st = $('status');
  const bidding = S.phase === 'bidding';
  ab.classList.toggle('hidden', !(bidding || showAuctionDuringPlay));
  tb.classList.toggle('hidden', bidding || showAuctionDuringPlay);
  if (bidding || showAuctionDuringPlay) ab.innerHTML = auctionTable(S.auction, S.dealer, S.vul);
  ab.scrollTop = ab.scrollHeight;
  if (!bidding) {
    const trick = S.trick && S.trick.length ? S.trick : [];
    const full = trick.length === 4;
    let winner = null;
    if (full) winner = trickWinnerC(trick, S.contract.strain === 4 ? null : S.contract.strain);
    for (let r = 0; r < 4; r++) tb.querySelector('.tc' + r).innerHTML = '';
    tb.querySelectorAll('.tc').forEach(e => e.classList.remove('win'));
    for (const x of trick) {
      const slot = tb.querySelector('.tc' + rel(x.seat));
      slot.innerHTML = cardHTML(x.card);
      if (x.seat === winner) slot.classList.add('win');
    }
    $('trickInfo').innerHTML = S.phase === 'playing' ? `第 ${Math.min(13, (S.won[0] + S.won[1]) + 1)} 墩` : '';
  }
  // 狀態文字
  let msg = '', mine = false;
  if (S.turn != null && S.phase !== 'result') {
    const p = S.players[S.turn];
    mine = S.turn === S.you;
    msg = mine ? (bidding ? '輪到你叫牌' : '輪到你出牌') : `等待 ${SEAT[S.turn]}・${p ? p.name : ''} ${bidding ? '叫牌' : '出牌'}…`;
  } else if (S.phase === 'playing' && S.trick.length === 4) {
    const w = trickWinnerC(S.trick, S.contract.strain === 4 ? null : S.contract.strain);
    msg = `${SEAT[w]} 贏得這一墩`;
  }
  st.textContent = msg; st.classList.toggle('me', mine);
}

function trickWinnerC(trick, trump) {
  let b = trick[0];
  for (const x of trick.slice(1)) {
    const sc = suitOf(x.card), sb = suitOf(b.card);
    if ((sc === sb && rankOf(x.card) > rankOf(b.card)) || (trump != null && sc === trump && sb !== trump)) b = x;
  }
  return b.seat;
}

function auctionTable(auction, dealer, vul) {
  const vulSeat = s => vul === 'both' || vul === (s % 2 === 0 ? 'ns' : 'ew');
  // 欄位順序：西 北 東 南
  const order = [3, 0, 1, 2];
  let h = '<table><tr>' + order.map(s => `<th class="${vulSeat(s) ? 'vul' : ''}">${SEAT[s]}</th>`).join('') + '</tr><tr>';
  let col = order.indexOf(dealer);
  h += '<td></td>'.repeat(col);
  for (const a of auction) {
    h += callHTML(a.call);
    col++;
    if (col === 4) { h += '</tr><tr>'; col = 0; }
  }
  if (S && S.phase === 'bidding' && auction === S.auction) { h += '<td style="color:var(--gold)">?</td>'; col++; }
  h += '<td></td>'.repeat((4 - col) % 4) + '</tr></table>';
  return h;
}

// ---------- 叫牌盒 ----------
function renderBidBox() {
  const box = $('bidBox');
  const mine = S.phase === 'bidding' && S.turn === S.you && S.legal;
  box.classList.toggle('hidden', !mine);
  if (!mine) { bidLevel = bidStrain = null; return; }
  const legal = new Set(S.legal);
  const levelOk = l => SC.some(s => legal.has(l + s));
  if (bidLevel == null || !levelOk(bidLevel)) { bidLevel = [1, 2, 3, 4, 5, 6, 7].find(levelOk) || null; bidStrain = null; }
  $('bidLevels').innerHTML = [1, 2, 3, 4, 5, 6, 7].map(l =>
    `<button data-l="${l}" class="${l === bidLevel ? 'on' : ''}" ${levelOk(l) ? '' : 'disabled'}>${l}</button>`).join('');
  $('bidStrains').innerHTML = SC.map((s, i) =>
    `<button data-s="${s}" class="${isRed(i) ? 'red ' : ''}${s === bidStrain ? 'on' : ''}" ${bidLevel && legal.has(bidLevel + s) ? '' : 'disabled'}>${SYM_SHORT[i]}</button>`).join('');
  box.querySelector('[data-call="X"]').disabled = !legal.has('X');
  box.querySelector('[data-call="XX"]').disabled = !legal.has('XX');
  const cf = $('bidConfirm');
  if (bidLevel && bidStrain && legal.has(bidLevel + bidStrain)) { cf.disabled = false; cf.textContent = '叫 ' + callText(bidLevel + bidStrain); }
  else { cf.disabled = true; cf.textContent = '叫'; }
}
$('bidLevels').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; bidLevel = +b.dataset.l; bidStrain = null; renderBidBox(); });
$('bidStrains').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; bidStrain = b.dataset.s; renderBidBox(); });
$('bidConfirm').addEventListener('click', () => { if (bidLevel && bidStrain) { send({ t: 'call', call: bidLevel + bidStrain }); bidStrain = null; } });
document.querySelectorAll('.bid-actions [data-call]').forEach(b => b.addEventListener('click', () => send({ t: 'call', call: b.dataset.call })));

// ---------- 手牌 ----------
function renderHand() {
  const el = $('hand');
  const hand = S.hand || [];
  const myTurn = S.phase === 'playing' && S.turn === S.you && S.legal;
  const legal = new Set(myTurn ? S.legal : hand);
  if (selCard != null && !hand.includes(selCard)) selCard = null;
  const W = el.clientWidth || window.innerWidth - 12;
  const H = window.innerHeight;
  let cw = Math.max(44, Math.min(84, W / 5.2, (H * 0.13)));
  document.documentElement.style.setProperty('--cw', cw + 'px');
  const n = hand.length;
  const step = n > 1 ? Math.min(cw * 0.82, (W - cw) / (n - 1)) : 0;
  const total = cw + step * (n - 1);
  const off = (W - total) / 2;
  el.classList.toggle('myturn', !!myTurn);
  el.innerHTML = hand.map((c, i) => cardHTML(c)).join('');
  [...el.children].forEach((cEl, i) => {
    const c = hand[i];
    cEl.style.left = (off + i * step) + 'px';
    cEl.style.zIndex = i;
    if (myTurn && !legal.has(c)) cEl.classList.add('dim');
    if (c === selCard) cEl.classList.add('sel');
  });
}
$('hand').addEventListener('click', e => {
  const cEl = e.target.closest('.card'); if (!cEl) return;
  const c = +cEl.dataset.c;
  const myTurn = S.phase === 'playing' && S.turn === S.you && S.legal;
  if (myTurn && selCard === c) {
    if (!S.legal.includes(c)) { toast('必須跟出同花色'); return; }
    send({ t: 'play', card: c }); selCard = null; return;
  }
  selCard = selCard === c ? null : c;
  renderHand();
  if (myTurn && selCard != null) {
    if (!S.legal.includes(c)) toast('這張不能出，必須跟出同花色');
  }
});
window.addEventListener('resize', () => S && S.phase !== 'lobby' && (S.mode === 'big2' ? renderB2Hand() : renderHand()));

// ---------- 一副結束 ----------
function renderResult() {
  if (S.mode === 'big2') return renderB2Result();
  const m = $('resultModal');
  $('resNext').textContent = '下一副';
  $('resReplay').textContent = '復盤這副';
  if (S.phase !== 'result' || !S.result) { m.classList.add('hidden'); return; }
  const rk = 'b' + S.board;
  if (lastBoardShown === rk && m.dataset.dismissed === '1') return;
  if (lastBoardShown !== rk) { m.dataset.dismissed = '0'; lastBoardShown = rk; }
  const r = S.result;
  $('resTitle').textContent = `第 ${r.board} 副結果`;
  let body;
  if (!r.contract) body = `<div class="res-big">四家都不叫</div><div class="res-line">這副不打，重新發牌。</div>`;
  else {
    const c = r.contract;
    const ok = r.diff >= 0;
    const usSide = S.you != null ? S.you % 2 : null;
    const nsWin = r.nsScore > 0;
    body = `<div class="res-big">${contractText(c)}　${SEAT[c.declarer]}主打</div>
      <div class="res-line">${sideName(c.declarer)}吃到 ${r.declTricks} 墩・${ok ? (r.diff === 0 ? '剛好做成' : `做成，超 ${r.diff} 墩`) : `倒 ${-r.diff} 墩`}</div>
      <div class="res-score">${nsWin ? '南北' : '東西'} +${Math.abs(r.nsScore)} 分</div>
      ${usSide != null ? `<div class="res-line">${(nsWin ? 0 : 1) === usSide ? '你們這隊得分 🎉' : '對方得分'}</div>` : ''}
      <div class="res-line">累計：南北 ${S.totals.ns}・東西 ${S.totals.ew}</div>`;
  }
  $('resBody').innerHTML = body;
  $('resNext').disabled = S.you == null;
  m.classList.remove('hidden');
}
$('resNext').addEventListener('click', () => send({ t: 'next' }));
$('resLobby').addEventListener('click', () => send({ t: 'lobby' }));
$('resReplay').addEventListener('click', () => { $('resultModal').dataset.dismissed = '1'; $('resultModal').classList.add('hidden'); openReplay(S.history.length - 1); });

// ---------- 復盤 ----------
let RP = null, rpStep = 0;
function openReplay(idx) {
  if (!S || !S.history || !S.history.length) return toast('還沒有打完的牌可以復盤');
  if (S.mode === 'big2') return openB2Replay(idx);
  const sel = $('rpSelect');
  sel.innerHTML = S.history.map((r, i) => `<option value="${i}">第 ${r.board} 副・${r.contract ? contractText(r.contract) + ' ' + SEAT[r.contract.declarer] + (r.diff >= 0 ? (r.diff ? ' +' + r.diff : ' 做成') : ' 倒' + (-r.diff)) : '四家不叫'}</option>`).join('');
  if (idx == null || idx < 0) idx = S.history.length - 1;
  sel.value = idx;
  loadReplay(idx);
  $('replayModal').classList.remove('hidden');
}
$('rpSelect').addEventListener('change', e => (S.mode === 'big2' ? loadB2Replay(+e.target.value) : loadReplay(+e.target.value)));
function loadReplay(i) {
  RP = S.history[i]; RP.isB2 = false;
  $('rpAuction').classList.remove('rp-log'); $('rpAuction').classList.add('auction');
  rpStep = 0;
  const r = RP;
  $('rpRange').max = r.contract ? 52 : 0;
  $('rpInfo').innerHTML = r.contract
    ? `<b>${contractText(r.contract)}</b>・${SEAT[r.contract.declarer]}主打・${VUL_TXT[r.vul]}・結果 <b>${r.diff >= 0 ? (r.diff ? '超' + r.diff + '墩' : '做成') : '倒' + (-r.diff) + '墩'}</b>（${r.nsScore >= 0 ? '南北 +' + r.nsScore : '東西 +' + (-r.nsScore)}）`
    : '四家都不叫';
  $('rpAuction').innerHTML = auctionTable(r.auction, r.dealer, r.vul);
  drawReplay();
}
function drawReplay() {
  const r = RP; if (!r) return;
  if (r.isB2) return drawB2Replay();
  const plays = r.tricks.flatMap(t => t.cards);
  rpStep = Math.max(0, Math.min(plays.length, rpStep));
  const playedSet = new Set(plays.slice(0, rpStep).map(x => x.card));
  // 目前這一墩
  let ti = rpStep === 0 ? -1 : Math.floor((rpStep - 1) / 4);
  const inTrick = rpStep === 0 ? 0 : ((rpStep - 1) % 4) + 1;
  const t = ti >= 0 ? r.tricks[ti] : null;
  for (let s = 0; s < 4; s++) {
    const el = $('rpH' + s);
    const hand = r.hands[s].filter(c => !playedSet.has(c));
    const rows = [3, 2, 1, 0].map(su => {
      const cs = hand.filter(c => suitOf(c) === su).sort((a, b) => b - a).map(c => RANK[rankOf(c)]).join(' ');
      return `<div class="row${isRed(su) ? ' red' : ''}"><span class="sym">${SYM_SHORT[su]}</span>${cs || '—'}</div>`;
    }).join('');
    const role = r.contract && s === r.contract.declarer ? '・莊家' : '';
    el.innerHTML = `<div class="who">${SEAT[s]}・${escapeHTML(r.names[s])}${role}</div>${rows}`;
  }
  // 下一個出牌的人
  let next = null;
  if (r.contract && rpStep < plays.length) next = plays[rpStep].seat;
  for (let s = 0; s < 4; s++) $('rpH' + s).classList.toggle('turn', s === next);
  for (let s = 0; s < 4; s++) { const e = document.querySelector('.rc' + s); e.innerHTML = ''; e.classList.remove('win'); }
  if (t) {
    t.cards.slice(0, inTrick).forEach(x => { document.querySelector('.rc' + x.seat).innerHTML = cardHTML(x.card); });
    if (inTrick === 4) document.querySelector('.rc' + t.winner).classList.add('win');
  }
  let won = [0, 0];
  const doneTricks = rpStep === 0 ? 0 : (inTrick === 4 ? ti + 1 : ti);
  for (let k = 0; k < doneTricks; k++) won[r.tricks[k].winner % 2]++;
  $('rpStepInfo').innerHTML = r.contract
    ? (rpStep === 0 ? '開始前・按 ▶ 一張一張看' : `第 ${ti + 1} 墩${inTrick === 4 ? `・${SEAT[t.winner]} 贏` : ''}　南北 ${won[0]} 墩・東西 ${won[1]} 墩`)
    : '';
  $('rpRange').value = rpStep;
}
function rpGo(n) { rpStep = n; drawReplay(); }
$('rpFirst').onclick = () => rpGo(0);
$('rpLast').onclick = () => rpGo(RP && RP.isB2 ? RP.log.length : 52);
$('rpPrev').onclick = () => rpGo(rpStep - 1);
$('rpNext').onclick = () => rpGo(rpStep + 1);
$('rpNextT').onclick = () => { if (RP && RP.isB2) return rpGo(b2RoundJump(1)); rpGo(rpStep % 4 === 0 ? rpStep + 4 : Math.ceil(rpStep / 4) * 4); };
$('rpPrevT').onclick = () => { if (RP && RP.isB2) return rpGo(b2RoundJump(-1)); rpGo(rpStep % 4 === 0 ? rpStep - 4 : Math.floor(rpStep / 4) * 4); };
$('rpRange').oninput = e => rpGo(+e.target.value);


// ================= 大老二 =================
const B2_TYPES = { single: '單張', pair: '對子', straight: '順子', flush: '同花', fullhouse: '葫蘆', four: '鐵支', sflush: '同花順' };
const B2_CAT = { straight: 1, flush: 2, fullhouse: 3, four: 4, sflush: 5 };
const natOf = c => c % 13;
const bigRank = n => (n === 0 ? 12 : n - 1);
const b2val = c => bigRank(natOf(c)) * 4 + suitOf(c);
let b2Sel = new Set(), b2HintList = null, b2HintIdx = 0, b2HintKey = '';

function b2straightKey(cards) {
  const nats = [...new Set(cards.map(natOf))].sort((a, b) => a - b);
  if (nats.length !== 5) return null;
  const s = nats.join(',');
  const so = n => suitOf(cards.find(c => natOf(c) === n));
  if (s === '0,1,2,3,4') return 80 + so(0);
  if (s === '0,1,2,3,12') return 76 + so(0);
  if (nats[0] >= 1 && nats[4] - nats[0] === 4) return nats[4] * 4 + so(nats[4]);
  return null;
}
function b2classify(cards) {
  const n = cards.length, vals = cards.map(b2val);
  if (n === 1) return { type: 'single', size: 1, key: vals[0] };
  if (n === 2) return natOf(cards[0]) === natOf(cards[1]) ? { type: 'pair', size: 2, key: Math.max(...vals) } : null;
  if (n !== 5) return null;
  const cnt = {};
  cards.forEach(c => { cnt[natOf(c)] = (cnt[natOf(c)] || 0) + 1; });
  const g = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
  const flush = cards.every(c => suitOf(c) === suitOf(cards[0]));
  const sk = b2straightKey(cards);
  if (flush && sk != null) return { type: 'sflush', size: 5, key: sk };
  if (g[0][1] === 4) return { type: 'four', size: 5, key: bigRank(+g[0][0]) };
  if (g[0][1] === 3 && g[1][1] === 2) return { type: 'fullhouse', size: 5, key: bigRank(+g[0][0]) };
  if (flush) return { type: 'flush', size: 5, key: suitOf(cards[0]) * 100 + Math.max(...vals) };
  if (sk != null) return { type: 'straight', size: 5, key: sk };
  return null;
}
const b2bomb = c => c.type === 'four' || c.type === 'sflush';
function b2beats(nw, cur) {
  if (!cur) return true;
  if (nw.size === 5 && cur.size < 5) return b2bomb(nw);
  if (nw.size !== cur.size) return false;
  if (nw.size === 5) { const a = B2_CAT[nw.type], b = B2_CAT[cur.type]; return a > b || (a === b && nw.key > cur.key); }
  return nw.key > cur.key;
}
function b2current() { return S.last ? b2classify(S.last.cards) : null; }
function b2canPlay(cards) {
  const c = b2classify(cards);
  if (!c) return false;
  if (S.first && !cards.includes(S.firstCard ?? 1)) return false;
  return b2beats(c, b2current());
}
function b2hints() {
  const h = S.hand, out = [];
  for (const c of h) out.push([c]);
  for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) if (natOf(h[i]) === natOf(h[j])) out.push([h[i], h[j]]);
  const n = h.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) {
    const k = [h[a], h[b], h[c], h[d], h[e]]; if (b2classify(k)) out.push(k);
  }
  const cur = b2current();
  const ok = out.filter(k => b2canPlay(k)).map(k => ({ k, c: b2classify(k) }));
  const str = x => (x.c.size === 5 ? B2_CAT[x.c.type] * 10000 : 0) + x.c.key;
  if (cur) ok.sort((a, b) => (b2bomb(a.c) - b2bomb(b.c)) || (a.c.size === cur.size ? 0 : 1) - (b.c.size === cur.size ? 0 : 1) || str(a) - str(b));
  else ok.sort((a, b) => str(a) - str(b));
  return ok.map(x => x.k);
}

function renderB2() {
  $('auctionBox').classList.add('hidden');
  $('trickBox').classList.add('hidden');
  $('bidBox').classList.add('hidden');
  $('b2Table').classList.remove('hidden');
  $('barCode').textContent = '房號 ' + S.code;
  $('barBoard').textContent = `大老二・第 ${S.game} 局`;
  $('contractBtn').textContent = '大老二';
  const my = S.you != null ? S.scores[S.you] : null;
  $('barScore').innerHTML = my != null ? `你的分數<br><b>${my > 0 ? '+' : ''}${my}</b>` : '';
  // 名牌
  for (let seat = 0; seat < 4; seat++) {
    const el = $('tag' + rel(seat));
    const inTable = (S.active || [0, 1, 2, 3]).includes(seat);
    el.parentElement.classList.toggle('hidden', !inTable);
    if (!inTable) continue;
    const p = S.players[seat] || { name: '空位' };
    const n = S.counts[seat];
    const sc = S.scores[seat];
    el.innerHTML = `<div class="nm">${escapeHTML(p.name)}</div><div class="meta">${SEAT[seat]}${p.bot ? '・電腦' : p.online ? '' : '・離線'}・${sc > 0 ? '+' : ''}${sc}分</div>`
      + (rel(seat) !== 0 || S.you == null ? `<div class="cnt${n <= 3 ? ' low' : ''}">剩 ${n} 張</div>` : '');
    el.classList.toggle('turn', S.turn === seat && S.phase === 'b2play');
    el.classList.toggle('off', !p.bot && !p.online);
  }
  $('tag0').parentElement.classList.toggle('hidden', S.you != null);
  // 桌面
  const cards = $('b2Cards'), lab = $('b2Label');
  if (S.last) {
    cards.innerHTML = S.last.cards.map(cardHTML).join('');
    const p = S.players[S.last.seat];
    lab.textContent = `${SEAT[S.last.seat]}・${p ? p.name : ''}　${B2_TYPES[S.last.type]}`;
  } else {
    cards.innerHTML = '';
    const fc = S.firstCard ?? 1;
    lab.textContent = S.phase === 'b2play' ? (S.first ? `第一手要包含 ${SYM_SHORT[suitOf(fc)]}${RANK[rankOf(fc)]}` : '新的一輪，自由出牌') : '';
  }
  // 狀態
  let msg = '', mine = false;
  if (S.phase === 'b2play' && S.turn != null) {
    mine = S.turn === S.you;
    const p = S.players[S.turn];
    msg = mine ? (S.last ? '輪到你：出更大的牌，或按「過」' : '輪到你出牌（這一輪你先出）') : `等待 ${SEAT[S.turn]}・${p ? p.name : ''} 出牌…`;
    const lastPass = (S.recent || []).slice().reverse().find(x => x.cards === null);
    if (!mine && lastPass && S.recent[S.recent.length - 1] === lastPass) msg = `${SEAT[lastPass.seat]} 過・` + msg;
  }
  $('status').textContent = msg; $('status').classList.toggle('me', mine);
  // 按鈕
  const myTurn = S.phase === 'b2play' && S.turn === S.you;
  $('b2Box').classList.toggle('hidden', !myTurn);
  [...b2Sel].forEach(c => { if (!S.hand.includes(c)) b2Sel.delete(c); });
  const key = S.turn + '|' + (S.last ? S.last.cards.join(',') : '-') + '|' + S.hand.length;
  if (key !== b2HintKey) { b2HintKey = key; b2HintList = null; b2HintIdx = 0; }
  updateB2Buttons();
  renderB2Hand();
  renderB2Result();
}
function updateB2Buttons() {
  const sel = [...b2Sel];
  const ok = sel.length && b2canPlay(sel);
  const pb = $('b2Play');
  pb.disabled = !ok;
  const c = sel.length ? b2classify(sel) : null;
  pb.textContent = c ? `出 ${B2_TYPES[c.type]}` : (sel.length ? '牌型不對' : '出牌');
  $('b2Pass').disabled = !S.last;
}
function renderB2Hand() {
  const el = $('hand');
  const hand = S.hand || [];
  const W = el.clientWidth || window.innerWidth - 12;
  const H = window.innerHeight;
  const cw = Math.max(44, Math.min(84, W / 5.2, H * 0.13));
  document.documentElement.style.setProperty('--cw', cw + 'px');
  const n = hand.length;
  const step = n > 1 ? Math.min(cw * 0.82, (W - cw) / (n - 1)) : 0;
  const off = (W - (cw + step * (n - 1))) / 2;
  el.classList.toggle('myturn', S.phase === 'b2play' && S.turn === S.you);
  el.innerHTML = hand.map(cardHTML).join('');
  [...el.children].forEach((cEl, i) => {
    cEl.style.left = (off + i * step) + 'px';
    cEl.style.zIndex = i;
    if (b2Sel.has(hand[i])) cEl.classList.add('sel');
  });
}
$('hand').addEventListener('click', e => {
  if (!S || S.mode !== 'big2') return;
  const cEl = e.target.closest('.card'); if (!cEl) return;
  e.stopImmediatePropagation();
  const c = +cEl.dataset.c;
  if (b2Sel.has(c)) b2Sel.delete(c); else b2Sel.add(c);
  renderB2Hand(); updateB2Buttons();
}, true);
$('b2Play').onclick = () => { const sel = [...b2Sel]; if (!sel.length) return; send({ t: 'b2play', cards: sel }); b2Sel.clear(); };
$('b2Pass').onclick = () => { b2Sel.clear(); send({ t: 'b2pass' }); };
$('b2Clear').onclick = () => { b2Sel.clear(); renderB2Hand(); updateB2Buttons(); };
$('b2Hint').onclick = () => {
  if (!b2HintList) { b2HintList = b2hints(); b2HintIdx = 0; }
  if (!b2HintList.length) { b2Sel.clear(); renderB2Hand(); updateB2Buttons(); return toast('沒有可以壓過的牌，只能「過」'); }
  b2Sel = new Set(b2HintList[b2HintIdx % b2HintList.length]);
  b2HintIdx++;
  renderB2Hand(); updateB2Buttons();
};

function renderB2Result() {
  const m = $('resultModal');
  if (S.phase !== 'b2result' || !S.result) { m.classList.add('hidden'); return; }
  const rk = 'g' + S.game;
  if (lastBoardShown === rk && m.dataset.dismissed === '1') return;
  if (lastBoardShown !== rk) { m.dataset.dismissed = '0'; lastBoardShown = rk; }
  const r = S.result;
  $('resTitle').textContent = `第 ${r.game} 局結果`;
  const rows = (r.active || [0, 1, 2, 3]).map(i => `<tr><td class="${i === r.winner ? 'win' : ''}">${SEAT[i]}・${escapeHTML(r.names[i])}${i === S.you ? '（你）' : ''}</td><td>${r.left[i]}</td><td class="${i === r.winner ? 'win' : ''}">${r.delta[i] > 0 ? '+' : ''}${r.delta[i]}</td><td>${S.scores[i] > 0 ? '+' : ''}${S.scores[i]}</td></tr>`).join('');
  $('resBody').innerHTML = `<div class="res-big">${r.winner === S.you ? '你贏了！🎉' : `${SEAT[r.winner]}・${escapeHTML(r.names[r.winner])} 先出完`}</div>
    <table class="res-table"><tr><th>玩家</th><th>剩牌</th><th>這局</th><th>累計</th></tr>${rows}</table>
    <div class="res-line">剩幾張扣幾分；剩 10–12 張扣兩倍，13 張扣三倍。</div>`;
  $('resNext').textContent = '下一局';
  $('resReplay').textContent = '復盤這局';
  $('resNext').disabled = S.you == null;
  m.classList.remove('hidden');
}

function openB2Replay(idx) {
  const sel = $('rpSelect');
  sel.innerHTML = S.history.map((r, i) => `<option value="${i}">第 ${r.game} 局・${SEAT[r.winner]} ${escapeHTML(r.names[r.winner])} 勝</option>`).join('');
  if (idx == null || idx < 0) idx = S.history.length - 1;
  sel.value = idx;
  loadB2Replay(idx);
  $('replayModal').classList.remove('hidden');
}
function loadB2Replay(i) {
  RP = S.history[i]; RP.isB2 = true; rpStep = 0;
  $('rpRange').max = RP.log.length;
  $('rpInfo').innerHTML = `大老二第 ${RP.game} 局・<b>${SEAT[RP.winner]} ${escapeHTML(RP.names[RP.winner])}</b> 先出完・剩牌 ${(RP.active || [0, 1, 2, 3]).map(k => SEAT[k] + RP.left[k]).join(' ')}`;
  const a = $('rpAuction'); a.classList.remove('auction'); a.classList.add('rp-log');
  drawReplay();
}
function b2RoundJump(dir) {
  const L = RP.log;
  if (dir > 0) { for (let k = rpStep + 1; k <= L.length; k++) if (k === L.length || L[k - 1].newRound) return k; return L.length; }
  for (let k = rpStep - 1; k > 0; k--) if (L[k - 1].newRound) return k;
  return 0;
}
function b2entryText(x) {
  if (x.newRound) return `── ${SEAT[x.seat]} 開新的一輪 ──`;
  if (!x.cards) return `${SEAT[x.seat]}：過`;
  return `${SEAT[x.seat]}：${B2_TYPES[x.type]} ` + x.cards.map(c => SYM_SHORT[suitOf(c)] + RANK[rankOf(c)]).join(' ');
}
function drawB2Replay() {
  const r = RP, L = r.log;
  rpStep = Math.max(0, Math.min(L.length, rpStep));
  const played = new Set(L.slice(0, rpStep).filter(x => x.cards).flatMap(x => x.cards));
  for (let s = 0; s < 4; s++) {
    const hand = r.hands[s].filter(c => !played.has(c));
    const rows = [3, 2, 1, 0].map(su => {
      const cs = hand.filter(c => suitOf(c) === su).sort((a, b) => b2val(b) - b2val(a)).map(c => RANK[rankOf(c)]).join(' ');
      return `<div class="row${isRed(su) ? ' red' : ''}"><span class="sym">${SYM_SHORT[su]}</span>${cs || '—'}</div>`;
    }).join('');
    if (!(r.active || [0, 1, 2, 3]).includes(s)) { $('rpH' + s).innerHTML = `<div class="who">${SEAT[s]}・（這局沒人）</div>`; continue; }
    $('rpH' + s).innerHTML = `<div class="who">${SEAT[s]}・${escapeHTML(r.names[s])}${s === r.winner ? '・勝' : ''}（${hand.length}張）</div>${rows}`;
  }
  // 下一手是誰
  let nextSeat = null;
  for (let k = rpStep; k < L.length; k++) if (!L[k].newRound) { nextSeat = L[k].seat; break; }
  for (let s = 0; s < 4; s++) $('rpH' + s).classList.toggle('turn', s === nextSeat);
  // 中間：這一輪每家最後一手
  for (let s = 0; s < 4; s++) { const e = document.querySelector('.rc' + s); e.innerHTML = ''; e.classList.remove('win'); }
  let start = 0;
  for (let k = rpStep - 1; k >= 0; k--) if (L[k].newRound) { start = k + 1; break; }
  const lastBy = {};
  L.slice(start, rpStep).forEach(x => { if (!x.newRound) lastBy[x.seat] = x; });
  Object.values(lastBy).forEach(x => {
    const slot = document.querySelector('.rc' + x.seat);
    slot.innerHTML = x.cards ? `<div class="multi">${x.cards.map(cardHTML).join('')}</div>` : '<span class="pass">過</span>';
  });
  const cur = rpStep > 0 ? L[rpStep - 1] : null;
  if (cur && !cur.newRound) document.querySelector('.rc' + cur.seat).classList.add('win');
  $('rpStepInfo').textContent = rpStep === 0 ? '開始前・按 ▶ 一手一手看，◀◀ ▶▶ 跳一輪' : b2entryText(cur);
  $('rpRange').value = rpStep;
  const lo = Math.max(0, rpStep - 8);
  $('rpAuction').innerHTML = L.slice(lo, Math.min(L.length, rpStep + 8)).map((x, k) => `<div class="${lo + k === rpStep - 1 ? 'cur' : ''}">${b2entryText(x)}</div>`).join('');
}

// ---------- 選單、按鈕 ----------
function closeModals() { ['menuModal', 'replayModal'].forEach(id => $(id).classList.add('hidden')); }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeModals));
['menuModal'].forEach(id => $(id).addEventListener('click', e => { if (e.target.id === id) closeModals(); }));
$('menuBtn').onclick = () => {
  $('auctionToggle').textContent = showAuctionDuringPlay ? '回到牌桌' : '查看叫牌過程';
  $('menuModal').classList.remove('hidden');
};
$('replayBtn').onclick = () => openReplay();
$('contractBtn').onclick = () => { if (S && S.phase === 'playing') { showAuctionDuringPlay = !showAuctionDuringPlay; renderCenter(); } };
$('auctionToggle').onclick = () => { showAuctionDuringPlay = !showAuctionDuringPlay; closeModals(); renderCenter(); };
$('lastTrickBtn').onclick = () => {
  closeModals();
  if (!S.lastTrick) return toast('還沒有完成的墩');
  const t = S.lastTrick;
  toast('上一墩：' + t.cards.map(x => `${SEAT[x.seat]} ${SYM_SHORT[suitOf(x.card)]}${RANK[rankOf(x.card)]}`).join('、') + `，${SEAT[t.winner]} 贏`, 4000);
};
$('fsBtn').onclick = () => { closeModals(); goFullscreen(); };
$('leaveBtn1').onclick = leaveRoom;
$('leaveBtn2').onclick = () => { if (confirm('確定離開？你的位置會由電腦接手。')) leaveRoom(); };
$('startBtn').onclick = () => send({ t: 'start' });
document.querySelectorAll('.seat-btn').forEach(el => el.addEventListener('click', () => {
  if (!S) return;
  const i = +el.dataset.seat;
  if (!S.players[i]) send({ t: 'seat', seat: i });
}));
async function share() {
  const url = `${location.origin}/#${room}`;
  const text = `來打牌！Playing Card 房號 ${room}`;
  if (navigator.share) { try { await navigator.share({ title: 'Playing Card', text, url }); } catch {} }
  else { try { await navigator.clipboard.writeText(`${text} ${url}`); toast('已複製邀請連結'); } catch { toast(`房號 ${room}`); } }
}
$('shareBtn').onclick = share;
$('shareBtn2').onclick = () => { closeModals(); share(); };

function goFullscreen() {
  const d = document.documentElement;
  const f = d.requestFullscreen || d.webkitRequestFullscreen;
  if (f) f.call(d).catch?.(() => {});
  else toast('iPhone 請用「分享 → 加入主畫面」來全螢幕');
}
async function requestWake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => wakeLock = null); } } catch {}
}

// 首頁
$('nameInput').value = localStorage.getItem('name') || '';
function ensureName() {
  const n = $('nameInput').value.trim();
  if (!n) { toast('請先輸入你的名字'); $('nameInput').focus(); return false; }
  localStorage.setItem('name', n);
  return true;
}
$('createBtn').onclick = () => {
  if (!ensureName()) return;
  connect(String(Math.floor(1000 + Math.random() * 9000)));
  maybeFullscreen();
};
$('joinBtn').onclick = () => {
  const code = $('codeInput').value.trim();
  if (!/^\d{4}$/.test(code)) return toast('請輸入四位數房號');
  if (!ensureName()) return;
  connect(code);
  maybeFullscreen();
};
$('codeInput').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
function maybeFullscreen() {
  const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone;
  if (!standalone && /Android/i.test(navigator.userAgent)) goFullscreen();
}

const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
if (isIOS && !navigator.standalone) $('iosHint').classList.remove('hidden');
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; $('installWrap').classList.remove('hidden'); });
$('installBtn').onclick = async () => { if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt = null; $('installWrap').classList.add('hidden'); } };

// 從連結或上次的房間自動加入
(function boot() {
  const h = location.hash.replace('#', '');
  const code = /^\d{4}$/.test(h) ? h : null;
  if (code) {
    $('codeInput').value = code;
    if (localStorage.getItem('name')) connect(code);
  } else {
    const last = localStorage.getItem('lastRoom');
    if (last && localStorage.getItem('name')) connect(last);
  }
})();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
