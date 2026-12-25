'use strict';
// Burkozel — o'zbekcha variant (Farxodjon qoidalari)
// - 2 o'yinchi (yakkama-yakka) yoki 4/6/8 o'yinchi (2/3/4 juft). Sheriklar qarama-qarshi o'tiradi.
// - 36 karta, har kimga 4 tadan. Keyingi karta ochiladi — 1-zot. Uning tagida bitta yopiq karta qoladi, qolganlari ustida turadi.
// - Oxirgi (yopiq) kartani olgan o'yinchi uni ochadi: uning masti 2-zot bo'ladi va 1-zot o'z kuchini yo'qotadi.
// - Kuch: 6 7 8 9 J Q K 10 A. Ballar: A 11, 10 10, K 4, Q 3, J 2 (jami 120).
// - Yurish: bir xil mastdagi 1, 2 yoki 3 karta.
// - Bura: kimningdir qo'lida 4 ta bir xil mast yig'ilsa, navbatidan qat'i nazar o'yin avtomatik to'xtaydi,
//   uning 4 kartasi stolga ochiladi. To'rttala kartani ura oladigan o'yinchi navbat bilan urishi (yoki yopishi) mumkin,
//   urolmaganlar kartasini avtomatik yopib beradi. Kim olsa — o'sha yuradi, kolodadan (bo'lsa) karta olinadi.
//   Bir vaqtda ikki kishida bura bo'lsa, navbati yaqinrog'i ochadi, ikkinchisi kuchi yetsa uradi.
// - Qolganlar navbat bilan aynan shuncha karta qo'yadi. Eng kuchli urgan oladi, urolmagan yopib beradi.
// - Raund oxiri: eng ko'p yiqqan tomon yutadi (0). Ulush = 120 / tomonlar soni (60, 40 yoki 30).
//   Qolganlar: karta olmagan 6, ulushning yarmidan kam 4, ulushdan kam 2, ulush yoki ko'p — 0.
// - Urishga kuchi yetsa ham o'yinchi xohlasa yopib berishi mumkin.
// - 12 jarimaga yetgan juftlik o'yindan chiqadi. Bitta juft qolganda o'yin tugaydi.

const SUITS = ['♠', '♣', '♥', '♦'];
const RANKS = ['6', '7', '8', '9', 'J', 'Q', 'K', '10', 'A'];
const PTS = { J: 2, Q: 3, K: 4, '10': 10, A: 11 };

const pts = c => PTS[c.r] || 0;
const sum = cs => cs.reduce((t, c) => t + pts(c), 0);
const ri = c => RANKS.indexOf(c.r);
const sameSuit = cs => cs.length > 0 && cs.every(c => c.s === cs[0].s);

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function perms(arr) {
  if (arr.length <= 1) return [arr.slice()];
  const out = [];
  arr.forEach((x, i) => { perms(arr.slice(0, i).concat(arr.slice(i + 1))).forEach(p => out.push([x].concat(p))); });
  return out;
}
function subsets(arr, k) {
  const out = [], n = arr.length;
  for (let m = 1; m < (1 << n); m++) {
    const s = []; for (let i = 0; i < n; i++) if (m & (1 << i)) s.push(arr[i]);
    if (k == null || s.length === k) out.push(s);
  }
  return out;
}

class Game {
  constructor(size, names) {
    if (![2, 4, 6, 8].includes(size)) throw new Error('size');
    this.size = size;
    // 2 kishi — yakkama-yakka (2 tomon); 4/6/8 — juftliklar, sheriklar qarama-qarshi
    this.nTeams = size === 2 ? 2 : size / 2;
    this.seats = names.map((n, i) => ({ name: n, team: i % this.nTeams }));
    this.teams = Array.from({ length: this.nTeams }, () => ({ pen: 0, out: false, pile: [] }));
    this.round = 0;
    this.phase = 'idle';
    this.events = [];
    this.lastResult = null;
    this.winnerTeam = null;
  }
  // saqlangan holatdan tiklaş (kartalar bir xil obyekt bölişi şart: trumpCard/hiddenCard === orqali solişiriladi)
  static restore(o) {
    const g = Object.assign(Object.create(Game.prototype), o);
    const same = c => (c && g.deck && g.deck.find(x => x.id === c.id)) || c;
    g.trumpCard = same(g.trumpCard); g.hiddenCard = same(g.hiddenCard);
    g.events = [];
    return g;
  }
  active(seat) { return !this.teams[this.seats[seat].team].out; }
  activeSeats() { return this.seats.map((_, i) => i).filter(i => this.active(i)); }
  nextSeat(from, needCards) {
    for (let k = 1; k <= this.size; k++) {
      const s = (from + k) % this.size;
      if (this.active(s) && (!needCards || this.hands[s].length)) return s;
    }
    return -1;
  }
  emit(type, data) { this.events.push(Object.assign({ type }, data || {})); }

  startRound() {
    this.round++;
    this.deck = [];
    let id = 0;
    SUITS.forEach(s => RANKS.forEach(r => this.deck.push({ s, r, id: ++id + this.round * 100 })));
    shuffle(this.deck);
    this.hands = this.seats.map(() => []);
    this.teams.forEach(t => { t.pile = []; });
    const act = this.activeSeats();
    for (let k = 0; k < 4; k++) act.forEach(s => this.hands[s].push(this.deck.shift()));
    // 1-zot: tarqatilgandan keyingi karta ochiladi; uning tagida bitta yopiq karta (2-zot) qoladi
    this.trumpCard = this.deck.length ? this.deck.shift() : null;
    this.hiddenCard = this.deck.length ? this.deck.shift() : null;
    if (this.trumpCard) this.deck.push(this.trumpCard);
    if (this.hiddenCard) this.deck.push(this.hiddenCard);
    this.trump = this.trumpCard ? this.trumpCard.s : null;
    this.firstTrump = this.trump;
    this.secondTrump = false;
    // birinchi yuruvchi raund sayin aylanadi
    const startIdx = (this.round - 1) % act.length;
    this.leader = act[startIdx];
    this.phase = 'play';
    this.lastResult = null;
    this.newTrick();
    this.emit('round', { round: this.round });
  }
  newTrick() {
    this.trick = { leader: this.leader, n: 0, plays: [], best: null, order: [] };
    this.turn = this.leader;
    this.checkBura();
  }
  // har yurish boshida: qo'lida 4 ta bir xil mast bor o'yinchi avtomatik ochadi
  checkBura() {
    const order = Array.from({ length: this.size }, (_, k) => (this.leader + k) % this.size)
      .filter(s => this.active(s) && this.isBura(this.hands[s]));
    if (!order.length) return;
    const seat = order[0];
    const cs = this.hands[seat];
    this.hands[seat] = [];
    this.trick = { leader: seat, n: 4, bura: true, plays: [{ seat, cards: cs, beat: true, lead: true, bura: true }], best: { seat, cards: cs }, order: [seat] };
    this.turn = -1;
    this.phase = 'bura';
    this.emit('lead', { seat, n: 4, bura: true });
  }
  // buraga javob: ura oladigan o'yinchiga navbat beriladi, qolganlar avtomatik yopib beradi
  answerBura() {
    const t = this.trick;
    if (!t.bura || (this.phase !== 'bura' && this.phase !== 'play')) return;
    let s = t.order[t.order.length - 1];
    for (;;) {
      s = (s + 1) % this.size;
      if (s === t.leader) break;
      const h = this.hands[s];
      if (!this.active(s) || !h.length) continue;
      if (this.canBeat(t.best.cards, h)) { this.phase = 'play'; this.turn = s; return; }
      t.plays.push({ seat: s, cards: h, beat: false });
      t.order.push(s);
      this.hands[s] = [];
    }
    this.phase = 'trickDone';
    this.turn = -1;
  }
  beats(a, d) {
    if (d.s === a.s) return ri(d) > ri(a);
    return !!this.trump && d.s === this.trump && a.s !== this.trump;
  }
  canBeat(att, def) {
    if (att.length !== def.length) return false;
    return perms(def).some(p => p.every((d, i) => this.beats(att[i], d)));
  }
  isBura(cs) { return cs.length === 4 && sameSuit(cs); }
  maxLead() {
    const parts = this.activeSeats().filter(s => this.hands[s].length);
    return Math.min(3, ...parts.map(s => this.hands[s].length));
  }
  validLead(seat, cs) {
    if (!cs.length) return 'Karta tanlang';
    if (!sameSuit(cs)) return 'Kartalar bir xil mastda bölişi kerak';
    if (cs.length > this.maxLead()) return `Hozir köpi bilan ${this.maxLead()} ta karta yuriş mumkin`;
    return null;
  }
  // seat o'ynayotgan kartalar (id lar)
  play(seat, ids, cover) {
    if (this.phase !== 'play') return 'Öyin hozir davom etmayapti';
    if (seat !== this.turn) return 'Hozir sizning navbatingiz emas';
    const hand = this.hands[seat];
    const cs = ids.map(id => hand.find(c => c.id === id));
    if (cs.some(c => !c) || new Set(ids).size !== ids.length) return 'Notöğri karta';
    const t = this.trick;
    if (!t.plays.length) {
      const err = this.validLead(seat, cs);
      if (err) return err;
      t.n = cs.length;
      t.plays.push({ seat, cards: cs, beat: true, lead: true, bura: this.isBura(cs) });
      t.best = { seat, cards: cs };
      t.order = [seat];
      this.emit('lead', { seat, n: cs.length, bura: this.isBura(cs) });
    } else {
      if (cs.length !== t.n) return `Aynan ${t.n} ta karta qöying`;
      const beat = !cover && this.canBeat(t.best.cards, cs);
      t.plays.push({ seat, cards: cs, beat });
      t.order.push(seat);
      if (beat) t.best = { seat, cards: cs };
      this.emit('follow', { seat, beat });
    }
    this.hands[seat] = hand.filter(c => !ids.includes(c.id));
    if (t.bura) { this.answerBura(); return null; }
    // keyingi navbat: kartasi bor va hali o'ynamagan aktiv o'yinchi
    const nxt = this.nextFollower();
    if (nxt === -1) { this.phase = 'trickDone'; this.turn = -1; }
    else this.turn = nxt;
    return null;
  }
  nextFollower() {
    const t = this.trick;
    let s = t.order[t.order.length - 1];
    for (let k = 1; k < this.size; k++) {
      s = (s + 1) % this.size;
      if (s === t.leader) break;
      if (this.active(s) && this.hands[s].length >= t.n && !t.order.includes(s)) return s;
    }
    return -1;
  }
  // stol yig'iladi
  collect() {
    if (this.phase !== 'trickDone') return;
    const t = this.trick;
    const w = t.best.seat;
    const team = this.teams[this.seats[w].team];
    t.plays.forEach(p => team.pile.push(...p.cards));
    this.emit('take', { seat: w, points: t.plays.reduce((x, p) => x + sum(p.cards), 0) });
    // to'ldirish: olgan birinchi
    const order = [w];
    let s = w;
    for (let k = 1; k < this.size; k++) { s = (s + 1) % this.size; if (this.active(s)) order.push(s); }
    let moved = true;
    while (this.deck.length && moved) {
      moved = false;
      for (const x of order) {
        if (!this.deck.length) break;
        if (this.hands[x].length < 4) {
          const c = this.deck.shift();
          this.hands[x].push(c);
          moved = true;
          if (!this.deck.length && c === this.hiddenCard) {
            const old = this.trump;
            this.trump = c.s; this.secondTrump = true;
            this.emit('trump2', { seat: x, suit: c.s, card: c, old });
          }
        }
      }
    }
    if (this.activeSeats().every(x => !this.hands[x].length)) return this.endRound();
    this.leader = this.hands[w].length ? w : this.nextSeat(w, true);
    this.phase = 'play';
    this.newTrick();
  }
  endRound() {
    const res = this.teams.map((t, i) => ({ team: i, points: sum(t.pile), cards: t.pile.length, out: t.out, pen: 0, win: false }));
    const live = res.filter(r => !r.out);
    const max = Math.max(...live.map(r => r.points));
    const tops = live.filter(r => r.points === max);
    live.forEach(r => {
      if (r.points === max) { r.win = tops.length === 1; return; }
      // ulush: 120 ball tomonlar soniga teng bo'linadi (2 tomon — 60, 3 — 40, 4 — 30)
      const share = 120 / this.nTeams;
      if (r.cards === 0) r.pen = 6;
      else if (r.points < share / 2) r.pen = 4;
      else if (r.points < share) r.pen = 2;
      else r.pen = 0;
    });
    const newlyOut = [];
    live.forEach(r => {
      const t = this.teams[r.team];
      t.pen += r.pen;
      if (t.pen >= 12) { t.out = true; newlyOut.push(r.team); }
    });
    res.forEach(r => { r.total = this.teams[r.team].pen; r.outNow = newlyOut.includes(r.team); });
    this.lastResult = { round: this.round, teams: res, trump: this.trump, firstTrump: this.firstTrump, secondTrump: !!this.secondTrump };
    const left = this.teams.map((t, i) => i).filter(i => !this.teams[i].out);
    if (left.length <= 1) {
      this.phase = 'gameOver';
      this.winnerTeam = left.length ? left[0] : null;
    } else this.phase = 'roundEnd';
    this.emit('roundEnd', {});
  }

  /* ---------------- bot ---------------- */
  strength(c) { return ri(c) + (this.trump && c.s === this.trump ? 10 : 0); }
  botMove(seat) {
    const h = this.hands[seat];
    const t = this.trick;
    if (!t.plays.length) return this.botLead(seat, h).map(c => c.id);
    return this.botFollow(seat, h).map(c => c.id);
  }
  botLead(seat, h) {
    const maxN = this.maxLead();
    const late = this.deck.length === 0;
    let best = null, bs = -1e9;
    for (const sub of subsets(h)) {
      if (!sameSuit(sub) || sub.length > Math.min(3, maxN)) continue;
      const tr = this.trump ? sub.filter(c => c.s === this.trump).length : 0;
      let sc = sub.length * 3 - sum(sub) * 0.6 - tr * (late ? 3 : 10) - sub.reduce((x, c) => x + ri(c), 0) * 0.35;
      if (sub.length === 1 && sub[0].r === 'A' && (!this.trump || sub[0].s !== this.trump)) sc += late ? 6 : 2;
      sc += Math.random() * 1.5;
      if (sc > bs) { bs = sc; best = sub; }
    }
    return best || [h[0]];
  }
  botFollow(seat, h) {
    const t = this.trick;
    const n = t.n;
    const myTeam = this.seats[seat].team;
    const partnerWinning = this.seats[t.best.seat].team === myTeam;
    const tableP = t.plays.reduce((x, p) => x + sum(p.cards), 0);
    // keyingi raqiblar bormi?
    let oppAfter = false;
    { let s = seat; for (let k = 1; k < this.size; k++) { s = (s + 1) % this.size; if (s === t.leader) break; if (this.active(s) && this.hands[s].length >= n && !t.order.includes(s) && this.seats[s].team !== myTeam) oppAfter = true; } }
    const subs = subsets(h, n);
    let beat = null, bc = 1e9, low = null, lc = 1e9, rich = null, rc = -1e9;
    for (const sub of subs) {
      const cost = sub.reduce((x, c) => x + this.strength(c) + pts(c) * 0.15, 0);
      if (this.canBeat(t.best.cards, sub) && cost < bc) { bc = cost; beat = sub; }
      const lcost = sum(sub) * 2 + sub.reduce((x, c) => x + this.strength(c) * 0.5, 0);
      if (lcost < lc) { lc = lcost; low = sub; }
      const rv = sum(sub) * 2 - sub.reduce((x, c) => x + this.strength(c) * 0.6, 0);
      if (rv > rc) { rc = rv; rich = sub; }
    }
    if (partnerWinning) {
      // sherik olayotgan bo'lsa: keyin raqib bo'lmasa ballarni beramiz
      if (!oppAfter) return rich;
      return low;
    }
    if (beat) {
      const trUsed = this.trump ? beat.filter(c => c.s === this.trump).length : 0;
      if (tableP > 0 || trUsed === 0 || this.deck.length <= 4) return beat;
    }
    return low;
  }

  /* ---------------- ko'rinish ---------------- */
  view(seat) {
    const t = this.trick;
    return {
      size: this.size,
      round: this.round,
      phase: this.phase,
      seats: this.seats.map((s, i) => ({ team: s.team, cards: this.hands ? this.hands[i].length : 0, out: this.teams[s.team].out })),
      teams: this.teams.map(x => ({ pen: x.pen, out: x.out, taken: x.pile.length })),
      hand: seat >= 0 && this.hands ? this.hands[seat] : [],
      deck: this.deck ? this.deck.length : 0,
      trump: this.trump,
      trumpCard: this.deck && this.deck.includes(this.trumpCard) ? this.trumpCard : null,
      firstTrump: this.firstTrump || null,
      secondTrump: !!this.secondTrump,
      turn: this.turn,
      leader: this.leader,
      maxLead: this.phase === 'play' ? this.maxLead() : 0,
      trick: t ? {
        leader: t.leader, n: t.n, best: t.best ? t.best.seat : -1,
        plays: t.plays.map(p => ({
          seat: p.seat, beat: p.beat, lead: !!p.lead, bura: !!p.bura,
          cards: (p.beat || p.seat === seat || this.phase === 'trickDone' && p.seat === seat) ? p.cards : null,
          count: p.cards.length
        }))
      } : null,
      result: this.lastResult,
      winnerTeam: this.winnerTeam
    };
  }
}

module.exports = { Game, SUITS, RANKS, sum, pts };
