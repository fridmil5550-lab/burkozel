'use strict';
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const express = require('express');
const zlib = require('zlib');
const compression = require('compression');
const { Server } = require('socket.io');
const { Game } = require('./game');

const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
const TURN_SEC = +(process.env.TURN_SEC || 40);
const ALLOW_GUEST = process.env.ALLOW_GUEST !== '0';
let BOT_USERNAME = process.env.BOT_USERNAME || '';
const APP_SHORT = process.env.APP_SHORT_NAME || ''; // BotFather /newapp qisqa nomi (ixtiyoriy)

const app = express();
app.use(compression());
// sahifa keşlanmaydi: yangilaniş hammaga darhol yetib boradi (rasmlar 1 kun saqlanadi)
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1d', setHeaders: (res, f) => { if (f.endsWith('.html')) res.set('cache-control', 'no-cache'); } }));
const VER = crypto.createHash('md5').update(require('fs').readFileSync(path.join(__dirname, 'public', 'index.html'))).digest('hex').slice(0, 6);
app.get('/config', (req, res) => res.json({ bot: BOT_USERNAME, app: APP_SHORT, turnSec: TURN_SEC }));
function loadAds() {
  let ads = {};
  try { ads = JSON.parse(require('fs').readFileSync(path.join(__dirname, 'ads.json'), 'utf8')); } catch (e) { console.error('ads.json', e.message); }
  try { if (process.env.ADS_JSON) Object.assign(ads, JSON.parse(process.env.ADS_JSON)); } catch (e) {}
  delete ads._izoh;
  return ads;
}
const ADS = loadAds();
app.get('/ads', (req, res) => res.set('cache-control', 'no-cache').json(ADS));

/* ---------- reklama hisobi ----------
   Jami raqamlar egasining Telegramidagi qadalgan (pinned) xabarda turadi: server öçsa ham yöqolmaydi.
   Xotirada faqat hali yozilmagan qöşimça turadi; saqlaşda xabar öqilib, qöşib, qayta yoziladi. */
const ADMIN_ID = String(process.env.ADMIN_ID || '').replace(/\D/g, '');
const AD_IDS = (ADS.items || []).filter(x => x.id && !x.empty).map(x => String(x.id));
const STAT_HEAD = '📊 Bura — reklama hisobi';
let adDelta = {}, adBusy = null;
function countAd(id, k) { if (!AD_IDS.includes(id)) return; const d = adDelta[id] = adDelta[id] || { v: 0, c: 0 }; d[k]++; }
function parseStats(text) {
  const o = {};
  String(text || '').split('\n').forEach(l => { const m = l.match(/^(.+?) — 👁 ([\d ]+) · 👆 ([\d ]+)$/); if (m) o[m[1]] = { v: +m[2].replace(/ /g, ''), c: +m[3].replace(/ /g, '') }; });
  return o;
}
const num = n => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');
function statText(o, since) {
  const ids = [...new Set([...AD_IDS, ...Object.keys(o)])];
  const t = new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  return `${STAT_HEAD}\n\n${ids.map(i => `${i} — 👁 ${num((o[i] || {}).v || 0)} · 👆 ${num((o[i] || {}).c || 0)}`).join('\n')}\n\n👁 körildi · 👆 bosildi\nBoşlangan: ${since}\nYangilandi: ${t}\n\n❗ Bu xabarni öçirmang va qadoqdan olmang: hisob şu yerda saqlanadi.`;
}
async function saveStats(create) {
  if (!ADMIN_ID || !BOT_TOKEN) return null;
  if (adBusy) await adBusy;
  const take = adDelta; if (!create && !Object.keys(take).length) return null;
  adDelta = {};
  adBusy = (async () => {
    try {
      const ch = await tg('getChat', { chat_id: ADMIN_ID }); if (!ch.ok) throw new Error(ch.description);
      const pin = ch.result.pinned_message, mine = pin && String(pin.text || '').startsWith(STAT_HEAD) ? pin : null;
      const o = parseStats(mine && mine.text);
      for (const k in take) { o[k] = o[k] || { v: 0, c: 0 }; o[k].v += take[k].v; o[k].c += take[k].c; }
      const since = ((mine && mine.text.match(/Boşlangan: (\S+)/)) || [])[1] || new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
      const text = statText(o, since);
      if (mine) { const r = await tg('editMessageText', { chat_id: ADMIN_ID, message_id: mine.message_id, text }); if (!r.ok && !/not modified/.test(r.description)) throw new Error(r.description); return text; }
      const m = await tg('sendMessage', { chat_id: ADMIN_ID, text }); if (!m.ok) throw new Error(m.description);
      const q = await tg('pinChatMessage', { chat_id: ADMIN_ID, message_id: m.result.message_id, disable_notification: true }); if (!q.ok) console.error('pin', q.description);
      return text;
    } catch (e) { // yozilmadi — keyingi safarga qoldiramiz
      console.error('reklama hisobi', e.message);
      for (const k in take) { const d = adDelta[k] = adDelta[k] || { v: 0, c: 0 }; d.v += take[k].v; d.c += take[k].c; }
      return null;
    }
  })();
  const res = await adBusy; adBusy = null; return res;
}
setInterval(() => saveStats(), +(process.env.STAT_MS || 60000));
app.get('/health', (req, res) => res.json({ ok: true, rooms: rooms.size }));
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1.5e6, cors: { origin: '*' },
  // trafikni tejaş: ketma-ket holatlar deyarli bir xil, şuning uçun siqilganda faqat farqi ketadi
  perMessageDeflate: { threshold: 256, zlibDeflateOptions: { level: 4, memLevel: 6, windowBits: 13 }, serverMaxWindowBits: 13, concurrencyLimit: 10 } });

/* ---------- Telegram initData tekshiruvi ---------- */
function checkInitData(initData) {
  if (!initData || !BOT_TOKEN) return null;
  try {
    const p = new URLSearchParams(initData);
    const hash = p.get('hash'); p.delete('hash');
    const dcs = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
    const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
    const calc = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
    if (calc !== hash) return null;
    const authDate = +p.get('auth_date');
    if (authDate && Date.now() / 1000 - authDate > 86400 * 7) return null;
    const u = JSON.parse(p.get('user') || '{}');
    if (!u.id) return null;
    const name = [u.first_name, u.last_name].filter(Boolean).join(' ').slice(0, 24) || u.username || 'Öyinçi';
    return { key: 'tg:' + u.id, name, photo: u.photo_url || null };
  } catch (e) { return null; }
}

/* ---------- öyinni saqlaş ----------
   Bepul serverda doimiy disk yöq. Şuning uçun xona holati şifrlangan (AES-256-GCM) nusxada har bir öyinçining
   telefonida turadi. Server qayta işga tuşsa, qaytib kirgan öyinçilar uni yuboradi va öyin tiklanadi.
   Kalit bot tokenidan olinadi: öyinçi nusxani öqiy ham, özgartira ham olmaydi. */
const SNAP_KEY = (process.env.SNAP_SECRET || BOT_TOKEN)
  ? crypto.createHash('sha256').update('snap:' + (process.env.SNAP_SECRET || BOT_TOKEN)).digest() : crypto.randomBytes(32);
const SNAP_TTL = 6 * 3600e3, HOLD_MS = +(process.env.HOLD_MS || 75000);
function seal(room) {
  const data = JSON.stringify({ v: 2, id: room.id, seq: room.seq, at: Date.now(), code: room.code, size: room.size, host: room.host,
    seats: room.seats.map(s => s && { key: s.key, name: s.name, photo: s.photo || null, on: !!s.sid }), game: room.game });
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', SNAP_KEY, iv);
  const enc = Buffer.concat([c.update(zlib.deflateRawSync(data, { level: 5 })), c.final()]); // şifrlaşdan oldin siqiladi
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
function unseal(str) {
  try {
    if (typeof str !== 'string' || str.length > 60000) return null;
    const b = Buffer.from(str, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', SNAP_KEY, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const raw = Buffer.concat([d.update(b.subarray(28)), d.final()]);
    const o = JSON.parse((raw[0] === 0x7b ? raw : zlib.inflateRawSync(raw, { maxOutputLength: 200000 })).toString('utf8')); // 0x7b — eski, siqilmagan nusxa
    return (o.v === 1 || o.v === 2) && Date.now() - o.at < SNAP_TTL ? o : null;
  } catch (e) { return null; }
}
// nusxadan xonani tiklaydi; bir neça öyinçidan kelsa, eng yangisi (seq katta) qoladi
function restoreRoom(code, snap, key) {
  const o = unseal(snap);
  if (!o || o.code !== code || !o.seats.some(s => s && s.key === key)) return;
  const old = rooms.get(code);
  if (old && !(old.hold && old.id === o.id && o.seq > old.seq)) return;
  const sids = {};
  if (old) { clearTimers(old); clearTimeout(old.tHold); old.seats.forEach(s => { if (s && s.sid) sids[s.key] = s.sid; }); }
  const room = { id: o.id, seq: o.seq, code, size: o.size, host: o.host, created: Date.now(), touched: Date.now(),
    seats: o.seats.map(s => s && { key: s.key, name: s.name, photo: s.photo, sid: sids[s.key] || null }),
    game: o.game ? Game.restore(o.game) : null };
  // oldin ulangan hamma qaytguniça (yoki HOLD_MS) öyin kutib turadi
  room.hold = { wait: o.seats.filter(s => s && s.on).map(s => s.key), until: old ? old.hold.until : Date.now() + HOLD_MS };
  room.tHold = setTimeout(() => releaseHold(room), Math.max(500, room.hold.until - Date.now()));
  rooms.set(code, room);
  console.log('xona tiklandi', code, 'seq', o.seq);
}
function releaseHold(room) {
  if (!room.hold || rooms.get(room.code) !== room) return;
  clearTimeout(room.tHold); room.hold = null; step(room);
}
function checkHold(room) {
  if (room.hold && room.hold.wait.every(k => room.seats.some(s => s && s.key === k && s.sid))) {
    clearTimeout(room.tHold); room.tHold = setTimeout(() => releaseHold(room), 900);
  }
}

/* ---------- xonalar ---------- */
const rooms = new Map();
const BOT_NAMES = ['Bot Anvar', 'Bot Dilshod', 'Bot Sardor', 'Bot Jasur', 'Bot Otabek', 'Bot Ulug\u2018bek'];
function code4() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c; do { c = Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join(''); } while (rooms.has(c));
  return c;
}
function roomMeta(room) {
  return {
    code: room.code, size: room.size, host: room.host,
    seats: room.seats.map(s => s ? { name: s.name, bot: !!s.bot, online: s.bot || !!s.sid, photo: s.photo || null } : null),
    started: !!room.game, deadline: room.deadline || 0, hold: !!room.hold
  };
}
function seatOf(room, key) { return room.seats.findIndex(s => s && s.key === key); }
function broadcast(room) {
  if (!room.hold) room.seq = (room.seq || 0) + 1;
  const meta = roomMeta(room), snap = room.hold ? undefined : seal(room);
  room.seats.forEach((s, i) => {
    if (!s || s.bot || !s.sid) return;
    const sock = io.sockets.sockets.get(s.sid);
    if (sock) sock.emit('state', { room: meta, you: i, game: room.game ? room.game.view(i) : null, events: room.lastEvents || [], snap });
  });
  room.lastEvents = [];
}
function flushEvents(room) {
  if (room.game) { room.lastEvents = (room.lastEvents || []).concat(room.game.events); room.game.events = []; }
}
function clearTimers(room) { clearTimeout(room.tTurn); clearTimeout(room.tBot); clearTimeout(room.tCollect); clearTimeout(room.tNext); room.deadline = 0; }
function step(room) {
  clearTimers(room);
  if (room.hold) return broadcast(room);
  const g = room.game;
  if (!g) return broadcast(room);
  flushEvents(room);
  if (g.phase === 'play') {
    const s = g.turn, seat = room.seats[s];
    if (seat && seat.bot) {
      room.tBot = setTimeout(() => { const e = g.play(s, g.botMove(s)); if (e) console.error('bot', e); step(room); }, 900 + Math.random() * 700);
    } else {
      // odam: taymer, vaqt tugasa avtomatik yuriladi
      room.deadline = Date.now() + TURN_SEC * 1000;
      room.tTurn = setTimeout(() => {
        if (g.phase !== 'play' || g.turn !== s) return;
        g.play(s, g.botMove(s));
        room.lastEvents = (room.lastEvents || []).concat([{ type: 'timeout', seat: s }]);
        step(room);
      }, TURN_SEC * 1000 + 300);
    }
  } else if (g.phase === 'bura') {
    room.tCollect = setTimeout(() => { g.answerBura(); step(room); }, 2500);
  } else if (g.phase === 'trickDone') {
    room.tCollect = setTimeout(() => { g.collect(); step(room); }, 2600);
  } else if (g.phase === 'roundEnd') {
    room.deadline = Date.now() + 15000;
    room.tNext = setTimeout(() => { if (g.phase === 'roundEnd') { g.startRound(); step(room); } }, 15000);
  }
  broadcast(room);
}
function startGame(room) {
  room.game = new Game(room.size, room.seats.map(s => s.name));
  room.game.startRound();
  step(room);
}

io.on('connection', sock => {
  sock.on('hello', (d, ack) => {
    d = d || {};
    let user = checkInitData(d.initData);
    if (!user) {
      if (!ALLOW_GUEST) return ack && ack({ error: 'Telegram orqali kiring' });
      const gid = String(d.guestId || '').replace(/[^a-z0-9]/gi, '').slice(0, 24) || crypto.randomBytes(6).toString('hex');
      user = { key: 'g:' + gid, name: String(d.guestName || 'Mehmon').trim().slice(0, 24) || 'Mehmon', guest: true };
    }
    sock.data.user = user;
    ack && ack({ user });
  });
  const need = ack => { if (!sock.data.user) { ack && ack({ error: 'Avval kiring' }); return false; } return true; };
  const myRoom = () => sock.data.room && rooms.get(sock.data.room);

  sock.on('create', (d, ack) => {
    if (!need(ack)) return;
    const size = [2, 4, 6, 8].includes(+(d && d.size)) ? +d.size : 4;
    const code = code4();
    const u = sock.data.user;
    const room = { id: crypto.randomBytes(8).toString('hex'), seq: 0, code, size, host: u.key, seats: Array(size).fill(null), game: null, created: Date.now(), touched: Date.now() };
    room.seats[0] = { key: u.key, name: u.name, photo: u.photo, sid: sock.id };
    rooms.set(code, room);
    sock.join(code); sock.data.room = code;
    ack && ack({ code });
    broadcast(room);
  });
  sock.on('join', (d, ack) => {
    if (!need(ack)) return;
    const code = String(d && d.code || '').toUpperCase().trim();
    const u = sock.data.user;
    if (d && d.snap) restoreRoom(code, d.snap, u.key);
    const room = rooms.get(code);
    if (!room) return ack && ack({ error: 'Bunday xona topilmadi' });
    let i = seatOf(room, u.key);
    if (i < 0) {
      if (room.game) return ack && ack({ error: 'Öyin boşlangan, joy yöq' });
      i = room.seats.findIndex(s => !s);
      if (i < 0) return ack && ack({ error: 'Xona töla' });
      room.seats[i] = { key: u.key, name: u.name, photo: u.photo, sid: sock.id };
    } else {
      room.seats[i].sid = sock.id;
      room.seats[i].name = u.name;
    }
    sock.join(code); sock.data.room = code; room.touched = Date.now();
    ack && ack({ code });
    broadcast(room);
    checkHold(room);
  });
  sock.on('seat', (d) => {
    const room = myRoom(); if (!room || room.game) return;
    const to = +d.seat, from = seatOf(room, sock.data.user.key);
    if (from < 0 || to < 0 || to >= room.size || room.seats[to]) return;
    room.seats[to] = room.seats[from]; room.seats[from] = null;
    broadcast(room);
  });
  sock.on('removeSeat', (d) => {
    const room = myRoom(); if (!room || room.game || room.host !== sock.data.user.key) return;
    const i = +d.seat; const s = room.seats[i];
    if (s && s.key !== room.host) {
      if (s.sid) { const k = io.sockets.sockets.get(s.sid); if (k) { k.leave(room.code); k.data.room = null; k.emit('kicked'); } }
      room.seats[i] = null; broadcast(room);
    }
  });
  sock.on('start', (d, ack) => {
    const room = myRoom(); if (!room || room.game) return;
    if (room.host !== sock.data.user.key) return ack && ack({ error: 'Faqat xona egasi boşlaydi' });
    if (room.seats.some(s => !s)) return ack && ack({ error: 'Hamma joylar tölişi kerak' });
    startGame(room); ack && ack({ ok: true });
  });
  sock.on('play', (d, ack) => {
    const room = myRoom(); if (!room || !room.game) return;
    if (room.hold) return ack && ack({ error: 'Öyin tiklanyapti, bir oz kuting' });
    const i = seatOf(room, sock.data.user.key);
    const err = room.game.play(i, (d && d.ids || []).map(Number), !!(d && d.cover));
    if (err) return ack && ack({ error: err });
    room.touched = Date.now();
    ack && ack({ ok: true });
    step(room);
  });
  sock.on('next', () => {
    const room = myRoom(); if (!room || !room.game || room.hold) return;
    const g = room.game;
    if (g.phase === 'roundEnd') { g.startRound(); step(room); }
    else if (g.phase === 'gameOver' && room.host === sock.data.user.key) { startGame(room); }
  });
  let adT = {};
  sock.on('ad', d => { // bitta ulanişdan bitta reklama 5 soniyada köpi bilan bir marta sanaladi
    const k = d && d.click ? 'c' : 'v', id = String((d && (d.click || d.view)) || ''), t = Date.now();
    if (!AD_IDS.includes(id) || t - (adT[k + id] || 0) < 5000) return;
    adT[k + id] = t; countAd(id, k);
  });
  sock.on('voice', (d) => {
    const room = myRoom(); if (!room || !d || typeof d.data !== 'string' || d.data.length > 1.4e6) return;
    const i = seatOf(room, sock.data.user.key); if (i < 0) return;
    io.to(room.code).emit('voice', { seat: i, name: room.seats[i].name, data: d.data, mime: String(d.mime || 'audio/webm').slice(0, 40), dur: +d.dur || 0 });
  });
  sock.on('nudge', () => {
    const room = myRoom(); if (!room || !room.game) return;
    const i = seatOf(room, sock.data.user.key);
    io.to(room.code).emit('nudge', { from: i, to: room.game.turn });
  });
  sock.on('leave', () => {
    const room = myRoom(); if (!room) return;
    const i = seatOf(room, sock.data.user.key);
    sock.leave(room.code); sock.data.room = null;
    if (i >= 0 && !room.game) { room.seats[i] = null; if (room.host === sock.data.user.key) { const h = room.seats.find(s => s && !s.bot); room.host = h ? h.key : null; } }
    else if (i >= 0) room.seats[i].sid = null;
    if (room.seats.every(s => !s || s.bot)) { clearTimers(room); rooms.delete(room.code); return; }
    broadcast(room);
  });
  sock.on('disconnect', () => {
    const room = myRoom(); if (!room) return;
    const i = seatOf(room, sock.data.user && sock.data.user.key);
    if (i >= 0 && room.seats[i].sid === sock.id) { room.seats[i].sid = null; broadcast(room); }
  });
});

// eski xonalarni tozalash
setInterval(() => {
  const now = Date.now();
  for (const [c, r] of rooms) {
    const anyone = r.seats.some(s => s && !s.bot && s.sid);
    if ((!anyone && now - r.touched > 30 * 60e3) || now - r.touched > 6 * 3600e3) { clearTimers(r); rooms.delete(c); }
  }
}, 60e3);

/* ---------- Telegram bot (/start, menyu tugmasi) ---------- */
async function tg(method, body) {
  const r = await fetch(`${process.env.TG_API || 'https://api.telegram.org'}/bot${BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
  return r.json();
}
async function handleUpdate(u) {
  const m = u.message; if (!m || !m.text) return;
  const t = m.text.trim();
  if (t === '/id') { await tg('sendMessage', { chat_id: m.chat.id, text: 'Sizning ID raqamingiz: ' + m.from.id }); return; }
  if (t === '/reklama' && ADMIN_ID && String(m.from.id) === ADMIN_ID && String(m.chat.id) === ADMIN_ID) {
    const text = await saveStats(true);
    await tg('sendMessage', { chat_id: m.chat.id, text: text ? text.split('\n\n').slice(0, 3).join('\n\n') : 'Hisobni oçib bölmadi, birozdan keyin qayta yozing.' });
    return;
  }
  const btnNew = { text: '➕ Xona yaratiş', web_app: { url: PUBLIC_URL + '/?v=' + VER + '&go=new' } };
  const btnJoin = { text: '🔑 Xonaga kiriş', web_app: { url: PUBLIC_URL + '/?v=' + VER + '&go=join' } };
  let payload = '';
  if (t.startsWith('/start')) payload = (t.split(' ')[1] || '').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 8);
  else if (/^[A-Za-z0-9]{4,6}$/.test(t)) {
    payload = t.toUpperCase();
    if (!rooms.has(payload)) {
      await tg('sendMessage', { chat_id: m.chat.id, text: `❌ <b>${payload}</b> kodli xona topilmadi. Kodni tekşirib qayta yozing yoki yangi xona yarating.`, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[btnNew], [btnJoin]] } });
      return;
    }
  } else if (t.startsWith('/')) payload = '';
  else return;
  if (payload) {
    await tg('sendMessage', { chat_id: m.chat.id, text: `🃏 Sizni <b>Bura</b> karta öyiniga taklif qilişdi!\nXona: <b>${payload}</b>\n\nPastdagi tugmani bosing.`, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '🃏 ' + payload + ' xonasiga kiriş', web_app: { url: PUBLIC_URL + '/?v=' + VER + '&r=' + payload } }], [btnNew]] } });
    return;
  }
  await tg('sendMessage', { chat_id: m.chat.id, parse_mode: 'HTML',
    text: '🃏 <b>Bura</b> — döstlar bilan juft bölib öynaladigan karta öyini.\n\n➕ <b>Xona yaratiş</b> — 2, 4, 6 yoki 8 kişilik xona oçib, döstlaringizni taklif qilasiz.\n🔑 <b>Xonaga kiriş</b> — döstingiz yuborgan xona kodini yozasiz.\n\nXona kodini şu yerga yozib yuborsangiz ham böladi.',
    reply_markup: { inline_keyboard: [[btnNew], [btnJoin]] } });
}
const HOOK_PATH = '/tg/' + crypto.createHash('sha256').update('hook' + BOT_TOKEN).digest('hex').slice(0, 24);
app.post(HOOK_PATH, express.json(), (req, res) => { res.sendStatus(200); handleUpdate(req.body || {}).catch(e => console.error('tg', e.message)); });
async function botLoop() {
  if (!BOT_TOKEN || !PUBLIC_URL) { console.log('Telegram bot öçiq (TELEGRAM_BOT_TOKEN yoki PUBLIC_URL yöq)'); return; }
  const mode = process.env.TG_MODE || 'webhook';
  try {
    const me = await tg('getMe'); if (me.ok) BOT_USERNAME = me.result.username;
    await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Öynaş', web_app: { url: PUBLIC_URL + '/?v=' + VER } } });
    await tg('setMyCommands', { commands: [{ command: 'start', description: 'Öyinni oçiş' }] });
    if (mode === 'webhook') {
      const r = await tg('setWebhook', { url: PUBLIC_URL + HOOK_PATH, allowed_updates: ['message'], drop_pending_updates: false });
      console.log('Bot:', BOT_USERNAME, 'webhook', r.ok);
      return;
    }
    await tg('deleteWebhook', {});
    console.log('Bot:', BOT_USERNAME, 'polling');
  } catch (e) { console.error('bot init', e.message); }
  let offset = 0;
  for (;;) {
    try {
      const r = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] });
      if (r.ok) for (const u of r.result) { offset = u.update_id + 1; await handleUpdate(u); }
    } catch (e) { await new Promise(r => setTimeout(r, 3000)); }
  }
}

// Render yangi versiyaga ötganda eski server darhol yopiladi: öyinçilar yangisiga ulanib, öyinni tiklaydi
process.on('SIGTERM', () => { const end = () => process.exit(0); setTimeout(end, 2500); saveStats().then(end, end); });
server.listen(PORT, () => { console.log('Bura server', PORT); botLoop(); });
