import * as B from '../src/big2.js';
import * as G from '../src/game.js';
const C = (s, r) => s * 13 + '23456789TJQKA'.indexOf(r); // s:0♣1♦2♥3♠
const cl = a => B.classify(a);
const eq = (a, b, m) => { if (a !== b) { console.log('FAIL', m, a, b); process.exitCode = 1; } };
// 牌型
eq(cl([C(0,'3')]).type,'single','single');
eq(cl([C(0,'3'),C(1,'3')]).type,'pair','pair');
eq(cl([C(0,'3'),C(1,'4')]),null,'bad pair');
eq(cl([C(0,'3'),C(1,'4'),C(2,'5'),C(3,'6'),C(0,'7')]).type,'straight','straight');
eq(cl([C(0,'T'),C(1,'J'),C(2,'Q'),C(3,'K'),C(0,'A')]).type,'straight','10-A');
eq(cl([C(0,'J'),C(1,'Q'),C(2,'K'),C(3,'A'),C(0,'2')]),null,'JQKA2 not straight');
eq(cl([C(0,'A'),C(1,'2'),C(2,'3'),C(3,'4'),C(0,'5')]).type,'straight','A2345');
eq(cl([C(2,'3'),C(2,'8'),C(2,'9'),C(2,'K'),C(2,'5')]).type,'flush','flush');
eq(cl([C(0,'3'),C(1,'3'),C(2,'3'),C(3,'9'),C(0,'9')]).type,'fullhouse','fh');
eq(cl([C(0,'3'),C(1,'3'),C(2,'3'),C(3,'3'),C(0,'9')]).type,'four','four');
eq(cl([C(3,'3'),C(3,'4'),C(3,'5'),C(3,'6'),C(3,'7')]).type,'sflush','sf');
eq(cl([C(0,'3'),C(1,'3'),C(2,'3')]),null,'triple invalid');
// 大小
const b = (x, y) => B.beats(cl(x), cl(y));
eq(b([C(0,'2')],[C(3,'A')]), true, '2>A');
eq(b([C(0,'3')],[C(3,'A')]), false, '3<A');
eq(b([C(3,'5')],[C(2,'5')]), true, 'spade>heart');
eq(b([C(0,'2'),C(1,'2')],[C(2,'A'),C(3,'A')]), true, 'pair2>pairA');
eq(b([C(0,'2'),C(1,'3'),C(2,'4'),C(3,'5'),C(0,'6')],[C(0,'T'),C(1,'J'),C(2,'Q'),C(3,'K'),C(1,'A')]), true, '23456 biggest');
eq(b([C(0,'A'),C(1,'2'),C(2,'3'),C(3,'4'),C(0,'5')],[C(0,'T'),C(1,'J'),C(2,'Q'),C(3,'K'),C(1,'A')]), true, 'A2345 > 10-A');
eq(b([C(0,'3'),C(1,'3'),C(2,'3'),C(3,'3'),C(0,'9')],[C(3,'2')]), true, 'four beats single 2');
eq(b([C(0,'3'),C(1,'3'),C(2,'3'),C(3,'9'),C(0,'9')],[C(3,'2')]), false, 'fh not beat single');
eq(b([C(0,'3'),C(1,'3'),C(2,'3'),C(3,'9'),C(0,'9')],[C(0,'4'),C(1,'5'),C(2,'6'),C(3,'7'),C(0,'8')]), true, 'fh>straight');
// 全電腦模擬
const st = G.newRoom('1111'); st.mode = 'big2';
G.join(st, 'a', '阿明'); B.start(st);
const on = new Set(); let wins=[0,0,0,0], moves=0;
for (let g = 0; g < 500; g++) {
  let guard = 0;
  while (st.phase === 'b2play') { B.autoStep(st, on); moves++; if (++guard > 2000) throw new Error('loop'); }
  const r = st.b2.result;
  // 檢查：所有出過的牌 + 剩牌 = 52 張不重複
  const played = r.log.filter(x => x.cards).flatMap(x => x.cards);
  const all = [...played, ...r.leftHands.flat()];
  if (new Set(all).size !== 52 || all.length !== 52) throw new Error('card mismatch');
  if (!r.log[0].cards.includes(B.CLUB3)) throw new Error('first play no club3');
  if (r.delta.reduce((a, b) => a + b, 0) !== 0) throw new Error('score not zero-sum');
  wins[r.winner]++;
  B.next(st);
}
console.log('500 games ok', { wins, avgMoves: (moves / 500).toFixed(1), scores: st.b2scores });
// 3 人桌
const s3 = G.newRoom('2222'); s3.mode = 'big2'; s3.b2size = 3;
G.join(s3, 'a', '阿明'); G.join(s3, 'b', '小華'); B.start(s3);
let w3 = [0,0,0,0];
for (let g = 0; g < 300; g++) {
  let guard = 0;
  while (s3.phase === 'b2play') { B.autoStep(s3, new Set()); if (++guard > 3000) throw new Error('loop3'); }
  const r = s3.b2.result;
  const all = [...r.log.filter(x => x.cards).flatMap(x => x.cards), ...r.leftHands.flat()];
  if (new Set(all).size !== 52) throw new Error('3p cards');
  if (r.log.some(x => !r.active.includes(x.seat))) throw new Error('inactive seat played');
  if (r.delta.reduce((a, b) => a + b, 0) !== 0) throw new Error('3p zero-sum');
  w3[r.winner]++; B.next(s3);
}
console.log('3-player 300 games ok', { active: s3.b2active, seats: s3.seats.map(p => p && p.name), w3 });
// 2 人桌
const s2 = G.newRoom('3333'); s2.mode = 'big2'; s2.b2size = 2;
G.join(s2, 'a', '阿明'); B.start(s2);
let w2 = [0,0,0,0];
for (let g = 0; g < 300; g++) {
  let guard = 0;
  while (s2.phase === 'b2play') { B.autoStep(s2, new Set()); if (++guard > 3000) throw new Error('loop2'); }
  const r = s2.b2.result;
  if (r.active.length !== 2) throw new Error('2p active');
  const all = [...r.log.filter(x => x.cards).flatMap(x => x.cards), ...r.leftHands.flat()];
  if (new Set(all).size !== 26 || all.length !== 26) throw new Error('2p cards ' + all.length);
  if (!r.log[0].cards.includes(s2.b2.firstCard)) throw new Error('2p first card');
  if (r.delta.reduce((a, b) => a + b, 0) !== 0) throw new Error('2p zero-sum');
  w2[r.winner]++; B.next(s2);
}
console.log('2-player 300 games ok', { active: s2.b2active, seats: s2.seats.map(p => p && p.name), w2 });
