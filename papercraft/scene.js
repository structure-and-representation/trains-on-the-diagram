// ダイヤの上を走る 紙工作版。xikhar/papercraft のハーネスとキットの上に、この作品の部品だけを書いている。
//
// PAPER SPEC
// BRIEF    都営交通の時刻表（GTFS）。平面版と同じデータ・同じ読み方を、机の上の紙の模型として見せる。
// SUBJECT  蛇腹に折った時刻表の紙が、手前（これから）から奥（走り終えた時間）へ流れる。赤い糸が「いま」で、糸と交わるスジの位置に紙の列車が立つ。
//          始発の列車は紙から起き上がり、終点に着いた列車は紙にたたまれる。
// STOCK    時刻表: 生成りの上質紙 / 列車と駅名標: 厚紙
// PALETTE  紙 #e8e6dd, 地 #dfddd3（レンズの色調整で暖かく寄るぶん、やや青く灰色に書いている）, 墨 #3a2c22, 罫 墨の14〜50%, スジ 路線色を墨へ15%寄せた色,
//          車体 #f4eddc, 窓 #39414f, 屋根 #8a8474, 駅名標の柱 #6b5a48, 糸 #c2432c, 影 琥珀 #a0602c
// LIGHT    昼。キーは左奥から（ハーネスの既定）
// LENS     fov 26, 俯角 40, 糸は画面の中央よりやや上。ピントは糸から手前（これから）に合わせ、奥（過去）は強くぼかす
// GROUND   時刻表の紙そのもの。10分ごとの罫、20分ごとの折り目
// MOTION   列車と駅名標は折り目を軸に起き上がる。紙は等速で流れる
// SOUND    効果音はおもちゃの音。列車が起き上がるときに高い「ポン」、たたまれるときに低い「コト」。
//          音の高さは路線上の位置（左が低く右が高い、ハ長調の五音音階）。紙の音は使わない。
// BANNED   つや、黒い影、紙の外の机や空
import * as THREE from 'three';
import * as P2 from 'papercraft/lib/paperkit-2d.js';
import { prismFold, paperMaterial } from 'papercraft/lib/paperkit-3d.js';
import { createHarness } from './harness.js';

const $ = (id) => document.getElementById(id);
const DATA = await (await fetch('../data.json')).json();
const WATER = await fetch('./water.json').then((r) => r.json()).catch(() => []);   // 海・川・湖の面（国土地理院ベクトルタイルから。経度・緯度）
const HOLIDAYS = ['2026-11-23', '2027-01-01', '2027-01-11', '2027-02-11', '2027-02-23'];   // GTFSのcalendar_dates
const S = { all: false, map: false, ring: 0, route: 2, day: 'wd', t: 8 * 3600, speed: 60, playing: !matchMedia('(prefers-reduced-motion:reduce)').matches };

// ---- 世界の寸法（1単位 = 1分 = 紙の上の約1cm）---------------------------------------------------------------
const SPAN = 60, X0 = -SPAN / 2;            // 路線の全長を横60単位に収める
const TILE_MIN = 20, TILE_W = 84, TILE_PPU = 32, POOL = 12;   // 時刻表の紙は20分ごとの蛇腹
const INK = '#3a2c22', SHEET = '#e8e6dd', NOW_Z = 0, TRACK = 0.62;
const aspect = innerWidth / innerHeight, FOV = 26;
const DIST = Math.min(180, Math.max(84, (SPAN + 22) / (2 * Math.tan(FOV * Math.PI / 360) * Math.max(1, aspect))));   // 路線の全長が画面に入る距離（レンズは短辺基準）
const K = DIST / 66;

const BAND_FAR = 0.55;                    // 帯の奥（走り終えた時間）のぼけの強さ
const FOCUS = [0, 0.6, 3.5 * K];           // レンズのピントを合わせる点（輪のときは手前の「いま」の糸のあたりへ移す）
const H = createHarness({
  ground: '#dfddd3', autoOpen: false,
  view: { pitch: 40, dist: DIST, fov: FOV, target: [0, 0.5, 1.6 * K] }, focus: FOCUS,
  light: { shadowExtent: 52 * K, distance: 100 * K, leak: '#a0602c' },
  lens: { focusBand: 0.36, ramp: 0.55, maxBlur: 22, nearGain: 0.15, farGain: BAND_FAR,   // 糸から手前はくっきり。奥（過去）は糸を離れるほど少しずつぼけるが、線は追える程度にとどめる
    haze: '#ddd3bd', hazeStart: 40 * K, hazeEnd: 110 * K, hazeAmount: 0.3, greenDesat: 0.1, vignette: 0.02 },
});
// 画面の形（横長・縦長）と上下の操作の札の大きさから、H.start() のあとで決める値
// 輪（角度＝駅、半径＝時間）の寸法。駅は手前の切れ目の左から時計回りに並べ、時間は中心（過去）から外（これから）へとる
// rIn〜rOut が時刻表の紙、rNow が「いま」の糸の輪、rB が駅名標を立てる半径、G が手前の切れ目の角度、zc が輪の中心
const RG = { rB: 28, rOut: 26.8, rIn: 3.2, rNow: 16.4, zc: -3, G: 0.5, k: 1.1, far: 0.22,
  th: (x) => Math.PI / 2 + RG.G / 2 + (2 * Math.PI - RG.G) * (x - X0) / SPAN,
  upm: () => (RG.rOut - RG.rIn) / S.ring,                                    // 1分が半径いくつぶんか（S.ring は半径にとる時間の幅、分）
  r: (t) => RG.rNow + (t - S.t) / 60 * RG.upm(),
  at(x, r) { const a = RG.th(x); return { x: r * Math.cos(a), z: RG.zc + r * Math.sin(a), dx: -Math.sin(a), dz: Math.cos(a), sx: x }; },
  fit(rB, zc) { RG.rB = rB; RG.zc = zc; RG.rOut = rB - 1.2; RG.rIn = RG.rOut * 0.12; RG.rNow = RG.rIn + (RG.rOut - RG.rIn) * 0.56; RG.k = Math.min(1.25, (2 * Math.PI - RG.G) * RG.rNow / SPAN * 0.7); } };
let BOARD_Z = 18 * K, FUT_MIN = 30 * K, PAST_MIN = 90;   // 駅名標を立てるz、手前・奥に見えている時間（分）
H.printGround(({ washes }) => washes(['#dfddd3', '#d8d5c9', '#e5e3da']));

// ---- データ ---------------------------------------------------------------------------------------------------
const hm = (s) => { s = Math.floor(s / 60); return String(Math.floor(s / 60) % 24).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const mixHex = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
function decode(route, day) {   // 30秒単位の差分で詰めた配列を、位置(km)・着・発に戻す
  const km = route.stops.map((s) => s[1]);
  return route[day].map((a) => {
    const pos = [a[3]], arr = [a[4] * 30], dep = [(a[4] + a[5]) * 30];
    for (let i = 6; i < a.length; i += 3) {
      pos.push(pos[pos.length - 1] + a[i]);
      const t = dep[dep.length - 1] + a[i + 1] * 30;
      arr.push(t); dep.push(t + a[i + 2] * 30);
    }
    return { dir: a[0], hs: route.hs[a[1]], ex: a[2], pos, km: pos.map((p) => km[p]), arr, dep, t0: arr[0], t1: dep[dep.length - 1], right: pos[pos.length - 1] > pos[0] };
  });
}
const RT = DATA.map((r) => {
  const total = r.stops[r.stops.length - 1][1], avg = SPAN / (r.stops.length - 1);
  return { r, x: (km) => X0 + SPAN * km / total, avg, trips: {}, boards: null, slots: [], slotOf: new Map(), ink: mixHex(r.color, INK, 0.15),
    scale: Math.min(1.25, Math.max(0.8, avg / 2.2)) };
});
const dayKey = () => (S.day === 'sa' && !RT[S.route].r.sa ? 'hd' : S.day);
const tripsOf = (rt) => { const k = S.day === 'sa' && !rt.r.sa ? 'hd' : S.day; return rt.trips[k] || (rt.trips[k] = decode(rt.r, k)); };
const tripsNow = () => tripsOf(RT[S.route]);
let dayStart = 0, dayEnd = 86400;

// ---- 時刻表の紙: 20分ごとの紙を必要な分だけ刷り、時間に合わせて手前へ送る ---------------------------------
const zOf = (t) => NOW_Z + (t - S.t) / 60;   // これからの時刻ほど手前
const strip = new THREE.Group(); strip.position.y = 0.03; H.scene.add(strip);
function bandGeo() {                                     // 4頂点の四角形。奥の辺と手前の辺の位置と、紙のどこを貼るか（v）は毎コマ placeBand で決める
  const geo = new THREE.BufferGeometry(), x0 = -TILE_W / 2, x1 = TILE_W / 2;
  geo.setAttribute('position', new THREE.Float32BufferAttribute([x0, 0, 0, x1, 0, 0, x0, 0, 1, x1, 0, 1], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2)); geo.setIndex([0, 2, 1, 1, 2, 3]);
  return geo;
}
function placeBand(tile, ta, tb) {                       // tile.idx の紙のうち、時刻 ta〜tb の部分だけを、その時刻の位置に貼る
  const t0 = tile.idx * TILE_MIN * 60, V = (t) => 1 - (t - t0) / (TILE_MIN * 60), P = tile.bg.attributes.position, U = tile.bg.attributes.uv;
  for (const [i, t] of [[0, ta], [1, ta], [2, tb], [3, tb]]) { P.setZ(i, zOf(t)); U.setY(i, V(t)); }
  P.needsUpdate = true; U.needsUpdate = true;
  if (tile.m.geometry !== tile.bg) { tile.m.geometry = tile.bg; tile.m.frustumCulled = false; }
  tile.m.position.set(0, 0, 0); tile.m.rotation.set(0, 0, 0); tile.m.visible = true;
}
const newTile = () => {
  const c = document.createElement('canvas'); c.width = TILE_W * TILE_PPU; c.height = TILE_MIN * TILE_PPU;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = H.renderer.capabilities.getMaxAnisotropy();
  const mat = paperMaterial({ map: tex, normalMap: H.paper.normalMap.clone(), normalScale: 0.9 });
  mat.normalMap.repeat.set(TILE_W / 5, TILE_MIN / 5); mat.normalMap.needsUpdate = true;
  const bg = bandGeo(), m = new THREE.Mesh(bg, mat);
  m.receiveShadow = true; m.visible = false; m.frustumCulled = false; strip.add(m);
  return { c, g: c.getContext('2d'), tex, m, bg, key: null, idx: 0 };
};
const tiles = Array.from({ length: POOL }, newTile);
const cap = newTile();                                   // 「いま」の糸をまたぐ紙の、奥（走り終えた側）の部分。薄い線で刷った同じ紙を、もう1枚だけ用意しておく
function printTile(tile, idx, past) {
  const rt = RT[S.route], { g, c } = tile, p = TILE_PPU, W = c.width, Hh = c.height, t0 = idx * TILE_MIN * 60, t1 = t0 + TILE_MIN * 60;
  const X = (x) => (x + TILE_W / 2) * p, Y = (t) => (t - t0) / 60 * p;       // 紙の奥（上）ほど前の時刻
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = SHEET; g.fillRect(0, 0, W, Hh);
  g.strokeStyle = 'rgba(58,44,34,0.15)'; g.lineWidth = 0.05 * p; g.beginPath();           // 駅の縦罫
  for (const s of rt.r.stops) { g.moveTo(X(rt.x(s[1])), 0); g.lineTo(X(rt.x(s[1])), Hh); } g.stroke();
  g.textBaseline = 'middle'; g.font = `600 ${1.2 * p}px Georgia, "Times New Roman", serif`;
  for (let t = Math.ceil(t0 / 300) * 300; t <= t1; t += 300) {                             // 5分・10分・1時間の横罫と時刻
    const ten = t % 600 === 0, hour = t % 3600 === 0;
    g.strokeStyle = `rgba(58,44,34,${hour ? 0.5 : ten ? 0.28 : 0.13})`; g.lineWidth = (hour ? 0.11 : 0.06) * p;
    g.beginPath(); g.moveTo(X(X0 - 1.4), Y(t)); g.lineTo(X(X0 + SPAN + 1.4), Y(t)); g.stroke();
    if (ten) { g.fillStyle = 'rgba(58,44,34,0.78)'; g.textAlign = 'right'; g.fillText(hm(t), X(X0 - 2), Y(t)); g.textAlign = 'left'; g.fillText(hm(t), X(X0 + SPAN + 2), Y(t)); }
  }
  g.strokeStyle = rt.ink; g.globalAlpha = past ? 0.4 : 0.9; g.lineJoin = 'round'; g.lineCap = 'round';   // スジ: 走り終えた時間は薄く、これからは濃く（平面版・輪と同じ）
  for (const tr of tripsNow()) {
    if (tr.t1 < t0 - 60 || tr.t0 > t1 + 60) continue;
    g.lineWidth = (tr.ex ? 0.3 : 0.15) * (past ? 0.85 : 1) * p; g.beginPath();
    for (let i = 0; i < tr.km.length; i++) {
      const x = X(rt.x(tr.km[i]));
      if (i === 0) g.moveTo(x, Y(tr.arr[i])); else g.lineTo(x, Y(tr.arr[i]));
      if (tr.dep[i] !== tr.arr[i]) g.lineTo(x, Y(tr.dep[i]));
    }
    g.stroke();
  }
  g.globalAlpha = 1;
  for (const [y0, y1] of [[0, 0.7 * p], [Hh, Hh - 0.7 * p]]) {                            // 蛇腹の折り目の陰
    const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, 'rgba(110,74,40,0.16)'); gr.addColorStop(1, 'rgba(110,74,40,0)');
    g.fillStyle = gr; g.fillRect(0, Math.min(y0, y1), W, 0.7 * p);
  }
  g.globalCompositeOperation = 'multiply'; g.fillStyle = tile.pat || (tile.pat = g.createPattern(H.paper.sheet, 'repeat')); g.fillRect(0, 0, W, Hh);
  tile.tex.needsUpdate = true;
}
// 扇形・輪の面を作る。横（u）と縦（v）は uv(r, 角度の割合, x, z) で決める
const RING_NA = 144;
function sectorGeo(rin, rout, a0, a1, nr, na, uv) {
  const pos = [], uvs = [], nor = [], idx = [];
  for (let j = 0; j <= na; j++) for (let i = 0; i <= nr; i++) {
    const r = rin + (rout - rin) * i / nr, a = a0 + (a1 - a0) * j / na, x = r * Math.cos(a), z = r * Math.sin(a);
    pos.push(x, 0, z); nor.push(0, 1, 0); uvs.push(...uv(r, (a - a0) / (a1 - a0), x, z));
  }
  const at = (i, j) => j * (nr + 1) + i;
  for (let j = 0; j < na; j++) for (let i = 0; i < nr; i++) idx.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geo.setIndex(idx);
  return geo;
}
const RING_PAD = 12;                                     // 上下の半分それぞれの、前後にはみ出して刷る幅（画素）。貼り分けの境目で隣の色がにじまないように
function printRingTile(tile, idx) {
  const rt = RT[S.route], { g, c } = tile, p = TILE_PPU, W = c.width, Hh = c.height, hH = Hh / 2, t0 = idx * TILE_MIN * 60, t1 = t0 + TILE_MIN * 60;
  const upm = RG.upm(), ym = (hH - 2 * RING_PAD) / TILE_MIN, X = (x) => (x + TILE_W / 2) * p, lw = (w) => w / upm * ym;   // ym: 1分の画素数。lw: 紙の上での太さ→画素（縦は半径に貼られて大きく縮む）
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = SHEET; g.fillRect(0, 0, W, Hh);
  const trips = tripsNow().filter((tr) => tr.t1 >= t0 - 120 && tr.t0 <= t1 + 120);
  for (const past of [true, false]) {
    const off = past ? 0 : hH, Y = (t) => off + RING_PAD + (t - t0) / 60 * ym;
    g.save(); g.beginPath(); g.rect(0, off, W, hH); g.clip();
    g.strokeStyle = 'rgba(58,44,34,0.24)'; g.lineWidth = 0.05 * p; g.beginPath();           // 駅の線（中心からの放射線になる）
    for (const st of rt.r.stops) { g.moveTo(X(rt.x(st[1])), off); g.lineTo(X(rt.x(st[1])), off + hH); } g.stroke();
    for (let t = Math.ceil(t0 / 300) * 300; t <= t1; t += 300) {                             // 5分・10分・1時間の輪
      const ten = t % 600 === 0, hour = t % 3600 === 0;
      g.strokeStyle = `rgba(58,44,34,${hour ? 0.5 : ten ? 0.28 : 0.13})`; g.lineWidth = lw(hour ? 0.085 : ten ? 0.05 : 0.035);
      g.beginPath(); g.moveTo(0, Y(t)); g.lineTo(W, Y(t)); g.stroke();
    }
    g.strokeStyle = rt.ink; g.globalAlpha = past ? 0.3 : 0.95; g.lineCap = 'butt';   // スジ: どちらも路線の色。走り終えた時間は薄く、これからは濃く
    for (const tr of trips) {
      g.lineWidth = lw((tr.ex ? 0.1 : 0.062) * (past ? 0.85 : 1)); g.beginPath();           // 走っている区間だけを太く刷り、停車は細い線でつなぐ
      for (let i = 0; i + 1 < tr.km.length; i++) { g.moveTo(X(rt.x(tr.km[i])), Y(tr.dep[i])); g.lineTo(X(rt.x(tr.km[i + 1])), Y(tr.arr[i + 1])); }
      g.stroke(); g.lineWidth = 0.05 * p; g.beginPath();
      for (let i = 0; i < tr.km.length; i++) if (tr.dep[i] !== tr.arr[i]) { const x = X(rt.x(tr.km[i])); g.moveTo(x, Y(tr.arr[i])); g.lineTo(x, Y(tr.dep[i])); }
      g.stroke();
    }
    g.globalAlpha = 1;
    const cr = lw(0.4);                                                                      // 20分ごとの折り目の陰
    for (const [y0, y1] of [[Y(t0), Y(t0) + cr], [Y(t1), Y(t1) - cr]]) {
      const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, 'rgba(110,74,40,0.16)'); gr.addColorStop(1, 'rgba(110,74,40,0)');
      g.fillStyle = gr; g.fillRect(0, Math.min(y0, y1), W, cr);
    }
    g.restore();
  }
  g.globalCompositeOperation = 'multiply'; g.fillStyle = tile.pat || (tile.pat = g.createPattern(H.paper.sheet, 'repeat')); g.fillRect(0, 0, W, Hh);
  tile.tex.needsUpdate = true;
}
function updateRing() {
  cap.m.visible = false;                                  // 輪: 20分ごとの紙を輪の帯にして、外（これから）から中心（過去）へ送る
  const upm = RG.upm(), len = TILE_MIN * 60, tA = S.t - (RG.rNow - RG.rIn) / upm * 60, tB = S.t + (RG.rOut - RG.rNow) / upm * 60, want = new Map();
  for (let i = Math.floor(tB / len); i >= Math.floor(tA / len) && want.size < POOL; i--) want.set(`${S.route}|${dayKey()}|r${S.ring}|${i}`, i);
  const free = tiles.filter((t) => !want.has(t.key));
  for (const t of tiles) if (want.has(t.key)) want.delete(t.key);
  for (const [key, idx] of want) { const t = free.pop(); if (!t) break; t.key = key; t.idx = idx; printRingTile(t, idx); }
  for (const t of free) { t.m.visible = false; t.key = null; }
  if (!RG.cs || RG.csG !== RG.G) {                       // 角度ごとの cos・sin と、紙の横位置
    RG.cs = []; RG.csG = RG.G;
    for (let j = 0; j <= RING_NA; j++) { const x = X0 - 0.3 + (SPAN + 0.6) * j / RING_NA, a = RG.th(x); RG.cs.push([Math.cos(a), Math.sin(a), (x + TILE_W / 2) / TILE_W]); }
  }
  for (const t of tiles) if (t.key) {
    if (!t.rg) t.rg = sectorGeo(1, 2, 0, 1, 3, RING_NA, (r, f) => [f, 0]);   // 輪の帯4本ぶんの頂点: 内の端・「いま」（過去の色）・「いま」（これからの色）・外の端
    const t0 = t.idx * len, ta = Math.max(tA, t0), tb = Math.min(tB, t0 + len);
    if (tb <= ta) { t.m.visible = false; continue; }
    const tm = Math.min(tb, Math.max(ta, S.t)), Hh = t.c.height, V = (tt) => 1 - (RING_PAD + (tt - t0) / len * (Hh / 2 - 2 * RING_PAD)) / Hh;
    const rs = [RG.r(ta), RG.r(tm), RG.r(tm), RG.r(tb)], vs = [V(ta), V(tm), V(tm) - 0.5, V(tb) - 0.5], P = t.rg.attributes.position, U = t.rg.attributes.uv;
    RG.cs.forEach(([c, sn, u], j) => { for (let i = 0; i < 4; i++) { P.setXYZ(j * 4 + i, rs[i] * c, 0, rs[i] * sn); U.setXY(j * 4 + i, u, vs[i]); } });
    P.needsUpdate = true; U.needsUpdate = true;
    t.m.geometry = t.rg; t.m.frustumCulled = false; t.m.visible = true; t.m.position.set(0, 0, RG.zc); t.m.rotation.set(0, 0, 0);
  }
}
function updateTiles() {
  if (S.all) return;
  if (S.ring) return updateRing();
  const len = TILE_MIN * 60, lo = Math.floor((S.t - PAST_MIN * 60) / len), hi = Math.floor((S.t + FUT_MIN * 60) / len), cur = Math.floor(S.t / len), want = new Map();
  const pastOf = (i) => (i + 1) * len <= S.t;            // 紙全体が走り終えた時間か。糸をまたぐ紙は「これから」の側で刷る
  for (let i = hi; i >= lo && want.size < POOL; i--) want.set(`${S.route}|${dayKey()}|${i}|${pastOf(i) ? 'p' : 'f'}`, i);   // 手前（これから）を優先して刷る
  const free = tiles.filter((t) => !want.has(t.key));
  for (const t of tiles) if (want.has(t.key)) want.delete(t.key);
  for (const [key, idx] of want) { const t = free.pop(); if (!t) break; t.key = key; t.idx = idx; printTile(t, idx, pastOf(idx)); }
  for (const t of free) { t.m.visible = false; t.key = null; }
  const e = 0.9;                                         // 20分ごとの紙の継ぎ目に残す、わずかなすき間（秒）
  for (const t of tiles) if (t.key) { const t0 = t.idx * len; placeBand(t, t.idx === cur ? Math.max(t0 + e, S.t) : t0 + e, t0 + len - e); }
  const cKey = `${S.route}|${dayKey()}|${cur}|p`;         // 糸をまたぐ紙の、糸より奥の部分は、薄い線で刷ったもう1枚を貼る
  if (cur < lo || S.t - cur * len <= e) { cap.m.visible = false; return; }
  if (cap.key !== cKey) { cap.key = cKey; cap.idx = cur; printTile(cap, cur, true); }
  placeBand(cap, cur * len + e, S.t);
}

// ---- 「いま」の赤い糸 -------------------------------------------------------------------------------------------
const nowThread = new THREE.Mesh(new THREE.BoxGeometry(SPAN + 5, 0.05, 0.13), paperMaterial({ color: '#c2432c', map: H.paper.map }));
nowThread.position.set(0, 0.075, NOW_Z); nowThread.receiveShadow = true; H.scene.add(nowThread);

// ---- 輪の台紙・「いま」の糸の輪・中心の札・時刻の札 -------------------------------------------------------------
// 手前の切れ目に細長い台紙を敷き、その上を10分ごとの時刻の札が、外（これから）から中心（過去）へ流れる
const ringG = new THREE.Group(); ringG.visible = false; H.scene.add(ringG);
let deco = null, decoKey = '';
const LABELS = 22, labelBg = '#f8f3e4';
function ringDeco() {
  const rt = RT[S.route], hw = RG.G / 2 - 0.04, rMin = RG.rIn - 0.4, rMax = RG.rB + 0.7, bw = 2 * rMax * Math.sin(hw), z0 = rMin * Math.cos(hw), bh = rMax - z0, hubR = RG.rIn - 0.12;
  const card = (w, h, ppu) => { const c = document.createElement('canvas'); c.width = Math.round(w * ppu); c.height = Math.round(h * ppu); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; return { c, g: c.getContext('2d'), tex, ppu }; };
  const flat = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; return m; };
  if (!deco || deco.R !== RG.rB) {
    ringG.clear();
    const base = flat(new THREE.CircleGeometry(RG.rOut + 0.35, 128), paperMaterial({ color: '#c6bfad', map: H.paper.map }), 0.012);
    base.material.polygonOffset = true; base.material.polygonOffsetFactor = 1; base.material.polygonOffsetUnits = 2;
    const rc = card(bw, bh, 24), hc = card(hubR * 2, hubR * 2, 48);
    const ruler = new THREE.Mesh(sectorGeo(rMin, rMax, Math.PI / 2 - hw, Math.PI / 2 + hw, 6, 8, (r, f, x, z) => [(x + bw / 2) / bw, 1 - (z - z0) / bh]), paperMaterial({ map: rc.tex }));
    ruler.position.y = 0.035; ruler.receiveShadow = true;
    const hub = flat(new THREE.CircleGeometry(hubR, 64), paperMaterial({ map: hc.tex }), 0.05);
    const thread = new THREE.Mesh(new THREE.TorusGeometry(RG.rNow, 0.06, 6, 200), paperMaterial({ color: '#c2432c', map: H.paper.map })); thread.rotation.x = Math.PI / 2; thread.position.y = 0.1;
    const labels = Array.from({ length: LABELS }, () => { const q = card(3.1, 1.3, 64), m = flat(new THREE.PlaneGeometry(1, 1), paperMaterial({ map: q.tex }), 0.06); m.visible = false; return Object.assign(q, { m, t: null }); });
    ringG.add(base, ruler, hub, thread, ...labels.map((q) => q.m)); deco = { R: RG.rB, rc, hc, labels, hw };
  }
  const key = `${S.route}|${RG.rB}`; if (key === decoKey) return; decoKey = key;
  const font = (px, w = 700) => `${w} ${px}px "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif`;
  const paper = (q) => { q.g.globalCompositeOperation = 'multiply'; q.g.fillStyle = q.g.createPattern(H.paper.sheet, 'repeat'); q.g.fillRect(0, 0, q.c.width, q.c.height); q.g.globalCompositeOperation = 'source-over'; q.tex.needsUpdate = true; };
  { const { c, g, ppu } = deco.rc, mx = c.width / 2, Z = (r) => (r - z0) * ppu;   // 切れ目の台紙: 文字は入れず、外の端に路線の色の帯だけ
    g.fillStyle = '#efe7d3'; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = rt.r.color; g.lineWidth = 0.5 * ppu; g.beginPath(); g.arc(mx, Z(0), (rMax - 0.25) * ppu, 0, Math.PI * 2); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    paper(deco.rc); }
  { const { c, g, ppu } = deco.hc, m = c.width / 2;                              // 中心の札: 文字は入れず、路線の色の輪だけ
    g.fillStyle = '#f4eddb'; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = rt.r.color; g.lineWidth = 0.22 * ppu; g.beginPath(); g.arc(m, m, (hubR - 0.22) * ppu, 0, Math.PI * 2); g.stroke();
    paper(deco.hc); }
}
function updateLabels() {                                // 10分ごとの時刻の札。中心に近づくほど切れ目が狭くなるので、札も小さくする
  if (!deco) return;
  const upm = RG.upm(), fh = Math.min(1.1, 6.2 * upm), lw = fh * 3.1, lh = fh * 1.3, sinH = Math.sin(deco.hw), want = new Map();
  const tA = S.t - (RG.rNow - RG.rIn - 0.6) / upm * 60, tB = S.t + (RG.rOut - RG.rNow + 0.3) / upm * 60;
  for (let t = Math.ceil(tA / 600) * 600; t <= tB && want.size < LABELS; t += 600) want.set(t, 1);
  const free = deco.labels.filter((q) => !want.has(q.t));
  for (const q of deco.labels) if (want.has(q.t)) want.delete(q.t);
  for (const t of want.keys()) {
    const q = free.pop(); if (!q) break; q.t = t;
    const { c, g } = q, hour = t % 3600 === 0;
    g.fillStyle = labelBg; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = hour ? 'rgba(46,34,26,0.96)' : 'rgba(58,44,34,0.74)'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `${hour ? 700 : 600} ${c.height * 0.74}px Georgia, "Times New Roman", serif`; g.fillText(hm(t), c.width / 2, c.height * 0.54);
    q.tex.needsUpdate = true;
  }
  for (const q of free) { q.m.visible = false; q.t = null; }
  for (const q of deco.labels) if (q.t != null) {
    const r = RG.r(q.t), k = Math.min(1, 2 * r * sinH / (lw + 0.5));
    q.m.visible = true; q.m.position.z = r; q.m.scale.set(lw * k, lh * k, 1);
  }
}
const HOW = $('how').textContent;
function applyShape() {                                  // 帯か輪かに合わせて、「いま」の糸・ピント・ぼかし・説明を切り替える
  const d = S.ring && !S.all;
  ringG.visible = !!d; ringG.position.set(0, 0, RG.zc);
  if (d) ringDeco();
  if (!S.all) nowThread.visible = !d;
  FOCUS[2] = d ? RG.zc + RG.rNow * 0.8 : 3.5 * K;
  if (POST) POST.o.farGain = S.all ? 0.2 : d ? RG.far : BAND_FAR;
  document.querySelectorAll('#shape button').forEach((b) => b.setAttribute('aria-pressed', !S.all && +b.dataset.d === S.ring));
  $('how').textContent = d ? `時刻表の紙を輪にしました。駅を円周に並べ、時間を中心から外へ2時間ぶんとっています。赤い糸の輪が「いま」で、輪の外がこれから、内が走り終えた時間です。スジは、走り終えた時間を薄く、これからを濃く刷っています。糸の上の列車が、いま走っている列車です。` : HOW;
}

// ---- 列車: 一枚の厚紙を筒に折った箱。側面に窓と路線色の帯、屋根に進行方向の矢 -----------------------------
function trainNode(rt, seed) {
  const s = rt.scale, L = 2.0 * s, D = 0.62 * s, Hh = 0.66 * s, col = rt.r.color;
  const side = (P) => {
    P.gradient('#f6efde', '#e7ddc8', 0);
    P.layer([[0, Hh * 0.13], [L, Hh * 0.13], [L, Hh * 0.4], [0, Hh * 0.4]], col, { depth: 0.3 });
    P.layer((g) => { g.fillStyle = '#39414f'; const n = 5, w = L * 0.9 / n; for (let i = 0; i < n; i++) g.fillRect(L * 0.05 + i * w + w * 0.14, Hh * 0.5, w * 0.72, Hh * 0.32); }, '#39414f', { depth: 0.25 });
    P.innerShade('#5a3a20', { alpha: 0.22, blurPx: 5 });
  };
  const end = (P) => {
    P.gradient('#f6efde', '#e7ddc8', 0);
    P.layer([[0, Hh * 0.13], [D, Hh * 0.13], [D, Hh * 0.4], [0, Hh * 0.4]], col, { depth: 0.3 });
    P.layer([[D * 0.14, Hh * 0.5], [D * 0.86, Hh * 0.5], [D * 0.86, Hh * 0.84], [D * 0.14, Hh * 0.84]], '#39414f', { depth: 0.25 });
  };
  const roof = (P) => {
    P.gradient('#938c7b', '#817a6a', 0.6);
    P.layer((g) => { g.fillStyle = '#aba48f'; for (const cx of [-L * 0.3, L * 0.3]) g.fillRect(cx - L * 0.09, D * 0.28, L * 0.18, D * 0.44); }, '#aba48f', { depth: 0.3 });
    P.layer([[-L * 0.1, D * 0.2], [L * 0.02, D * 0.2], [L * 0.13, D * 0.5], [L * 0.02, D * 0.8], [-L * 0.1, D * 0.8], [L * 0.01, D * 0.5]], '#f4ecd8', { depth: 0.25 });   // 進行方向の矢
  };
  return prismFold([[-L / 2, D / 2], [L / 2, D / 2], [L / 2, -D / 2], [-L / 2, -D / 2]], { h: Hh, roof: 'flat', center: true, paper: H.paper, seed,
    thickness: 0.05, edgeWidth: 0.035, paints: { wall: [side, end, side, end], roof }, print: { pxPerUnit: 84, effects: 1 } });
}
function takeSlot(rt) {
  let s = rt.slots.find((q) => !q.trip && !q.closing);
  if (!s) {
    const h = H.popup(null, null, { node: trainNode(rt, 300 + rt.slots.length * 13), x: 0, z: 0, height: 0.66 * rt.scale, level: true, order: 0 });
    s = { h, trip: null, closing: false, seen: 0 }; rt.slots.push(s);
  }
  return s;
}
let frameN = 0, running = [];
function updateTrains(jump) {
  frameN++; running = [];
  const shrink = 1 - 0.3 * ALL.m;                      // 地図では路線が込み合うので、列車を少し小さくする
  if (S.all) RT.forEach((rt, i) => runTrains(rt, jump, (km) => ALL.place(rt, i, km), ALL.k(rt) * shrink));   // 全路線: 並べた糸、または地図の上
  else if (S.ring) { const rt = RT[S.route]; runTrains(rt, jump, (km) => RG.at(rt.x(km), RG.rNow), RG.k); }   // 輪: 「いま」の糸の輪の上を回る
  else { const rt = RT[S.route]; runTrains(rt, jump, (km) => ({ x: rt.x(km), z: NOW_Z, dx: 1, dz: 0 }), 1); }
}
function runTrains(rt, jump, place, k) {   // place(km) は、その位置の座標と線路の向き（単位ベクトル）を返す
  const t = S.t;
  for (const tr of tripsOf(rt)) {
    if (t < tr.t0 || t > tr.t1) continue;
    let s = rt.slotOf.get(tr);
    if (!s) {   // 始発: 紙から起き上がる（時刻を飛ばしたときは、立った状態から）
      s = takeSlot(rt); s.trip = tr; s.closing = false; rt.slotOf.set(tr, s); s.h.group.visible = true;
      if (jump) s.h.reset(1); else { s.h.reset(0); const P0 = place(tr.km[0]); trainFold(s.h, true, P0.sx ?? P0.x); }
    }
    let i = 0; while (i < tr.arr.length - 1 && tr.arr[i + 1] <= t) i++;
    let km = tr.km[i], stopped = true, next = i;
    if (t > tr.dep[i] && i < tr.arr.length - 1) { km += (tr.km[i + 1] - km) * (t - tr.dep[i]) / (tr.arr[i + 1] - tr.dep[i]); stopped = false; next = i + 1; }
    const g = s.h.group, P = place(km), side = (tr.dir === 0 ? -TRACK : TRACK) * rt.scale * k;   // 上りと下りを、線路の向きに直角にずらす
    g.position.x = P.x - P.dz * side; g.position.z = P.z + P.dx * side; g.rotation.y = Math.atan2(-P.dz, P.dx) + (tr.right ? 0 : Math.PI); g.scale.setScalar(k);
    s.sx = P.sx ?? g.position.x; s.seen = frameN; running.push({ s, tr, stopped, next, rt });
  }
  for (const s of rt.slots) {
    if (s.trip && s.seen !== frameN) {   // 終点: 紙にたたまれる
      rt.slotOf.delete(s.trip); s.trip = null;
      if (jump) { s.h.reset(0); s.h.group.visible = false; } else { trainFold(s.h, false, s.sx ?? s.h.group.position.x); s.closing = true; }
    }
    if (s.closing && s.h.p < 0.03) { s.closing = false; s.h.group.visible = false; }
  }
}
const parkAll = () => RT.forEach(parkTrains);
function parkTrains(rt) { for (const s of rt.slots) { s.trip = null; s.closing = false; s.h.reset(0); s.h.group.visible = false; } rt.slotOf.clear(); }

// ---- 駅名標: 柱の上の札に、縦書きの駅名と路線色の帯。画面の手前に並ぶ、駅の軸の見出し ---------------------------------------------------------
function boardsFor(rt) {
  if (rt.boards) return rt.boards;
  const ch = Math.min(0.72, Math.max(0.56, rt.avg * 0.42)), w = ch * 1.55, xs = rt.r.stops.map((s) => rt.x(s[1]));
  let minGap = Infinity; for (let i = 1; i < xs.length; i++) minGap = Math.min(minGap, xs[i] - xs[i - 1]);
  const two = minGap < w * 1.12;   // 駅が詰まっている路線は、札を前後2列に振り分ける
  rt.boardOff = rt.r.stops.map((_, i) => (two && i % 2 ? 2.4 : 0));
  rt.boardW = w; rt.minGap = minGap;
  rt.boards = rt.r.stops.map(([name], i) => {
    const n = [...name], ph = 0.5, band = 0.24, top = 0.16, Hh = ph + band + n.length * ch * 1.06 + top * 2, pw = w * 0.13;
    const pts = [[-pw, 0], [pw, 0], [pw, ph], [w / 2, ph], [w / 2, Hh], [-w / 2, Hh], [-w / 2, ph], [-pw, ph]];
    const paint = (P) => {
      P.fill('#6b5a48');
      P.layer([[-w / 2, ph], [w / 2, ph], [w / 2, Hh], [-w / 2, Hh]], '#f4eddb', { depth: 0.5 });
      P.layer([[-w / 2, ph], [w / 2, ph], [w / 2, ph + band], [-w / 2, ph + band]], rt.r.color, { depth: 0.3 });
      P.draw((g) => {   // 文字は墨一色で刷る。キャンバスの画素座標に直して描く（小さすぎるフォント指定を避ける）
        const m = g.getTransform(); g.setTransform(1, 0, 0, 1, 0, 0);
        g.fillStyle = 'rgba(46,34,26,0.92)'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = `700 ${ch * m.a}px "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif`;
        n.forEach((c, j) => {
          const px = m.e, py = m.d * (Hh - top - ch * 1.06 * (j + 0.5)) + m.f;
          g.save(); g.translate(px, py); if ('ー（）'.includes(c)) g.rotate(Math.PI / 2); g.fillText(c, 0, 0); g.restore();
        });
      });
    };
    const z = BOARD_Z - rt.boardOff[i];   // 画面の手前の端に固定する。紙の縦罫をたどると、糸の上の列車につながる
    const h = H.popup(pts, paint, { x: xs[i], z, yaw: ((i * 37) % 7 - 3) * 0.012, res: 2.4, effects: 1, order: i * 0.2 });
    h.group.visible = false;
    return h;
  });
  return rt.boards;
}
let shown = -1; const hiding = [];
function showRoute(i, now) {
  if (shown >= 0 && shown !== i) {
    const old = RT[shown]; parkTrains(old);
    old.boards.forEach((h, j) => H.fold(h, false, j * 0.012)); hiding.push({ at: now + 1.6, hs: old.boards });
  }
  if (shown !== i) { boardsFor(RT[i]).forEach((h, j) => { h.group.visible = true; h.reset(0); H.fold(h, true, 0.35 + j * 0.035); }); toyRun([72, 76, 79, 84], 0.09); lastToy = performance.now() + 400; }
  shown = i;
}

// ---- 全路線のいま: 時間の軸を外し、6路線の「いま」だけを見せる。並べ方は2通りで、変形して行き来する --------------
//   並べる: 6本の糸を奥行きに並べる。横は実距離の比率      地図: 駅を緯度経度の位置に置く。駅と駅は直線で結ぶ
const KM_MAX = Math.max(...RT.map((rt) => rt.r.stops[rt.r.stops.length - 1][1]));
const ALL = { x: (km) => X0 + SPAN * km / KM_MAX, z: [], k: (rt) => (rt.r.id === '6' ? 0.42 : 0.66) / rt.scale, group: null, m: 0, pts: [],
  place(rt, i, km) {                                    // 路線の起点からkmの位置と、そこでの線路の向き
    const st = rt.r.stops, P = ALL.pts[i]; let j = 0; while (j < st.length - 2 && st[j + 1][1] <= km) j++;
    const a = P[j], b = P[j + 1], f = (km - st[j][1]) / (st[j + 1][1] - st[j][1] || 1), dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
    return { x: a.x + dx * f, z: a.z + dz * f, dx: dx / L, dz: dz / L };
  } };
let POST = null, pending = null, switching = false;
function buildAll() {
  if (ALL.group) return;
  const zFar = -0.55 * BOARD_Z, zNear = BOARD_Z - 4, gap = (zNear - zFar) / (RT.length - 1), d0 = zFar - 6, d1 = zNear + 5, p = 28;
  ALL.z = RT.map((_, i) => zFar + i * gap);
  ALL.row = RT.map((rt, i) => rt.r.stops.map((s) => ({ x: ALL.x(s[1]), z: ALL.z[i] })));
  // 地図: 緯度経度を平面に直し、紙に収まる縮尺で置く。北が奥
  const all = RT.flatMap((rt) => rt.r.stops), lat0 = (Math.min(...all.map((s) => s[2])) + Math.max(...all.map((s) => s[2]))) / 2, lon0 = (Math.min(...all.map((s) => s[3])) + Math.max(...all.map((s) => s[3]))) / 2;
  const kx = 111.32 * Math.cos(lat0 * Math.PI / 180), ky = 110.57, wKm = (Math.max(...all.map((s) => s[3])) - Math.min(...all.map((s) => s[3]))) * kx, hKm = (Math.max(...all.map((s) => s[2])) - Math.min(...all.map((s) => s[2]))) * ky;
  const sc = Math.min((SPAN - 4) / wKm, (zNear - zFar + 4) / hKm), zc = (zFar + zNear) / 2;
  ALL.map = RT.map((rt) => rt.r.stops.map((s) => ({ x: (s[3] - lon0) * kx * sc, z: zc - (s[2] - lat0) * ky * sc })));
  ALL.pts = ALL.row.map((r) => r.map((q) => ({ ...q })));
  const sans = '"Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif', Wp = TILE_W * p, Hp = Math.round((d1 - d0) * p), X = (x) => (x + TILE_W / 2) * p, Y = (z) => (z - d0) * p;
  const sheetOf = (draw) => {
    const c = document.createElement('canvas'); c.width = Wp; c.height = Hp; const g = c.getContext('2d');
    g.fillStyle = SHEET; g.fillRect(0, 0, Wp, Hp); g.textBaseline = 'middle'; draw(g);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = g.createPattern(H.paper.sheet, 'repeat'); g.fillRect(0, 0, Wp, Hp);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = H.renderer.capabilities.getMaxAnisotropy();
    const mat = paperMaterial({ map: tex, normalMap: H.paper.normalMap.clone(), normalScale: 0.9 });
    mat.normalMap.repeat.set(TILE_W / 5, (d1 - d0) / 5); mat.normalMap.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(TILE_W, d1 - d0), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(0, 0.03, (d0 + d1) / 2); m.receiveShadow = true; return m;
  };
  ALL.plain = sheetOf(() => {});                       // 変形の途中に見せる、何も刷っていない紙
  ALL.rowSheet = sheetOf((g) => RT.forEach((rt, i) => {
    const z = ALL.z[i], st = rt.r.stops, total = st[st.length - 1][1], name = rt.r.name.replace(/（.*/, '');
    g.textAlign = 'left'; g.fillStyle = rt.ink; g.font = `700 ${1.5 * p}px ${sans}`; g.fillText(name, X(X0), Y(z - 2.5));
    const nw = g.measureText(name).width;
    g.fillStyle = 'rgba(58,44,34,0.7)'; g.font = `600 ${0.95 * p}px ${sans}`; g.fillText(`${total.toFixed(1)} km・${st.length}駅`, X(X0) + nw + 0.8 * p, Y(z - 2.4));
    g.fillText(st[0][0], X(X0), Y(z + 2.0)); g.textAlign = 'right'; g.fillText(st[st.length - 1][0], X(ALL.x(total)), Y(z + 2.0));   // 両端の駅
  }));
  ALL.mapSheet = sheetOf((g) => {
    // 水域を青い紙の色で刷る。穴（島や中州）は偶奇規則で抜く
    const wx = (lon) => X((lon - lon0) * kx * sc), wy = (lat) => Y(zc - (lat - lat0) * ky * sc);
    g.fillStyle = '#86b4dc'; g.strokeStyle = 'rgba(50,100,150,0.6)'; g.lineWidth = 0.035 * p; g.lineJoin = 'round';
    for (const poly of WATER) {
      g.beginPath();
      for (const ring of poly) { ring.forEach(([lon, lat], k) => (k ? g.lineTo(wx(lon), wy(lat)) : g.moveTo(wx(lon), wy(lat)))); g.closePath(); }
      g.fill('evenodd'); g.stroke();
    }                       // 地図の紙: 路線名、両端の駅、乗換駅（同じ駅名が2路線以上にある駅）。重なる名前は刷らない
    const placed = [], count = new Map(); for (const rt of RT) for (const n of new Set(rt.r.stops.map((s) => s[0]))) count.set(n, (count.get(n) || 0) + 1);
    const put = (text, q, font, color, off) => {
      g.font = font; const w = g.measureText(text).width, h = parseFloat(font.match(/([\d.]+)px/)[1]) * 1.15, cx = X(q.x), cy = Y(q.z);
      const o = off * p;                                // 駅の印の右、左、手前、奥の順に、空いている場所を探す（単位は画素）
      for (const [ax, ay, al] of [[o, 0, 'left'], [-o, 0, 'right'], [0, o + h * 0.55, 'center'], [0, -o - h * 0.55, 'center']]) {
        const x0 = cx + ax - (al === 'right' ? w : al === 'center' ? w / 2 : 0), y0 = cy + ay - h / 2, r = [x0 - 3, y0 - 2, x0 + w + 3, y0 + h + 2];
        if (r[0] < 0 || r[2] > Wp || r[1] < 0 || r[3] > Hp || placed.some((o) => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1])) continue;
        placed.push(r); g.fillStyle = color; g.textAlign = 'left'; g.fillText(text, x0, y0 + h / 2); return true;
      }
      return false;
    };
    for (const row of ALL.map) for (const q of row) placed.push([X(q.x) - 0.3 * p, Y(q.z) - 0.3 * p, X(q.x) + 0.3 * p, Y(q.z) + 0.3 * p]);   // 駅の印の上には刷らない
    RT.forEach((rt, i) => {                             // 路線名は、路線網の中心から遠いほうの端に
      const M = ALL.map[i], a = M[0], b = M[M.length - 1], far = Math.hypot(a.x, a.z - zc) > Math.hypot(b.x, b.z - zc) ? a : b;
      const near = far === a ? b : a, nm = rt.r.name.replace(/（.*/, ''), f = `700 ${1.25 * p}px ${sans}`;
      put(nm, far, f, rt.ink, 1.5) || put(nm, far, f, rt.ink, 3.2) || put(nm, near, f, rt.ink, 1.5) || put(nm, near, f, rt.ink, 3.2);   // 空いていなければ、少し離すか、反対の端に
    });
    const done = new Set(), small = `600 ${0.85 * p}px ${sans}`, name = (n, q) => { if (!done.has(n) && put(n, q, small, 'rgba(58,44,34,0.78)', 0.45)) done.add(n); };
    RT.forEach((rt, i) => { const st = rt.r.stops, M = ALL.map[i]; name(st[0][0], M[0]); name(st[st.length - 1][0], M[M.length - 1]); });
    RT.forEach((rt, i) => rt.r.stops.forEach((s, j) => { if (count.get(s[0]) > 1) name(s[0], ALL.map[i][j]); }));
    // 方位と縮尺
    const bx = X(X0 + SPAN - 2), by = Y(zNear + 2.6); g.strokeStyle = g.fillStyle = 'rgba(58,44,34,0.75)'; g.lineWidth = 0.09 * p;
    g.beginPath(); g.moveTo(bx - 5 * sc * p, by); g.lineTo(bx, by); g.moveTo(bx - 5 * sc * p, by - 0.3 * p); g.lineTo(bx - 5 * sc * p, by + 0.3 * p); g.moveTo(bx, by - 0.3 * p); g.lineTo(bx, by + 0.3 * p); g.stroke();
    g.font = small; g.textAlign = 'center'; g.fillText('5 km', bx - 2.5 * sc * p, by - 0.9 * p);
    const nx = X(X0 + SPAN - 1), ny = Y(zFar - 3.2); g.beginPath(); g.moveTo(nx, ny - 1.0 * p); g.lineTo(nx - 0.45 * p, ny + 0.3 * p); g.lineTo(nx + 0.45 * p, ny + 0.3 * p); g.closePath(); g.fill(); g.fillText('北', nx, ny + 1.1 * p);
  });
  ALL.group = new THREE.Group(); ALL.group.add(ALL.plain, ALL.rowSheet, ALL.mapSheet);
  // 糸は駅と駅のあいだを1本ずつ。並べたときは赤い糸、地図では路線の色になる
  const segGeo = new THREE.BoxGeometry(1, 0.05, 0.13), dotGeo = new THREE.CircleGeometry(0.19, 14), dotMat = paperMaterial({ color: INK, map: H.paper.map });
  ALL.mat = RT.map(() => paperMaterial({ color: '#c2432c', map: H.paper.map }));
  ALL.seg = RT.map((rt, i) => rt.r.stops.slice(1).map(() => { const m = new THREE.Mesh(segGeo, ALL.mat[i]); m.receiveShadow = true; ALL.group.add(m); return m; }));
  ALL.dot = RT.map((rt) => rt.r.stops.map(() => { const m = new THREE.Mesh(dotGeo, dotMat); m.rotation.x = -Math.PI / 2; ALL.group.add(m); return m; }));
  ALL.group.visible = false; H.scene.add(ALL.group);
  ALL.m = S.map ? 1 : 0; applyMorph();
}
const _red = new THREE.Color('#c2432c'), _rc = new THREE.Color();
function applyMorph() {                                 // m: 0 = 並べる、1 = 地図。駅を2つの位置のあいだで動かし、糸と駅の印を合わせる
  const m = ALL.m, e = m * m * (3 - 2 * m);
  RT.forEach((rt, i) => {
    const P = ALL.pts[i], A = ALL.row[i], B = ALL.map[i];
    for (let j = 0; j < P.length; j++) { P[j].x = A[j].x + (B[j].x - A[j].x) * e; P[j].z = A[j].z + (B[j].z - A[j].z) * e; ALL.dot[i][j].position.set(P[j].x, 0.105, P[j].z); }
    for (let j = 0; j < P.length - 1; j++) {
      const a = P[j], b = P[j + 1], s = ALL.seg[i][j], dx = b.x - a.x, dz = b.z - a.z;
      s.position.set((a.x + b.x) / 2, 0.075, (a.z + b.z) / 2); s.scale.x = Math.hypot(dx, dz) + 0.1; s.rotation.y = Math.atan2(-dz, dx);
    }
    ALL.mat[i].color.copy(_red).lerp(_rc.set(rt.r.color), e);
  });
  ALL.rowSheet.visible = m < 0.005; ALL.mapSheet.visible = m > 0.995; ALL.plain.visible = !ALL.rowSheet.visible && !ALL.mapSheet.visible;
}
function morphStep(dt) {
  if (!ALL.group || !ALL.group.visible) return;
  const to = S.map ? 1 : 0; if (ALL.m === to) return;
  const d = dt / 1.4; ALL.m = to > ALL.m ? Math.min(to, ALL.m + d) : Math.max(to, ALL.m - d);   // 1.4秒かけて変形する
  applyMorph();
}
function setLayout(map) {                               // 「並べる／地図」の切り替え
  S.map = map; writeHash(); document.querySelectorAll('#layout button').forEach((b) => b.setAttribute('aria-pressed', S.all && (b.dataset.m === 'map') === S.map));
  if (ALL.group && ALL.group.visible && ALL.m !== (map ? 1 : 0)) toyRun(map ? [72, 79, 76, 84] : [84, 76, 79, 72], 0.1, 0.08);
}
function setAll() {
  buildAll(); deselect(); writeHash();
  setLayout(S.map);
  const open = () => {                                  // 全路線の紙を出し、列車を紙から起こす
    ALL.m = S.map ? 1 : 0; applyMorph();
    parkAll(); strip.visible = false; nowThread.visible = false; ALL.group.visible = true; switching = false; applyShape();
    toyRun([72, 76, 79, 84, 88], 0.07); lastToy = performance.now() + 500;
  };
  if (shown >= 0) {                                     // 1路線の画面から: 先に駅名標と列車をたたみ、たたみ終えてから開く
    const old = RT[shown]; old.boards.forEach((h, j) => H.fold(h, false, j * 0.012));
    for (const q of old.slots) if (q.trip) { q.h.onStart = null; q.h.set(0, 0); }
    const wait = old.boards.length * 0.012 + 0.8;   // 最後の札がたたみ終わるまで（実測で約0.6秒）に少し余裕をみる
    hiding.push({ at: simTime + wait, hs: old.boards }); shown = -1; switching = true; pending = { at: simTime + wait, fn: open };
  } else if (!pending && !ALL.group.visible) open();
  const all = RT.map(tripsOf).flat();
  dayStart = Math.min(...all.map((t) => t.t0)) - 600; dayEnd = Math.max(...all.map((t) => t.t1)) + 600;
  $('seek').min = dayStart; $('seek').max = dayEnd; S.t = Math.min(Math.max(S.t, dayStart), dayEnd);
  buildScale();
  document.querySelectorAll('#routes button, #shape button').forEach((b) => b.setAttribute('aria-pressed', false));
  $('days').replaceChildren(...[['wd', '平日'], ['sa', '土曜'], ['hd', '休日']].map(([d, label]) => {
    const b = document.createElement('button'); b.dataset.d = d; b.textContent = label; b.setAttribute('aria-pressed', d === S.day); return b;
  }));
}
const refresh = () => (S.all ? setAll() : setRoute());
// 選んでいる路線をURLに反映する（#all, #shinjuku など）。URLを開いたとき・書き換えたときは、その路線を表示する
const SLUGS = ['asakusa', 'mita', 'shinjuku', 'oedo', 'nippori-toneri', 'sakura-tram'];
const slugNow = () => (S.all ? (S.map ? 'map' : 'all') : SLUGS[S.route] + (S.ring ? '-ring' : ''));   // 輪は #shinjuku-ring のように（以前の -2h / -3h も輪として開く）
function readHash() {
  const h = location.hash.slice(1); if (h === slugNow()) return false;
  if (h === 'all' || h === 'map') { S.all = true; S.map = h === 'map'; return true; }
  const m = /^(.*?)(?:-(ring|[23]h))?$/.exec(h), i = SLUGS.indexOf(m[1]); if (i < 0) return false;
  S.all = false; S.route = i; S.ring = m[2] ? 120 : 0; return true;
}
function writeHash() {
  if (location.hash.slice(1) !== slugNow()) history.replaceState(null, '', '#' + slugNow());
  $('flat').href = '../' + (S.all ? '' : '#' + SLUGS[S.route]);   // 平面版へのリンクも、同じ路線で開く
}
addEventListener('hashchange', () => { if (readHash()) refresh(); });

// ---- 列車が1本も走っていない路線に立つ札: 「始発前」「本日の運行は終了」 ---------------------------------------
function rangeOf(rt) {
  const trips = tripsOf(rt); if (!trips.range) trips.range = [Math.min(...trips.map((t) => t.t0)), Math.max(...trips.map((t) => t.t1))];
  return trips.range;
}
function noticeCard(rt, kind) {
  const key = 'note_' + kind; if (rt[key]) return rt[key];
  const text = [...(kind === 'pre' ? '始発前' : '本日の運行は終了')], ch = 0.72, w = text.length * ch * 1.05 + 0.7, hh = 1.25;
  const paint = (P) => {
    P.fill('#f4eddb');
    P.layer([[-w / 2, hh - 0.16], [w / 2, hh - 0.16], [w / 2, hh], [-w / 2, hh]], rt.r.color, { depth: 0.2 });
    P.draw((g) => {
      const m = g.getTransform(); g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = 'rgba(46,34,26,0.92)'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `700 ${ch * m.a}px "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif`;
      text.forEach((c, j) => g.fillText(c, m.a * ((j - (text.length - 1) / 2) * ch * 1.05) + m.e, m.d * (hh - 0.16) / 2 + m.f));
    });
  };
  const h = H.popup([[-w / 2, 0], [w / 2, 0], [w / 2, hh], [-w / 2, hh]], paint, { x: 0, z: 0, yaw: 0, res: 2.4, effects: 1, order: 0 });
  h.group.visible = false; return (rt[key] = h);
}
const noteAt = (rt, i) => (S.all ? ALL.place(rt, i, rt.r.stops[rt.r.stops.length - 1][1] / 2) : S.ring ? { x: 0, z: RG.zc + 0.5 } : { x: 0, z: NOW_Z });
function updateNotices() {
  const count = new Map(); for (const q of running) count.set(q.rt, (count.get(q.rt) || 0) + 1);
  RT.forEach((rt, i) => {
    if (rt.noteKind && (!S.all || ALL.pts.length)) { const P = noteAt(rt, i), g = rt['note_' + rt.noteKind].group; g.position.x = P.x; g.position.z = P.z - 0.5; }
    let want = null;
    if (!switching && (S.all ? ALL.group && ALL.group.visible : i === S.route) && !count.get(rt)) {
      const [first, last] = rangeOf(rt); want = S.t < first ? 'pre' : S.t > last ? 'post' : null;
    }
    if (rt.noteKind === want) return;
    if (rt.noteKind) { const h = rt['note_' + rt.noteKind]; h.set(0, 0); hiding.push({ at: simTime + 1.2, hs: [h], note: rt, kind: rt.noteKind }); }
    rt.noteKind = want;
    if (want) {
      const h = noticeCard(rt, want), P = noteAt(rt, i);
      h.group.position.x = P.x; h.group.position.z = P.z - 0.5;
      h.group.visible = true; h.reset(0); h.set(1, 0.25);
    }
  });
}

// ---- 音 ---------------------------------------------------------------------------------------------------------
// 効果音: おもちゃをさわっているような、短くてかわいい音。動き続ける世界が鳴り続けないよう、間をあけて鳴らす
const SND = { sfx: true };
try { const v = JSON.parse(localStorage.getItem('totd-sound') || '{}'); if (typeof v.sfx === 'boolean') SND.sfx = v.sfx; } catch { /* 保存できない環境では既定のまま */ }
const saveSnd = () => { try { localStorage.setItem('totd-sound', JSON.stringify(SND)); } catch { /* 同上 */ } };
// おもちゃの音: 木琴のおもちゃを軽くたたいたような、短い正弦波の「ポン」。倍音をひとつ重ねて、すぐに消える
let toy = null, lastToy = -1e9;
function toyUnlock() {
  if (!toy) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const ctx = new AC(), out = ctx.createGain(); out.gain.value = 0.55; out.connect(ctx.destination); toy = { ctx, out }; }
  if (toy.ctx.state === 'suspended') toy.ctx.resume();
}
function toyNote(midi, { when = 0, vel = 0.16, pan = 0, dur = 0.34 } = {}) {
  if (!SND.sfx || !toy || toy.ctx.state !== 'running') return;
  const { ctx, out } = toy, t = ctx.currentTime + when + 0.01, f = 440 * 2 ** ((midi - 69) / 12);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vel, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.setValueAtTime(f * 1.04, t); o1.frequency.exponentialRampToValueAtTime(f, t + 0.035);   // わずかに下がって落ち着く
  const o2 = ctx.createOscillator(), g2 = ctx.createGain(); o2.type = 'sine'; o2.frequency.value = f * 4; g2.gain.setValueAtTime(0.22, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
  o1.connect(g); o2.connect(g2); g2.connect(g);
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.5, Math.min(0.5, pan)); g.connect(p); p.connect(out); } else g.connect(out);
  o1.start(t); o2.start(t); o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
}
const toyRun = (notes, step = 0.075, vel = 0.11) => notes.forEach((m, i) => toyNote(m, { when: i * step, vel }));   // 札や列車がまとめて立つときの、短い駆け上がり
const PENTA = [0, 2, 4, 7, 9];                           // ハ長調の五音音階（音楽と同じ調）
function trainFold(h, open, x) {                        // 列車の起き上がり・たたみ。音は間をあけて、位置に応じた高さで
  h.onStart = null; h.set(open ? 1 : 0, 0);
  const now = performance.now(), gap = S.all ? 700 : 300;
  if (now - lastToy < gap) return;
  lastToy = now;
  const k = Math.max(0, Math.min(4, Math.floor((x - X0) / SPAN * 5)));
  toyNote((open ? 84 : 72) + PENTA[k], { vel: open ? 0.16 : 0.1, dur: open ? 0.34 : 0.22, pan: (x / SPAN) * 0.8 });
}
function setSfx(on) { SND.sfx = on; $('sfx').setAttribute('aria-pressed', on); saveSnd(); }
$('sfx').onclick = () => setSfx(!SND.sfx);
$('sfx').setAttribute('aria-pressed', SND.sfx);
addEventListener('keydown', toyUnlock, { once: true });
{ // 音は最初の操作のあとでしか鳴らせない。どこを押しても、最初の操作で音の準備をする
  const first = (e) => {
    removeEventListener('pointerdown', first, true);
    toyUnlock();
  };
  addEventListener('pointerdown', first, true);
}

// 時刻のスライダーの目盛り: 両端に始まりと終わりの時刻、あいだに3時間ごとの札と1時間ごとの点（幅が狭いときは札を6時間ごとに）
function buildScale() {
  const box = $('seekscale'), span = dayEnd - dayStart, pct = (t) => ((t - dayStart) / span * 100).toFixed(3) + '%';
  const label = (t) => (t >= 86400 ? '翌' : '') + hm(t), every = box.clientWidth < 560 ? 6 : 3, minGap = span * (box.clientWidth < 560 ? 0.13 : 0.07), els = [];
  const add = (tag, t, text, cls) => { const e = document.createElement(tag); e.style.left = pct(t); if (text) e.textContent = text; if (cls) e.className = cls; els.push(e); };
  for (let t = Math.ceil(dayStart / 3600) * 3600; t < dayEnd; t += 3600) {
    const far = t - dayStart > minGap && dayEnd - t > minGap;      // 両端の札と重なる位置は空ける
    if (far && (t / 3600) % every === 0) add('b', t, label(t)); else if (t - dayStart > minGap * 0.6 && dayEnd - t > minGap * 0.6) add('i', t);
  }
  add('b', dayStart, label(dayStart), 'end'); add('b', dayEnd, label(dayEnd), 'end');
  box.replaceChildren(...els);
}
addEventListener('resize', () => buildScale());

// ---- 進行 -------------------------------------------------------------------------------------------------------
let jumpNext = true, clockText = '', countN = -1, simTime = 0, shapeWas = 0;
function setRoute() {
  writeHash();
  const rt = RT[S.route], trips = tripsNow();
  dayStart = Math.min(...trips.map((t) => t.t0)) - 600; dayEnd = Math.max(...trips.map((t) => t.t1)) + 600;
  $('seek').min = dayStart; $('seek').max = dayEnd; S.t = Math.min(Math.max(S.t, dayStart), dayEnd);
  buildScale();
  pending = null; switching = false; document.querySelectorAll('#layout button').forEach((b) => b.setAttribute('aria-pressed', false));
  if (ALL.group) ALL.group.visible = false;
  strip.visible = true; nowThread.visible = true; applyShape();
  document.querySelectorAll('#routes button').forEach((b, i) => b.setAttribute('aria-pressed', i === S.route));
  const key = dayKey();
  $('days').replaceChildren(...(rt.r.sa ? [['wd', '平日'], ['sa', '土曜'], ['hd', '休日']] : [['wd', '平日'], ['hd', '土休日']]).map(([d, label]) => {
    const b = document.createElement('button'); b.dataset.d = d; b.textContent = label; b.setAttribute('aria-pressed', d === key); return b;
  }));
  for (const t of tiles) t.key = null;        // 紙を刷り直す
  deselect(); parkAll(); jumpNext = true;
  if (shown === S.route && shapeWas !== S.ring) rt.boards.forEach((h, j) => { h.reset(0); H.fold(h, true, 0.15 + j * 0.02); });   // 帯⇄輪: 駅名標を立て直す
  shapeWas = S.ring; showRoute(S.route, simTime);
}
H.onStep((time, dt) => {
  simTime = time;
  if (S.playing) { S.t += dt * S.speed; if (S.t > dayEnd) { S.t = dayStart; jumpNext = true; } }
  if (pending && time >= pending.at) { const fn = pending.fn; pending = null; fn(); }
  updateTiles();
  if (switching) running = []; else { updateTrains(jumpNext); jumpNext = false; }
  if (S.ring && !S.all) updateLabels();
  morphStep(dt); updateNotices(); followStep(time, dt);
  for (let i = hiding.length - 1; i >= 0; i--) if (time >= hiding[i].at) { if (!(shown >= 0 && hiding[i].hs === RT[shown].boards) && !(sel && sel.signs === hiding[i].hs) && !(hiding[i].note && hiding[i].note.noteKind === hiding[i].kind)) hiding[i].hs.forEach((h) => { h.group.visible = false; }); hiding.splice(i, 1); }
  const txt = hm(S.t);
  if (txt !== clockText) { clockText = txt; $('clock').textContent = txt; }
  if (running.length !== countN) { countN = running.length; $('count').firstElementChild.textContent = countN; }
  if (!seeking) $('seek').value = S.t;   // つまみを押さえている間だけ、再生に追従させない
});

// ---- 操作 -------------------------------------------------------------------------------------------------------
const jumpTo = (t) => { S.t = Math.min(dayEnd, Math.max(dayStart, t)); jumpNext = true; };
function goNow() {   // 日本時間のいま。午前3時までは前日のダイヤの続き
  const fmt = (d, o) => new Intl.DateTimeFormat('en-CA', Object.assign({ timeZone: 'Asia/Tokyo', hour12: false }, o)).formatToParts(d);
  const v = (p, k) => p.find((x) => x.type === k).value;
  const now = new Date(), tp = fmt(now, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  let t = (+v(tp, 'hour') % 24) * 3600 + +v(tp, 'minute') * 60 + +v(tp, 'second');
  if (t < 3 * 3600) t += 86400;
  const dp = fmt(new Date(now - 3 * 3600e3), { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' });
  const wk = v(dp, 'weekday'), ymd = `${v(dp, 'year')}-${v(dp, 'month')}-${v(dp, 'day')}`;
  S.day = (wk === 'Sun' || HOLIDAYS.includes(ymd)) ? 'hd' : wk === 'Sat' ? 'sa' : 'wd';
  S.t = t; refresh();
}
DATA.forEach((r, i) => {
  const b = document.createElement('button'), dot = document.createElement('i');
  dot.style.background = r.color; b.append(dot, r.name.replace(/（.*/, ''));
  b.onclick = () => { if (S.all || S.route !== i) { S.all = false; S.route = i; setRoute(); } };
  $('routes').append(b);
});
// 「全路線」は、並べ方の2つのボタンそのものが入口。押すと全路線の画面になり、その並べ方で表示する
$('layout').onclick = (e) => { const m = e.target.dataset.m; if (!m) return; if (S.all) setLayout(m === 'map'); else { S.all = true; S.map = m === 'map'; setAll(); } };
$('shape').onclick = (e) => { const d = e.target.dataset.d; if (d == null || (!S.all && +d === S.ring)) return; S.ring = +d; S.all = false; setRoute(); };   // 紙の形: 帯／輪
$('days').onclick = (e) => { const d = e.target.dataset.d; if (d && (S.all || !(d === 'hd' && S.day === 'sa' && !RT[S.route].r.sa))) { S.day = d; refresh(); } };
$('play').onclick = () => { S.playing = !S.playing; $('play').textContent = S.playing ? '一時停止' : '再生'; };
if (!S.playing) $('play').textContent = '再生';
$('speed').onchange = (e) => { S.speed = +e.target.value; };
$('seek').oninput = (e) => jumpTo(+e.target.value);
let seeking = false;
$('seek').addEventListener('pointerdown', () => { seeking = true; });
for (const ev of ['pointerup', 'pointercancel', 'blur']) $('seek').addEventListener(ev, () => { seeking = false; });
$('now').onclick = goNow;
addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); $('play').click(); } });
const canvas = H.renderer.domElement, tip = $('tip'), _v = new THREE.Vector3();
canvas.addEventListener('wheel', (e) => { e.preventDefault(); jumpTo(S.t + e.deltaY * 2); }, { passive: false });
canvas.addEventListener('pointermove', (e) => {   // 列車に近づけると、行先と次の駅
  const r = canvas.getBoundingClientRect(); let best = null, bd = 24;
  for (const q of running) {
    q.s.h.group.getWorldPosition(_v); _v.y += 0.4; _v.project(H.camera);
    const sx = r.left + (_v.x + 1) / 2 * r.width, sy = r.top + (1 - _v.y) / 2 * r.height, d = Math.hypot(sx - e.clientX, sy - e.clientY);
    if (d < bd) { bd = d; best = { q, sx, sy }; }
  }
  if (!best) { tip.style.display = 'none'; return; }
  const { tr, stopped, next, rt } = best.q, st = rt.r.stops[tr.pos[next]][0];
  tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: (S.all ? rt.r.name.replace(/（.*/, '') + '　' : '') + tr.hs + ' 行き' + (tr.ex ? '（通過駅あり）' : '') }), document.createElement('br'),
    stopped ? `${st} に停車中・${hm(tr.dep[next])} 発` : `次は ${st}・${hm(tr.arr[next])} 着`);
  tip.style.display = 'block'; tip.style.left = best.sx + 'px'; tip.style.top = best.sy + 'px';
});
canvas.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
const trainAt = (cx, cy, reach) => {
  const r = canvas.getBoundingClientRect(); let best = null, bd = reach;
  for (const q of running) {
    q.s.h.group.getWorldPosition(_v); _v.y += 0.4; _v.project(H.camera);
    if (_v.z > 1) continue;
    const d = Math.hypot(r.left + (_v.x + 1) / 2 * r.width - cx, r.top + (1 - _v.y) / 2 * r.height - cy);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
};
let press = null;
canvas.addEventListener('pointerdown', (e) => { press = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', (e) => {            // 列車をクリックで選ぶ。何もないところをクリックで全体表示へ
  if (!press || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) { press = null; return; }
  press = null; const q = trainAt(e.clientX, e.clientY, 30);
  if (q && S.all) { S.all = false; S.route = RT.indexOf(q.rt); setRoute(); }   // 全路線の画面では、列車をクリックするとその路線の時刻表が開く
  else if (q && !S.ring) select(q); else deselect();   // 輪では、列車を選んで追いかける表示はまだ無い
});

// ---- 列車を選ぶ: その列車を中央に据えて追いかける見下ろし視点と、列車からの目線を同時に見せる -----------------
// 主画面と小窓のどちらにどちらを映すかは、小窓をタップして入れ替える
const ZOOM = 0.5, EYE_FOV = 58, RED = '#c2432c';
let sel = null, mainEye = true,   // 列車を選ぶと、まず列車からの目線を画面全体に出す（小窓が追いかける見下ろし）
     view0 = null, fov0 = FOV, near0 = 5, tz0 = 0;
const cur = { x: 0, dist: DIST };                       // 追いかける見下ろし視点の、いまの中心と距離
const insetCam = new THREE.PerspectiveCamera(EYE_FOV, 1.6, 0.2, 600), _sz = new THREE.Vector2(), _col = new THREE.Color();
const pennant = (() => {                                // 選んだ列車の上に立つ、赤い紙の目印
  const sh = new THREE.Shape(); sh.moveTo(-0.3, 0.5); sh.lineTo(0.3, 0.5); sh.lineTo(0, 0); sh.closePath();
  const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), paperMaterial({ color: RED, map: H.paper.map, side: THREE.DoubleSide }));
  m.castShadow = true; m.visible = false; H.scene.add(m); return m;
})();
// 線路ぎわの駅名標: 列車の進む向きに正面を向けた横書きの札。列車を選んだときだけ立つ
function signsFor(rt, right) {
  const key = right ? 'signsR' : 'signsL';
  if (rt[key]) return rt[key];
  const ch = 0.44, ph = 0.75, bh = ch + 0.3;
  rt[key] = rt.r.stops.map(([name], i) => {
    const n = [...name], w = n.length * ch * 1.04 + 0.34, pw = 0.07, Hh = ph + bh;
    const pts = [[-w / 2 + 0.2 - pw, 0], [-w / 2 + 0.2 + pw, 0], [-w / 2 + 0.2 + pw, ph], [w / 2 - 0.2 - pw, ph], [w / 2 - 0.2 - pw, 0], [w / 2 - 0.2 + pw, 0], [w / 2 - 0.2 + pw, ph],
      [w / 2, ph], [w / 2, Hh], [-w / 2, Hh], [-w / 2, ph], [-w / 2 + 0.2 - pw, ph]];
    const paint = (P) => {
      P.fill('#6b5a48');
      P.layer([[-w / 2, ph], [w / 2, ph], [w / 2, Hh], [-w / 2, Hh]], '#f4eddb', { depth: 0.4 });
      P.layer([[-w / 2, ph], [w / 2, ph], [w / 2, ph + 0.1], [-w / 2, ph + 0.1]], rt.r.color, { depth: 0.2 });
      P.draw((g) => {
        const m = g.getTransform(); g.setTransform(1, 0, 0, 1, 0, 0);
        g.fillStyle = 'rgba(46,34,26,0.92)'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = `700 ${ch * m.a}px "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif`;
        n.forEach((c, j) => g.fillText(c, m.a * ((j - (n.length - 1) / 2) * ch * 1.04) + m.e, m.d * (ph + 0.1 + (bh - 0.1) / 2) + m.f));
      });
    };
    // 奥の線路のさらに奥に、線路と直角に立てる（札の端が線路ぎわに来る）
    const h = H.popup(pts, paint, { x: rt.x(rt.r.stops[i][1]), z: NOW_Z - (TRACK * rt.scale + 0.55 + w / 2), yaw: right ? -Math.PI / 2 : Math.PI / 2, res: 2.4, effects: 1, order: 0 });
    h.group.visible = false; return h;
  });
  return rt[key];
}
function select(q) {
  if (sel && sel.tr === q.tr) return;
  deselect(true);
  const rt = q.rt;
  sel = { rt, slot: q.s, tr: q.tr, signs: signsFor(rt, q.tr.right) };
  const x0 = q.s.h.group.position.x;
  sel.signs.forEach((h, j) => { h.group.visible = true; h.reset(0); h.set(1, 0.15 + Math.min(1.2, Math.abs(h.group.position.x - x0) * 0.04)); });
  $('insetName').textContent = q.tr.hs + ' 行き'; $('insetLabel').textContent = mainEye ? '追いかける見下ろし' : '列車からの目線';
  $('inset').hidden = false; placeInset(); pennant.visible = true;
  if (!H.cameraController && POST) H.setCameraController(camStep);
}
function deselect(keep) {
  if (!sel) return;
  const signs = sel.signs; signs.forEach((h) => h.set(0, 0)); hiding.push({ at: simTime + 1.4, hs: signs });
  sel = null; pennant.visible = false; $('inset').hidden = true;
  if (!keep) mainEye = true;
}
const eyePose = (cam) => {                              // 先頭車の屋根の少し上から、進む向きを見る
  const g = sel.slot.h.group, s = sel.rt.scale, sg = sel.tr.right ? 1 : -1;
  cam.position.set(g.position.x + sg * (1.0 * s + 0.15), 0.66 * s + 0.5, g.position.z);
  cam.lookAt(g.position.x + sg * 16, 0.15, g.position.z * 0.3);
};
const followPose = (cam, time) => {                     // 列車を中央に据えた見下ろし。全体表示と同じ角度のまま寄る
  const p = (40 + Math.sin(time * 0.17) * 0.3) * Math.PI / 180, y = Math.sin(time * 0.21) * 0.5 * Math.PI / 180, tz = tz0 * cur.dist / DIST;
  cam.position.set(cur.x + Math.sin(y) * Math.cos(p) * cur.dist, 0.5 + Math.sin(p) * cur.dist, tz + Math.cos(y) * Math.cos(p) * cur.dist);
  cam.lookAt(cur.x, 0.5, tz);
};
function camStep(time, dt, ctx) {
  const { camera, target, view } = ctx;

  const k = 1 - Math.exp(-dt * 3.5), wx = sel ? sel.slot.h.group.position.x : 0, wd = sel ? DIST * ZOOM : DIST;
  cur.x += (wx - cur.x) * k; cur.dist += (wd - cur.dist) * k;
  const eye = sel && mainEye, fov = eye ? EYE_FOV : fov0, near = eye ? 0.2 : near0;
  if (camera.fov !== fov || camera.near !== near) { camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); }
  if (eye) { eyePose(camera); const g = sel.slot.h.group; target.set(g.position.x + (sel.tr.right ? 7 : -7), 0.4, g.position.z); }
  else { followPose(camera, time); target.set(cur.x, 0.5, tz0 * cur.dist / DIST); view.dist = cur.dist; }
  if (!sel && Math.abs(cur.x) < 0.03 && Math.abs(cur.dist - DIST) < 0.05) {   // 全体表示に戻りきったら、ハーネスのカメラに返す
    cur.x = 0; cur.dist = DIST; target.set(0, 0.5, tz0); view.dist = DIST; H.setCameraController(null);
  }
}
function followStep(time) {
  if (sel && sel.slot.trip !== sel.tr) deselect();      // 終点に着いて紙にたたまれたら、全体表示へ戻る
  const rt = RT[S.route], f = cur.dist / DIST;
  if (rt.boards && S.ring && !S.all) {                  // 輪: 紙の外周に、駅の角度の位置へ立てる
    rt.boards.forEach((h, i) => { const g = h.group, P = RG.at(rt.x(rt.r.stops[i][1]), RG.rB); g.position.x = P.x; g.position.z = P.z; g.scale.setScalar(1); });
  } else if (rt.boards) rt.boards.forEach((h, i) => { const g = h.group; g.position.x = rt.x(rt.r.stops[i][1]); g.position.z = BOARD_Z * f - rt.boardOff[i]; g.scale.setScalar(1); });   // 寄っても駅名標が画面の手前の端に来るように
  if (sel) { const g = sel.slot.h.group; pennant.position.set(g.position.x, 0.66 * sel.rt.scale + 0.3 + Math.sin(time * 2.2) * 0.04, g.position.z); }
}
function placeInset() {                                  // 小窓は、下の操作の札のすぐ上の右端
  const el = $('inset'); el.style.bottom = (innerHeight - $('bottom').getBoundingClientRect().top + 10) + 'px';
}
addEventListener('resize', placeInset);
function drawInset() {                                   // ハーネスの描画のあとに、同じキャンバスの小窓の範囲へもう一度描く（レンズ効果なし）
  if (!sel) return;
  const r = H.renderer, cr = canvas.getBoundingClientRect(), ir = $('insetView').getBoundingClientRect();
  r.getSize(_sz); const kx = _sz.x / cr.width, ky = _sz.y / cr.height;
  const x = (ir.left - cr.left) * kx, y = (cr.bottom - ir.bottom) * ky, w = ir.width * kx, h = ir.height * ky;
  insetCam.aspect = w / h;
  if (mainEye) { insetCam.fov = fov0; insetCam.near = near0; followPose(insetCam, simTime); } else { insetCam.fov = EYE_FOV; insetCam.near = 0.2; eyePose(insetCam); }
  insetCam.updateProjectionMatrix();
  const ac = r.autoClear, su = r.shadowMap.autoUpdate, a0 = r.getClearAlpha(); r.getClearColor(_col);
  r.setRenderTarget(null); r.autoClear = false; r.shadowMap.autoUpdate = false;
  r.setScissorTest(true); r.setViewport(x, y, w, h); r.setScissor(x, y, w, h);
  r.setClearColor('#e9e4d6', 1); r.clear(true, true, true);
  r.render(H.scene, insetCam);
  r.setScissorTest(false); r.setViewport(0, 0, _sz.x, _sz.y); r.setClearColor(_col, a0); r.autoClear = ac; r.shadowMap.autoUpdate = su;
}
$('inset').addEventListener('click', (e) => { if (e.target.id !== 'insetBack') { mainEye = !mainEye; $('insetLabel').textContent = mainEye ? '追いかける見下ろし' : '列車からの目線'; } });
$('insetBack').addEventListener('click', () => deselect());

H.start();
H.recordFlap = () => {};   // ハーネスの紙の音は使わない（効果音はおもちゃの音に統一）
H.setCameraController((time, dt, ctx) => {   // 最初の1コマだけ: 後処理（レンズ）への参照を受け取り、描画の直後に小窓を描くようつなぐ
  POST = ctx.post; view0 = ctx.view; fov0 = ctx.camera.fov; near0 = ctx.camera.near;
  const render = POST.render.bind(POST); POST.render = (t) => { render(t); drawInset(); };
  applyShape();
  H.setCameraController(sel ? camStep : null);
});
{ // 糸を、上下の操作の札のあいだの上から42%に置く。駅名標は下の札のすぐ上に立てる（スマホの縦長画面でも隠れない）
  const zAt = (sy) => { const h = H.groundAt(0, sy); return h == null ? null : (Array.isArray(h) ? h[1] : h.z); };
  const topB = $('top').getBoundingClientRect().bottom, botT = $('bottom').getBoundingClientRect().top, ndc = (y) => 1 - 2 * y / innerHeight;
  const zg = zAt(ndc(topB + 0.42 * (botT - topB))) ?? 0, zb = zAt(ndc(botT - 12)), zn = zAt(-1), zf = zAt(1);
  H.target.z -= zg;
  tz0 = H.target.z;
  { const far = (zAt(ndc(topB + 14)) ?? zg - 40) - zg, near = (zAt(ndc(botT - 8)) ?? zg + 20) - zg, edge = H.groundAt(1, ndc(topB + 0.42 * (botT - topB)));
    const rB = Math.min(32, (near - far - 0.8 - 6) / 2, (edge ? Math.abs(edge.x) : 40) * 0.9 - 1.2);   // 奥は駅名標の高さぶん、手前は下の札までをあける
    RG.fit(rB, near - 0.8 - rB); }
  BOARD_Z = Math.max(5, (zb ?? 18 * K) - zg); FUT_MIN = (zn ?? 30 * K) - zg + 8; PAST_MIN = Math.min(90, zf == null ? 90 : zg - zf + 8);
}
readHash();
goNow();
$('msg').remove();
// 確認用: 時刻・路線・曜日を指定して、世界を所定の状態にする
window.__diagram = { S, RT, RG, set(o) { Object.assign(S, o); refresh(); }, running: () => running.length,
  SND, pick(i) { select(running[i]); }, swap() { $('inset').click(); }, unpick() { deselect(); } };
