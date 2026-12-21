import WebSocket from 'ws';
const code=process.argv[2]||"4321";
function client(name, token){
  const ws=new WebSocket(`ws://127.0.0.1:8787/ws/${code}`);
  const c={ws,name,last:null,errs:[]};
  ws.on('open',()=>ws.send(JSON.stringify({t:'join',token,name})));
  ws.on('message',d=>{const m=JSON.parse(d); if(m.t==='err') c.errs.push(m.msg); else c.last=m; c.onState&&c.onState(m);});
  return c;
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const a=client('阿明','tokA'), b=client('小華','tokB');
await sleep(800);
console.log('lobby seats', a.last.players.map(p=>p&&p.name), 'a.you',a.last.you,'b.you',b.last.you);
a.ws.send(JSON.stringify({t:'seat',seat:2})); await sleep(300);
console.log('after move a.you', a.last.you);
// both humans auto-play legal moves (first legal)
for(const c of [a,b]) c.onState=m=>{
  if(m.turn===m.you && m.legal && m.legal.length){
    const mv = m.phase==='bidding' ? (m.legal.includes('P')&&m.auction.length>2?'P':m.legal[1]) : m.legal[m.legal.length-1];
    setTimeout(()=>c.ws.send(JSON.stringify(m.phase==='bidding'?{t:'call',call:mv}:{t:'play',card:mv})),50);
  }
};
a.ws.send(JSON.stringify({t:'start'}));
await sleep(500);
console.log('phase',a.last.phase,'hand size',a.last.hand.length,'others counts',a.last.counts, 'b sees a hand?', JSON.stringify(b.last).includes(JSON.stringify(a.last.hand)));
// disconnect b mid-game, bot should take over after 20s
await sleep(4000);
b.ws.close(); console.log('b closed at phase', a.last.phase, 'players', a.last.players.map(p=>p.name+(p.online?'':'(off)')));
let t0=Date.now();
while(a.last.phase!=='result' && Date.now()-t0<150000) await sleep(500);
console.log('DBG', JSON.stringify({turn:a.last.turn,you:a.last.you,legal:a.last.legal,trick:a.last.trick,players:a.last.players,won:a.last.won}));
console.log('final phase', a.last.phase, 'result', JSON.stringify(a.last.result&&{contract:a.last.result.contract,declTricks:a.last.result.declTricks,diff:a.last.result.diff,ns:a.last.result.nsScore}), 'totals',a.last.totals, 'history',a.last.history.length);
// reconnect b with same token → same seat
const b2=client('小華','tokB'); await sleep(800);
console.log('b2 seat', b2.last.you, 'errs', a.errs, b.errs);
// next board
a.ws.send(JSON.stringify({t:'next'})); await sleep(500);
console.log('board', a.last.board, a.last.phase);
// third human joins mid-game -> replaces a bot
const c=client('阿珍','tokC'); await sleep(800);
console.log('c seat', c.last.you, c.last.players.map(p=>p.name));
process.exit(0);
