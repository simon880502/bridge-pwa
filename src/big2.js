// 大老二（台灣常見規則）
// 牌：0..51，花色 = floor(c/13)（0♣ 1♦ 2♥ 3♠），點 = c%13（0='2', 1='3', … 12='A'）
// 大小：3 < 4 < … < K < A < 2；同點比花色 ♣ < ♦ < ♥ < ♠
// 牌型：單張、對子、五張（順子 < 同花 < 葫蘆 < 鐵支 < 同花順）
// 鐵支、同花順可以壓單張或對子
// 持有梅花 3 的人先出，第一手必須包含梅花 3（2 人桌各發 13 張，由拿到最小牌的人先出）
// 計分：一人出完，其他人剩幾張扣幾分；剩 10–12 張扣兩倍，13 張扣三倍

export const SEAT_NAMES = ['北', '東', '南', '西'];
export const CLUB3 = 1;
const suitOf = c => Math.floor(c / 13);
const natOf = c => c % 13;
const bigRank = n => (n === 0 ? 12 : n - 1); // 3→0 … A→11, 2→12
export const val = c => bigRank(natOf(c)) * 4 + suitOf(c);
export const sortB2 = h => h.slice().sort((a, b) => val(a) - val(b));

export const TYPE_NAMES = { single: '單張', pair: '對子', straight: '順子', flush: '同花', fullhouse: '葫蘆', four: '鐵支', sflush: '同花順' };
const FIVE_CAT = { straight: 1, flush: 2, fullhouse: 3, four: 4, sflush: 5 };

function straightKey(cards) {
  const nats = [...new Set(cards.map(natOf))].sort((a, b) => a - b);
  if (nats.length !== 5) return null;
  const s = nats.join(',');
  const suitOfNat = n => suitOf(cards.find(c => natOf(c) === n));
  if (s === '0,1,2,3,4') return 20 * 4 + suitOfNat(0);  // 2-3-4-5-6 最大
  if (s === '0,1,2,3,12') return 19 * 4 + suitOfNat(0); // A-2-3-4-5 第二大
  if (nats[0] >= 1 && nats[4] - nats[0] === 4) return nats[4] * 4 + suitOfNat(nats[4]); // 3-7 … 10-A
  return null;
}

export function classify(cards) {
  const n = cards.length;
  if (new Set(cards).size !== n) return null;
  const vals = cards.map(val);
  if (n === 1) return { type: 'single', size: 1, key: vals[0] };
  if (n === 2) {
    if (natOf(cards[0]) !== natOf(cards[1])) return null;
    return { type: 'pair', size: 2, key: Math.max(...vals) };
  }
  if (n !== 5) return null;
  const counts = {};
  for (const c of cards) counts[natOf(c)] = (counts[natOf(c)] || 0) + 1;
  const groups = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const flush = cards.every(c => suitOf(c) === suitOf(cards[0]));
  const sk = straightKey(cards);
  if (flush && sk != null) return { type: 'sflush', size: 5, key: sk };
  if (groups[0][1] === 4) return { type: 'four', size: 5, key: bigRank(+groups[0][0]) };
  if (groups[0][1] === 3 && groups[1][1] === 2) return { type: 'fullhouse', size: 5, key: bigRank(+groups[0][0]) };
  if (flush) return { type: 'flush', size: 5, key: suitOf(cards[0]) * 100 + Math.max(...vals) };
  if (sk != null) return { type: 'straight', size: 5, key: sk };
  return null;
}

const isBomb = c => c.type === 'four' || c.type === 'sflush';

export function beats(nw, cur) {
  if (!cur) return true;
  if (nw.size === 5 && cur.size < 5) return isBomb(nw);
  if (nw.size !== cur.size) return false;
  if (nw.size === 5) {
    const a = FIVE_CAT[nw.type], b = FIVE_CAT[cur.type];
    return a > b || (a === b && nw.key > cur.key);
  }
  return nw.key > cur.key;
}

// ---------- 遊戲流程 ----------
// 人數：3 人桌或 4 人桌（真人 1–4 位，其餘電腦補）
export function start(st) {
  if (st.phase !== 'lobby') throw new Error('已經開始了');
  const humans = st.seats.filter(p => p && !p.bot).length;
  if (!humans) throw new Error('沒有玩家');
  const size = [2, 3].includes(st.b2size) ? st.b2size : 4;
  if (humans > size) throw new Error(`${size} 人桌最多 ${size} 位真人，現在有 ${humans} 位`);
  // 先放真人的位置，再補空位（2 人桌優先坐對面）
  const active = [];
  st.seats.forEach((p, i) => { if (p && !p.bot) active.push(i); });
  const prefer = active.length ? [(active[0] + 2) % 4, (active[0] + 1) % 4, (active[0] + 3) % 4] : [0, 2, 1, 3];
  for (const i of [...prefer, 0, 1, 2, 3]) if (active.length < size && !active.includes(i)) active.push(i);
  active.sort((a, b) => a - b);
  st.b2active = active;
  st.seats = st.seats.map((p, i) => (active.includes(i) ? (p && !p.bot ? p : { name: '電腦' + SEAT_NAMES[i], bot: true }) : null));
  st.b2scores = st.b2scores || [0, 0, 0, 0];
  st.b2history = st.b2history || [];
  st.b2game = st.b2game || 0;
  startGame(st);
}

export function startGame(st) {
  const d = [...Array(52).keys()];
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  const act = st.b2active || [0, 1, 2, 3];
  const hands = [[], [], [], []];
  if (act.length === 4) d.forEach((c, i) => hands[i % 4].push(c));
  else if (act.length === 3) { // 3 人：每人 17 張，剩下 1 張給拿到梅花 3 的人
    d.slice(0, 51).forEach((c, i) => hands[act[i % 3]].push(c));
    const extra = d[51];
    const holder = extra === CLUB3 ? act[0] : act.find(s => hands[s].includes(CLUB3));
    hands[holder].push(extra);
  } else { // 2 人：每人 13 張，其餘 26 張不用
    d.slice(0, 26).forEach((c, i) => hands[act[i % 2]].push(c));
  }
  // 誰先出：拿到最小那張牌的人（3、4 人桌一定是梅花 3）
  const dealtAll = hands.flat();
  const firstCard = dealtAll.reduce((m, c) => (val(c) < val(m) ? c : m), dealtAll[0]);
  st.b2game += 1;
  st.b2 = {
    hands: hands.map(sortB2), dealt: null, turn: 0, last: null, passes: 0, first: true, log: [], result: null, active: act, firstCard,
  };
  st.b2.dealt = st.b2.hands.map(h => h.slice());
  st.b2.turn = st.b2.hands.findIndex(h => h.includes(firstCard));
  st.phase = 'b2play';
}

const cardName = c => ['♣', '♦', '♥', '♠'][suitOf(c)] + '23456789TJQKA'[natOf(c)].replace('T', '10');
const nextSeat = (g, s) => { const a = g.active || [0, 1, 2, 3]; return a[(a.indexOf(s) + 1) % a.length]; };

export function legalCheck(st, seat, cards) {
  const g = st.b2;
  if (st.phase !== 'b2play' || g.turn !== seat) throw new Error('還沒輪到你');
  if (!Array.isArray(cards) || !cards.length) throw new Error('請先選牌');
  cards = cards.map(Number);
  if (!cards.every(c => g.hands[seat].includes(c))) throw new Error('你沒有這張牌');
  const combo = classify(cards);
  if (!combo) throw new Error('不是合法的牌型');
  const fc = g.firstCard ?? CLUB3;
  if (g.first && !cards.includes(fc)) throw new Error(`第一手要包含 ${cardName(fc)}`);
  const cur = g.last ? g.last.combo : null;
  if (!beats(combo, cur)) throw new Error(cur ? '要出同樣張數、而且比桌上大的牌' : '不是合法的牌型');
  return { cards, combo };
}

export function play(st, seat, cardsIn) {
  const g = st.b2;
  const { cards, combo } = legalCheck(st, seat, cardsIn);
  g.hands[seat] = g.hands[seat].filter(c => !cards.includes(c));
  const sorted = sortB2(cards);
  g.last = { seat, cards: sorted, combo };
  g.passes = 0;
  g.first = false;
  g.log.push({ seat, cards: sorted, type: combo.type });
  if (!g.hands[seat].length) return finish(st, seat);
  g.turn = nextSeat(g, seat);
}

export function pass(st, seat) {
  const g = st.b2;
  if (st.phase !== 'b2play' || g.turn !== seat) throw new Error('還沒輪到你');
  if (!g.last) throw new Error('你是這一輪的首家，要出牌');
  g.log.push({ seat, cards: null });
  g.passes += 1;
  g.turn = nextSeat(g, seat);
  if (g.passes === (g.active || [0, 1, 2, 3]).length - 1) { // 其他三家都過 → 剛出牌的人重新開一輪
    g.turn = g.last.seat;
    g.last = null;
    g.passes = 0;
    g.log.push({ seat: g.turn, newRound: true });
  }
}

export function penaltyFor(n) { return n * (n >= 13 ? 3 : n >= 10 ? 2 : 1); }

function finish(st, winner) {
  const g = st.b2;
  const left = g.hands.map(h => h.length);
  const act = g.active || [0, 1, 2, 3];
  const pen = left.map((n, i) => (i === winner || !act.includes(i) ? 0 : penaltyFor(n)));
  const gain = pen.reduce((a, b) => a + b, 0);
  const delta = pen.map((p, i) => (i === winner ? gain : -p));
  delta.forEach((d, i) => { st.b2scores[i] += d; });
  const rec = {
    game: st.b2game, names: st.seats.map(p => (p ? p.name : '')), hands: g.dealt, log: g.log,
    winner, left, delta, leftHands: g.hands.map(h => h.slice()), active: act,
  };
  st.b2history.push(rec);
  if (st.b2history.length > 30) st.b2history.shift();
  g.result = rec;
  g.turn = null;
  st.phase = 'b2result';
}

export function next(st) {
  if (st.phase !== 'b2result') throw new Error('這局還沒結束');
  startGame(st);
}

// ---------- 電腦 ----------
function combosOf(hand) {
  const out = [];
  for (const c of hand) out.push([c]);
  for (let i = 0; i < hand.length; i++) for (let j = i + 1; j < hand.length; j++) if (natOf(hand[i]) === natOf(hand[j])) out.push([hand[i], hand[j]]);
  const n = hand.length;
  if (n >= 5) {
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++)
      for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) {
        const k = [hand[a], hand[b], hand[c], hand[d], hand[e]];
        if (classify(k)) out.push(k);
      }
  }
  return out.map(cards => ({ cards, combo: classify(cards) }));
}
const strength = x => (x.combo.size === 5 ? FIVE_CAT[x.combo.type] * 10000 : 0) + x.combo.key;

export function botMove(st, seat) {
  const g = st.b2;
  const hand = g.hands[seat];
  const cur = g.last ? g.last.combo : null;
  let all = combosOf(hand).filter(x => beats(x.combo, cur));
  if (g.first) all = all.filter(x => x.cards.includes(g.firstCard ?? CLUB3));
  const act = g.active || [0, 1, 2, 3];
  const danger = act.some(s => s !== seat && g.hands[s].length <= 3);
  const nextLow = g.hands[nextSeat(g, seat)].length === 1;
  if (!cur) { // 首家
    const lowest = hand[0];
    let pool = all.filter(x => x.cards.includes(lowest) && !isBomb(x.combo));
    if (!pool.length) pool = all;
    if (nextLow) { // 下家只剩一張：不出單張，或出最大單張
      const multi = all.filter(x => x.combo.size > 1);
      if (multi.length) return multi.sort((a, b) => b.combo.size - a.combo.size || strength(a) - strength(b))[0].cards;
      return [hand[hand.length - 1]];
    }
    pool.sort((a, b) => b.combo.size - a.combo.size || strength(a) - strength(b));
    return pool[0].cards;
  }
  // 跟牌
  let pool = all.filter(x => x.combo.size === cur.size && !isBomb(x.combo));
  if (!pool.length && danger) pool = all.filter(x => isBomb(x.combo));
  if (!pool.length) return null;
  pool.sort((a, b) => strength(a) - strength(b));
  if (cur.size === 1 && nextLow) return pool[pool.length - 1].cards;
  // 手上牌還多時，不輕易用 2 壓單張
  const pick = pool[0];
  if (!danger && hand.length > 6 && cur.size === 1 && natOf(pick.cards[0]) === 0 && Math.random() < 0.5) return null;
  return pick.cards;
}

// ---------- 自動 / 畫面 ----------
export function pendingDelay(st, online, offSince = {}, now = Date.now()) {
  if (st.phase !== 'b2play' || st.b2.turn == null) return null;
  const p = st.seats[st.b2.turn];
  if (p.bot) return 900;
  if (!online.has(st.b2.turn)) {
    const since = offSince[st.b2.turn] ?? now;
    return Math.max(900, 20000 - (now - since));
  }
  return null;
}

export function autoStep(st, online) {
  if (st.phase !== 'b2play') return false;
  const s = st.b2.turn, p = st.seats[s];
  if (s == null || (!p.bot && online.has(s))) return false;
  const mv = botMove(st, s);
  if (mv) play(st, s, mv); else pass(st, s);
  return true;
}

export function viewFor(st, seat, online, base) {
  const g = st.b2;
  return Object.assign(base, {
    game: st.b2game, scores: st.b2scores || [0, 0, 0, 0], history: st.b2history || [],
    hand: seat != null && seat >= 0 ? g.hands[seat] : [],
    counts: g.hands.map(h => h.length), turn: g.turn,
    last: g.last ? { seat: g.last.seat, cards: g.last.cards, type: g.last.combo.type } : null,
    first: g.first, firstCard: g.firstCard ?? CLUB3, recent: g.log.slice(-6), result: g.result, active: g.active || [0, 1, 2, 3], size: (g.active || [0, 1, 2, 3]).length,
  });
}
