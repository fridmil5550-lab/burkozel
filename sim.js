const {Game,sum}=require('./game');
let games=0,rounds=0,trumpRevealed=0,stuck=0,bura=0;
for(const size of [2,4,6,8]) for(let g=0;g<300;g++){
  const G=new Game(size,Array.from({length:size},(_,i)=>'B'+i)); G.startRound(); games++;
  let guard=0;
  while(G.phase!=='gameOver'&&guard++<5000){
    if(G.phase==='play'){ if(!G.trick.plays.length&&G.activeSeats().some(x=>G.isBura(G.hands[x]))){console.log('MISSED BURA');stuck++;} const s=G.turn; const mv=G.botMove(s); const e=G.play(s,mv); if(e){console.log('ERR',e,size);stuck++;break;} }
    else if(G.phase==='bura'){ const L=G.trick.leader,b=G.trick.plays[0].cards; if(b.length!==4||new Set(b.map(c=>c.s)).size!==1)stuck++; G.giveBura(); if(G.trick.best.seat!==L||G.activeSeats().some(x=>G.hands[x].length))stuck++; bura++; G.collect(); if(G.phase==='play'&&G.hands[L].length&&G.turn!==L)stuck++; }
    else if(G.phase==='trickDone'){ G.collect(); }
    else if(G.phase==='roundEnd'){ rounds++; const tot=G.lastResult.teams.filter(t=>!t.out||t.outNow).reduce((a,t)=>a+t.points,0);
      const cards=G.teams.reduce((a,t)=>a+t.pile.length,0); if(cards!==36||tot!==120){console.log('BAD',cards,tot);stuck++;}
      if(G.lastResult.trump)trumpRevealed++; G.events=[]; G.startRound(); }
  }
  if(G.phase!=='gameOver'){stuck++;console.log('notover',size,G.phase);}
}
console.log({games,rounds,trumpRevealed,stuck,bura});
