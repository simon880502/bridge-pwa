import * as G from '../src/game.js';
const st = G.newRoom('1234');
G.join(st,'t1','小明');
G.start(st);
const online=new Set();
let made=0,down=0,pass=0,contracts={};
for(let b=0;b<2000;b++){
  let guard=0;
  while(st.phase!=='result'){ if(!G.autoStep(st,online)) throw new Error('stuck '+st.phase); if(++guard>500) throw 'loop'; }
  const r=st.result;
  // sanity
  if(r.contract){ const tot=r.tricks.length; if(tot!==13) throw 'tricks'; r.diff>=0?made++:down++; const k=r.contract.level+G.SC[r.contract.strain]; contracts[r.contract.level]=(contracts[r.contract.level]||0)+1;}
  else pass++;
  // every card played exactly once
  if(r.contract){const all=r.tricks.flatMap(t=>t.cards.map(x=>x.card)); if(new Set(all).size!==52) throw 'cards';}
  G.nextBoard(st);
}
console.log({made,down,pass,contracts,totals:st.totals});
// scoring checks
const S=G.scoreContract;
console.assert(S(4,3,0,false,10)===420, '4S');
console.assert(S(3,4,0,false,9)===400,'3NT');
console.assert(S(1,4,0,false,8)===120,'1NT+1');
console.assert(S(4,2,1,true,8)===-500,'4Hx-2 V');
console.assert(S(6,3,0,true,12)===1430,'6S V');
console.assert(S(2,0,1,false,8)===180,'2Cx');
console.log('score ok');
