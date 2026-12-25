// Avtomatik sinov: node sim.js
const {Game}=require('./game');
let games=0,rounds=0,stuck=0,bura=0,beaten=0,covered=0;
const bad=m=>{stuck++;console.log('XATO',m);};
for(const size of [2,4,6,8]) for(let g=0;g<400;g++){
  const G=new Game(size,Array.from({length:size},(_,i)=>'B'+i)); G.startRound(); games++;
  let guard=0;
  while(G.phase!=='gameOver'&&guard++<8000){
    if(G.phase==='play'){
      if(!G.trick.plays.length&&G.activeSeats().some(x=>G.isBura(G.hands[x]))) bad('bura oçilmadi');
      const s=G.turn, b=G.trick.bura, cover=b&&Math.random()<.3;
      if(b&&!G.canBeat(G.trick.best.cards,G.hands[s])) bad('urolmaydiganga navbat berildi');
      const e=G.play(s,G.botMove(s),cover); if(e){bad(e);break;}
      if(b){ if(cover)covered++; else {beaten++; if(G.trick.best.seat!==s&&!G.trick.plays.some(p=>p.seat===s&&p.beat)) bad('uriş hisoblanmadi');} }
    }
    else if(G.phase==='bura'){ bura++; if(!G.isBura(G.trick.plays[0].cards)) bad('bura emas'); G.answerBura(); }
    else if(G.phase==='trickDone'){
      const b=G.trick.bura,w=G.trick.best.seat; if(b&&G.activeSeats().some(x=>G.hands[x].length)) bad('kimdadir karta qoldi');
      const d=G.deck.length; G.collect();
      if(b&&d&&G.phase==='play'&&G.turn!==w) bad('olgan yurmayapti');
    }
    else if(G.phase==='roundEnd'){ rounds++;
      const cards=G.teams.reduce((a,t)=>a+t.pile.length,0),tot=G.lastResult.teams.reduce((a,t)=>a+t.points,0);
      if(cards!==36||tot!==120) bad('hisob '+cards+' '+tot);
      G.events=[]; G.startRound(); }
  }
  if(G.phase!=='gameOver') bad('tugamadi '+size+' '+G.phase);
}
console.log({games,rounds,bura,beaten,covered,stuck});
