// 合約橋牌（無夢家）— 共用規則與電腦玩家邏輯
// 座位：0 北, 1 東, 2 南, 3 西。南北 = 0,2；東西 = 1,3
// 牌：0..51，花色 = floor(c/13)（0♣ 1♦ 2♥ 3♠），點數 = c%13（0=2 … 12=A）
// 王牌花色 strain：0♣ 1♦ 2♥ 3♠ 4無王

export const SEAT_NAMES = ['北', '東', '南', '西'];
export const SC = ['C', 'D', 'H', 'S', 'N'];
const VUL = ['none', 'ns', 'ew', 'both', 'ns', 'ew', 'both', 'none',
  'ew', 'both', 'none', 'ns', 'both', 'none', 'ns', 'ew'];

export const suitOf = c => Math.floor(c / 13);
export const rankOf = c => c % 13;
const SUIT_ORDER = [2, 3, 1, 0]; // 排序顯示：♠ ♥ ♣ ♦（紅黑相間）

export function sortHand(h) {
  return h.slice().sort((a, b) => SUIT_ORDER[suitOf(a)] - SUIT_ORDER[suitOf(b)] || rankOf(b) - rankOf(a));
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function deal() {
  const d = shuffle([...Array(52).keys()]);
  const h = [[], [], [], []];
  d.forEach((c, i) => h[i % 4].push(c));
  return h.map(sortHand);
}
export function hcp(h) {
  return h.reduce((s, c) => s + Math.max(0, rankOf(c) - 8), 0);
}
export const vulOf = board => VUL[(board - 1) % 16];
export function isVul(board, seat) {
  const v = vulOf(board);
  return v === 'both' || v === (seat % 2 === 0 ? 'ns' : 'ew');
}

// ---------- 叫牌 ----------
export const isBid = c => /^[1-7][CDHSN]$/.test(c);
export const parseBid = c => ({ level: +c[0], strain: SC.indexOf(c[1]) });
const bidValue = c => { const b = parseBid(c); return (b.level - 1) * 5 + b.strain; };

function lastBidInfo(auction) {
  for (let i = auction.length - 1; i >= 0; i--) {
    if (isBid(auction[i].call)) return { ...parseBid(auction[i].call), seat: auction[i].seat, idx: i, call: auction[i].call };
  }
  return null;
}

export function legalCalls(st, seat) {
  const A = st.auction;
  const out = ['P'];
  const last = lastBidInfo(A);
  const minV = last ? bidValue(last.call) + 1 : 0;
  for (let l = 1; l <= 7; l++) for (let s = 0; s < 5; s++) {
    const c = l + SC[s];
    if (bidValue(c) >= minV) out.push(c);
  }
  let lastNonPass = null;
  for (let i = A.length - 1; i >= 0; i--) if (A[i].call !== 'P') { lastNonPass = A[i]; break; }
  if (lastNonPass) {
    const oppOfMe = (lastNonPass.seat % 2) !== (seat % 2);
    if (isBid(lastNonPass.call) && oppOfMe) out.push('X');
    if (lastNonPass.call === 'X' && oppOfMe) out.push('XX');
  }
  return out;
}

function auctionDone(A) {
  if (A.length >= 4 && A.every(a => a.call === 'P')) return 'passout';
  if (A.length >= 4 && A.some(a => isBid(a.call)) && A.slice(-3).every(a => a.call === 'P')) return 'done';
  return null;
}

// ---------- 打牌 ----------
export function legalCards(st, seat) {
  const hand = st.hands[seat];
  if (st.trick.length === 0 || st.trick.length === 4) return hand.slice();
  const led = suitOf(st.trick[0].card);
  const f = hand.filter(c => suitOf(c) === led);
  return f.length ? f : hand.slice();
}
function beats(c, w, trump) {
  const sc = suitOf(c), sw = suitOf(w);
  if (sc === sw) return rankOf(c) > rankOf(w);
  return trump != null && sc === trump;
}
export function trickWinner(trick, trump) {
  let best = trick[0];
  for (const x of trick.slice(1)) if (beats(x.card, best.card, trump)) best = x;
  return best.seat;
}

// ---------- 計分（複式計分） ----------
export function scoreContract(level, strain, dbl, vul, tricks) {
  const over = tricks - (level + 6);
  if (over >= 0) {
    const per = strain <= 1 ? 20 : 30;
    let base = strain === 4 ? 40 + (level - 1) * 30 : level * per;
    base *= dbl === 0 ? 1 : dbl === 1 ? 2 : 4;
    let s = base + (base >= 100 ? (vul ? 500 : 300) : 50);
    if (level === 6) s += vul ? 750 : 500;
    if (level === 7) s += vul ? 1500 : 1000;
    if (dbl === 1) s += 50;
    if (dbl === 2) s += 100;
    if (dbl === 0) s += over * (strain === 4 ? 30 : per);
    else s += over * (vul ? 200 : 100) * (dbl === 2 ? 2 : 1);
    return s;
  }
  const u = -over;
  if (dbl === 0) return -u * (vul ? 100 : 50);
  let p = 0;
  for (let i = 1; i <= u; i++) p += vul ? (i === 1 ? 200 : 300) : (i === 1 ? 100 : i <= 3 ? 200 : 300);
  return -p * (dbl === 2 ? 2 : 1);
}

// ---------- 房間 / 牌局狀態 ----------
export function newRoom(code) {
  return {
    code, mode: 'bridge', phase: 'lobby', seats: [null, null, null, null],
    board: 0, totals: { ns: 0, ew: 0 }, history: [],
  };
}

export function seatOfToken(st, token) {
  return st.seats.findIndex(p => p && !p.bot && p.token === token);
}

export function join(st, token, name) {
  name = String(name || '').trim().slice(0, 10) || '玩家';
  let s = seatOfToken(st, token);
  if (s >= 0) { st.seats[s].name = name; return s; }
  if (st.phase === 'lobby') s = st.seats.findIndex(p => !p);
  else if (st.mode === 'big2') s = (st.b2active || [0, 1, 2, 3]).find(i => st.seats[i] && st.seats[i].bot) ?? -1;
  else s = st.seats.findIndex(p => !p || p.bot); // 牌局中：接手電腦的位置
  if (s < 0) return null;
  st.seats[s] = { name, token, bot: false };
  return s;
}

export function moveSeat(st, token, to) {
  if (st.phase !== 'lobby') throw new Error('牌局進行中不能換位');
  const from = seatOfToken(st, token);
  if (from < 0 || to < 0 || to > 3 || st.seats[to]) throw new Error('這個位置不能坐');
  st.seats[to] = st.seats[from];
  st.seats[from] = null;
}

export function leave(st, token) {
  const s = seatOfToken(st, token);
  if (s < 0) return;
  if (st.phase === 'lobby') st.seats[s] = null;
  else st.seats[s] = { name: '電腦' + SEAT_NAMES[s], bot: true };
  if (!st.seats.some(p => p && !p.bot)) { // 沒有真人了 → 回大廳
    Object.assign(st, newRoom(st.code), { totals: st.totals, history: st.history, board: st.board, mode: st.mode || 'bridge' });
  }
}

export function start(st) {
  if (st.phase !== 'lobby') throw new Error('已經開始了');
  if (!st.seats.some(p => p && !p.bot)) throw new Error('沒有玩家');
  st.seats = st.seats.map((p, i) => p || { name: '電腦' + SEAT_NAMES[i], bot: true });
  startBoard(st);
}

export function startBoard(st) {
  st.board += 1;
  st.dealer = (st.board - 1) % 4;
  st.hands = deal();
  st.dealt = st.hands.map(h => h.slice());
  st.auction = [];
  st.contract = null;
  st.turn = st.dealer;
  st.trick = [];
  st.tricks = [];
  st.won = [0, 0];
  st.result = null;
  st.phase = 'bidding';
}

export function call(st, seat, c) {
  if (st.phase !== 'bidding' || st.turn !== seat) throw new Error('還沒輪到你');
  if (!legalCalls(st, seat).includes(c)) throw new Error('這個叫品不合法');
  st.auction.push({ seat, call: c });
  const d = auctionDone(st.auction);
  if (d === 'passout') return finishBoard(st);
  if (d === 'done') {
    const last = lastBidInfo(st.auction);
    let dbl = 0;
    for (const a of st.auction.slice(last.idx + 1)) { if (a.call === 'X') dbl = 1; if (a.call === 'XX') dbl = 2; }
    const side = last.seat % 2;
    const declarer = st.auction.find(a => a.seat % 2 === side && isBid(a.call) && parseBid(a.call).strain === last.strain).seat;
    st.contract = { level: last.level, strain: last.strain, dbl, declarer };
    st.phase = 'playing';
    st.turn = (declarer + 1) % 4;
    return;
  }
  st.turn = (seat + 1) % 4;
}

export function play(st, seat, card) {
  if (st.phase !== 'playing' || st.turn !== seat || st.trick.length === 4) throw new Error('還沒輪到你');
  if (!legalCards(st, seat).includes(card)) throw new Error('必須跟出同花色');
  st.hands[seat] = st.hands[seat].filter(c => c !== card);
  st.trick.push({ seat, card });
  if (st.trick.length < 4) st.turn = (seat + 1) % 4;
  else st.turn = null; // 等待收墩
}

// 一墩出滿四張後，由伺服器延遲呼叫
export function collectTrick(st) {
  if (st.trick.length !== 4) return;
  const trump = st.contract.strain === 4 ? null : st.contract.strain;
  const w = trickWinner(st.trick, trump);
  st.tricks.push({ leader: st.trick[0].seat, cards: st.trick, winner: w });
  st.won[w % 2] += 1;
  st.trick = [];
  st.turn = w;
  if (st.tricks.length === 13) finishBoard(st);
}

function finishBoard(st) {
  const rec = {
    board: st.board, dealer: st.dealer, vul: vulOf(st.board),
    names: st.seats.map(p => p.name),
    hands: st.dealt, auction: st.auction, contract: st.contract,
    tricks: st.tricks, declTricks: null, diff: null, nsScore: 0,
  };
  if (st.contract) {
    const c = st.contract;
    const declTricks = st.won[c.declarer % 2];
    const sc = scoreContract(c.level, c.strain, c.dbl, isVul(st.board, c.declarer), declTricks);
    rec.declTricks = declTricks;
    rec.diff = declTricks - (c.level + 6);
    rec.nsScore = c.declarer % 2 === 0 ? sc : -sc;
    if (rec.nsScore > 0) st.totals.ns += rec.nsScore; else st.totals.ew -= rec.nsScore;
  }
  st.history.push(rec);
  st.result = rec;
  st.phase = 'result';
  st.turn = null;
}

export function nextBoard(st) {
  if (st.phase !== 'result') throw new Error('這副還沒結束');
  startBoard(st);
}

// ---------- 自動步驟（電腦、斷線代打、收墩） ----------
// 回傳毫秒數（多久後要執行 autoStep），或 null
export function pendingDelay(st, online, offSince = {}, now = Date.now()) {
  if (st.phase === 'playing' && st.trick.length === 4) return 1300;
  if ((st.phase === 'bidding' || st.phase === 'playing') && st.turn != null) {
    const p = st.seats[st.turn];
    if (p.bot) return st.phase === 'bidding' ? 700 : 750;
    if (!online.has(st.turn)) { // 斷線：等 20 秒，之後電腦正常速度代打
      const since = offSince[st.turn] ?? now;
      return Math.max(750, 20000 - (now - since));
    }
  }
  return null;
}

export function autoStep(st, online) {
  if (st.phase === 'playing' && st.trick.length === 4) return collectTrick(st), true;
  if (!(st.phase === 'bidding' || st.phase === 'playing') || st.turn == null) return false;
  const s = st.turn, p = st.seats[s];
  if (!p.bot && online.has(s)) return false;
  if (st.phase === 'bidding') call(st, s, botCall(st, s));
  else play(st, s, botPlay(st, s));
  return true;
}

// ---------- 電腦叫牌 ----------
export function botCall(st, seat) {
  const h = st.hands[seat], hc = hcp(h);
  const L = [0, 1, 2, 3].map(s => h.filter(c => suitOf(c) === s).length);
  const bal = L.every(x => x >= 2) && L.filter(x => x === 2).length <= 1;
  const A = st.auction;
  const last = lastBidInfo(A);
  const partner = (seat + 2) % 4;
  const legal = legalCalls(st, seat);
  const can = c => legal.includes(c);
  const bidsBy = s => A.filter(a => a.seat === s && isBid(a.call)).map(a => parseBid(a.call));
  const cheapest = strain => {
    for (let l = 1; l <= 7; l++) if (can(l + SC[strain])) return { call: l + SC[strain], level: l };
    return null;
  };
  const longest = (excl = -1) => [3, 2, 1, 0].filter(s => s !== excl).reduce((b, s) => L[s] > L[b] ? s : b, excl === 3 ? 2 : 3);

  if (!last) { // 開叫
    if (hc >= 15 && hc <= 17 && bal) return '1N';
    if (hc >= 20 && hc <= 21 && bal) return '2N';
    if (hc >= 12) {
      let s;
      if (L[3] >= 5 && L[3] >= L[2]) s = 3;
      else if (L[2] >= 5) s = 2;
      else s = (L[1] >= 4 && L[1] >= L[0]) ? 1 : 0;
      return '1' + SC[s];
    }
    if (hc >= 6 && hc <= 10) for (const s of [3, 2, 1]) if (L[s] >= 6) return '2' + SC[s];
    return 'P';
  }

  const my = bidsBy(seat), pb = bidsBy(partner);
  const pDoubled = A.some(a => a.seat === partner && a.call === 'X');
  const firstBid = A.find(a => isBid(a.call));

  if (pb.length === 0 && !pDoubled) {
    if (my.length) return 'P';
    // 對方開叫，競叫
    if (hc >= 15 && hc <= 18 && bal && can('1N')) return '1N';
    const s = longest();
    if (L[s] >= 5 && hc >= 9) { const c = cheapest(s); if (c && c.level <= 2) return c.call; }
    if (hc >= 13 && last.strain < 4 && L[last.strain] <= 1 && can('X')) return 'X';
    return 'P';
  }

  // 同伴有表態
  let pEst = 13, pSuit = null, pSuitLen = 0;
  if (pb.length) {
    const f = pb[0];
    const partnerOpened = firstBid && firstBid.seat === partner;
    const partnerResponded = my.length && A.findIndex(a => a.seat === seat && isBid(a.call)) < A.findIndex(a => a.seat === partner && isBid(a.call));
    if (f.strain === 4) pEst = f.level === 1 ? 16 : f.level === 2 ? 20 : 12;
    else if (partnerOpened) pEst = f.level === 2 ? 8 : 13;
    else if (partnerResponded) pEst = f.level >= 4 ? 13 : 8;
    else pEst = 10;
    const suits = pb.filter(b => b.strain < 4);
    if (suits.length) {
      pSuit = suits[0].strain;
      pSuitLen = suits.filter(b => b.strain === pSuit).length >= 2 ? 5 : (partnerOpened && f.level === 2 ? 6 : 4);
    }
  }
  const total = hc + pEst;
  let strain = 4;
  const mySuits = my.filter(b => b.strain < 4).map(b => b.strain);
  if (pDoubled && !pb.length) strain = longest(last.strain);
  else if (pSuit != null && L[pSuit] + pSuitLen >= 8) strain = pSuit;
  else if (mySuits.length && pb.some(b => b.strain === mySuits[0])) strain = mySuits[0];
  else { const s = longest(); if (L[s] >= 6) strain = s; else if (L[s] >= 5 && s >= 2 && !my.length) strain = s; }

  const game = strain === 4 ? 3 : strain >= 2 ? 4 : 5;
  if (strain < 2 && total >= 25 && total < 29 && bal) strain = 4;
  let target;
  if (total >= 33) target = 6;
  else if (total >= 25) target = strain === 4 ? 3 : game;
  else if (total >= 23) target = strain === 4 ? 2 : 3;
  else if (total >= 20) target = 2;
  else target = 1;
  const c = cheapest(strain);
  if (pDoubled && !pb.length && !my.length && c && c.level <= 3) return c.call; // 回答技術性加倍
  if (c && c.level <= target) return c.call;
  return 'P';
}

// ---------- 電腦打牌 ----------
export function botPlay(st, seat) {
  const legal = legalCards(st, seat);
  if (legal.length === 1) return legal[0];
  const trump = st.contract.strain === 4 ? null : st.contract.strain;
  const hand = st.hands[seat];
  const played = new Set([...st.tricks.flatMap(t => t.cards.map(x => x.card)), ...st.trick.map(x => x.card)]);
  const boss = c => {
    for (let r = rankOf(c) + 1; r < 13; r++) {
      const x = suitOf(c) * 13 + r;
      if (!played.has(x) && !hand.includes(x)) return false;
    }
    return true;
  };
  const low = a => a.reduce((x, y) => rankOf(y) < rankOf(x) ? y : x);
  const high = a => a.reduce((x, y) => rankOf(y) > rankOf(x) ? y : x);
  const lowDiscard = a => { const nt = a.filter(c => suitOf(c) !== trump); return low(nt.length ? nt : a); };
  const declSide = st.contract.declarer % 2, mine = seat % 2 === declSide;

  if (st.trick.length === 0) {
    const bySuit = [0, 1, 2, 3].map(s => legal.filter(c => suitOf(c) === s));
    if (mine && trump != null && bySuit[trump].length) {
      let out = 0;
      for (let r = 0; r < 13; r++) { const x = trump * 13 + r; if (!played.has(x) && !hand.includes(x)) out++; }
      if (out > 0) { const b = bySuit[trump].filter(boss); if (b.length) return high(b); if (out >= 3) return high(bySuit[trump]); }
    }
    const bosses = legal.filter(c => boss(c) && (trump == null || suitOf(c) !== trump || mine));
    if (bosses.length) return high(bosses);
    let best = null;
    for (let s = 0; s < 4; s++) if (s !== trump && bySuit[s].length && (!best || bySuit[s].length > best.length)) best = bySuit[s];
    return low(best || legal);
  }

  const t = st.trick;
  let w = t[0];
  for (const x of t.slice(1)) if (beats(x.card, w.card, trump)) w = x;
  const partnerWin = w.seat === (seat + 2) % 4;
  const lastToPlay = t.length === 3;
  const following = suitOf(legal[0]) === suitOf(t[0].card);
  if (partnerWin && (lastToPlay || boss(w.card))) return lowDiscard(legal);
  const canBeat = legal.filter(c => beats(c, w.card, trump));
  if (canBeat.length) {
    if (!following) return low(canBeat); // 用最小的王牌王吃
    if (lastToPlay) return low(canBeat);
    const bs = canBeat.filter(boss);
    if (bs.length) return low(bs);
    if (t.length === 1) return low(legal); // 第二家出小
    return low(canBeat);
  }
  return lowDiscard(legal);
}

// ---------- 給每位玩家看的畫面資料 ----------
export function viewFor(st, seat, online) {
  const v = {
    t: 'state', mode: st.mode || 'bridge', you: seat, code: st.code, phase: st.phase, board: st.board,
    players: st.seats.map((p, i) => p ? { name: p.name, bot: !!p.bot, online: !!p.bot || online.has(i) } : null),
    totals: st.totals, history: st.history,
  };
  if (st.phase === 'lobby') return v;
  Object.assign(v, {
    dealer: st.dealer, vul: vulOf(st.board), auction: st.auction, contract: st.contract,
    turn: st.turn, trick: st.trick, lastTrick: st.tricks.length ? st.tricks[st.tricks.length - 1] : null,
    won: st.won, counts: st.hands.map(h => h.length), result: st.result,
    hand: seat != null && seat >= 0 ? st.hands[seat] : [],
  });
  if (seat != null && seat >= 0 && st.turn === seat) {
    if (st.phase === 'bidding') v.legal = legalCalls(st, seat);
    if (st.phase === 'playing' && st.trick.length < 4) v.legal = legalCards(st, seat);
  }
  return v;
}
