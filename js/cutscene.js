/* 승리 컷신(캐릭터 12명 각자 다른 연출)과 스킬 컷인.
 * 그림은 canvas에 시간 t의 함수로만 그리므로 프레임이 밀려도 어긋나지 않고, 정지 화면은 같은 함수를 한 번만 호출한다. */
var Cutscene = (function () {
  'use strict';
  var INK = '#211714', PI = Math.PI, TAU = PI * 2;

  // ---------- 수학 ----------
  function cl(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function seg(t, a, b) { return cl((t - a) / (b - a)); }
  function mix(a, b, p) { return a + (b - a) * p; }
  function out(p) { return 1 - Math.pow(1 - p, 3); }
  function inn(p) { return p * p * p; }
  function io(p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function back(p) { var q = p - 1; return 1 + 2.7 * q * q * q + 1.7 * q * q; }
  function bounce(p) {
    if (p < 0.55) return p * p / 0.3025;
    if (p < 0.82) { p -= 0.685; return 0.92 + p * p * 4.3; }
    p -= 0.91; return 0.97 + p * p * 3.7;
  }
  function rnd(i) { var x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); }

  // ---------- 그리기 도우미 ----------
  function grad(g, stops) {
    var c = g.c, r = c.createLinearGradient(0, -g.T, 0, g.B);
    stops.forEach(function (s, i) { r.addColorStop(i / (stops.length - 1), s); });
    c.fillStyle = r; c.fillRect(-g.X - 40, -g.T - 40, g.X * 2 + 80, g.T + g.B + 80);
  }
  function cover(g, color, a) {
    if (a <= 0) return;
    g.c.save(); g.c.globalAlpha = a; g.c.fillStyle = color; g.c.fillRect(-g.X - 40, -g.T - 40, g.X * 2 + 80, g.T + g.B + 80); g.c.restore();
  }
  function glow(c, x, y, r, color, a) {
    if (a <= 0 || r <= 0) return;
    var s = c.createRadialGradient(x, y, 0, x, y, r);
    s.addColorStop(0, color); s.addColorStop(1, 'rgba(0,0,0,0)');
    c.save(); c.globalAlpha *= a; c.globalCompositeOperation = 'lighter'; c.fillStyle = s; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.restore();
  }
  function shape(c, d, fill, w, stroke) {
    var p = new Path2D(d);
    if (fill) { c.fillStyle = fill; c.fill(p); }
    if (w) { c.strokeStyle = stroke || INK; c.lineWidth = w; c.stroke(p); }
  }
  function disc(c, x, y, r, fill, w, ry) {
    c.beginPath(); c.ellipse(x, y, Math.max(0, r), Math.max(0, ry == null ? r : ry), 0, 0, TAU);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (w) { c.strokeStyle = INK; c.lineWidth = w; c.stroke(); }
  }
  function line(c, pts, color, w) {
    c.beginPath(); pts.forEach(function (p, i) { if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); });
    c.strokeStyle = color; c.lineWidth = w; c.stroke();
  }
  function at(c, x, y, rot, sx, sy, fn) {
    c.save(); c.translate(x, y); if (rot) c.rotate(rot); c.scale(sx, sy == null ? sx : sy); fn(c); c.restore();
  }
  function spr(g, name, x, y, w, rot, a, sx, sy) { // 중심 기준, w = 그림 폭
    var im = g.S[name];
    if (!im || a === 0) return;
    var c = g.c, h = w * im.height / im.width;
    c.save(); if (a != null) c.globalAlpha *= a;
    c.translate(x, y); if (rot) c.rotate(rot); c.scale(sx == null ? 1 : sx, sy == null ? 1 : sy);
    c.drawImage(im, -w / 2, -h / 2, w, h); c.restore();
  }
  // 그림이 다리 없는 상반신(정사각)이면 잘린 아랫단을 가려야 한다
  function tall(g, name) { var im = g.S[name]; return !!im && im.height > im.width * 1.2; }
  function high(g, name, w) { var im = g.S[name]; return im ? w * im.height / im.width : w; }
  function bare(g, name) { var im = g.S[name]; return !!im && !im.medal && !tall(g, name); }
  // 앞쪽 땅: y 아래를 덮어 상반신이 그 뒤에 서 있게 한다
  function front(g, y, dip, color, w) { var c = g.c; c.beginPath(); c.moveTo(-g.X - 30, y + dip); c.quadraticCurveTo(0, y - dip, g.X + 30, y + dip); c.lineTo(g.X + 30, g.B + 30); c.lineTo(-g.X - 30, g.B + 30); c.closePath(); c.fillStyle = color; c.fill(); if (w) { c.strokeStyle = INK; c.lineWidth = w; c.stroke(); } }
  function flash(g, t, at0, peak, color) { // 한 번 밝아졌다가 0.6초에 걸쳐 사라짐
    if (t >= at0 && t < at0 + 0.7) cover(g, color || '#fff', peak * Math.min(1, (t - at0) / 0.08) * (1 - seg(t, at0 + 0.08, at0 + 0.7)));
  }
  function shake(g, t, at0, amp, len) {
    if (g.still || t < at0 || t > at0 + len) return;
    var k = amp * (1 - (t - at0) / len);
    g.c.translate(Math.sin(t * 71) * k, Math.cos(t * 57) * k);
  }
  function puff(c, x, y, s, a, color) {
    if (a <= 0) return;
    c.save(); c.globalAlpha *= a;
    [[-0.7, 0.2, 0.55], [0.7, 0.2, 0.55], [0, -0.35, 0.75], [-0.35, 0.45, 0.6], [0.4, 0.45, 0.6]].forEach(function (p) { disc(c, x + p[0] * s, y + p[1] * s, p[2] * s, color); });
    c.restore();
  }
  function cloud(c, x, y, s, color, ink) {
    at(c, x, y, 0, s, s, function () { shape(c, 'M-78 26 Q-104 24 -98 2 Q-92 -18 -68 -14 Q-60 -44 -28 -38 Q-8 -62 22 -44 Q50 -56 62 -24 Q96 -26 98 2 Q100 26 76 26Z', color, ink ? 4 : 0); });
  }
  var ST = ['#17161a', '#f6f1e6'];
  function omokStone(c, x, y, r, col) { disc(c, x, y, r, ST[col & 1], Math.max(1.5, r * 0.12)); disc(c, x - r * 0.3, y - r * 0.35, r * 0.2, col & 1 ? '#fff' : '#77757d'); }

  // ---------- 장면 ----------
  // g: {c, X 좌우 반폭, T 위쪽, B 아래쪽, S 그림들, k 스킨번호, col, acc, still}
  // cap: 자막 등장, peak: 정지 화면으로 쓸 시각
  var SCENES = {};

  // 피노키오: 인형극 무대, 코가 가지처럼 자라 새가 앉는다
  SCENES.pinocchio = { dur: 5.2, cap: 2.2, peak: 4.6, use: { full: { full: true, prop: false } }, draw: function (g, t) {
    var c = g.c, i;
    grad(g, ['#29406b', '#6d86a8', '#e9c58c']);
    for (i = 0; i < 9; i++) { var sx = -g.X + (i + 0.5) * g.X * 2 / 9, sy = -120 - rnd(i) * 90 + Math.sin(t * 1.3 + i) * 4; line(c, [[sx, -g.T], [sx, sy]], 'rgba(255,255,255,.3)', 1.5); at(c, sx, sy, t * 0.3 + i, 1, 1, function () { shape(c, 'M0 -13 L4 -4 L13 0 L4 4 L0 13 L-4 4 L-13 0 L-4 -4Z', '#f7e3a1', 2.5); }); }
    for (i = -4; i <= 4; i++) { // 종이 집
      var hh = 90 + rnd(i + 9) * 90, hx = i * 118;
      at(c, hx, 180, (rnd(i + 30) - 0.5) * 0.12, 1, 1, function () { shape(c, 'M-46 0 V' + -hh + ' L0 ' + (-hh - 46) + ' L46 ' + -hh + ' V0Z', ['#c98b5a', '#a9604a', '#d9a86a'][(i + 9) % 3], 4); c.fillStyle = '#ffe39a'; c.fillRect(-20, -hh + 14, 16, 22); c.fillRect(6, -hh + 14, 16, 22); });
    }
    c.fillStyle = '#8a5a34'; c.fillRect(-g.X - 20, 178, g.X * 2 + 40, g.B);
    for (i = -8; i <= 8; i++) line(c, [[i * 60, 178], [i * 120, g.B]], '#6a4226', 3);
    line(c, [[-g.X, 178], [g.X, 178]], INK, 5);
    var ph = high(g, 'full', 228), drop = seg(t, 0.5, 1.7), y = mix(-g.T - 260, 195 - ph / 2, bounce(drop)), grow = io(seg(t, 2.1, 3.9));
    var sw = Math.sin(t * 3.2) * 0.07 * (1 - seg(t, 1.6, 2.6) * 0.7) + grow * 0.05, x = -132;
    disc(c, x, 192, 80 * drop, 'rgba(0,0,0,.25)', 0, 10);
    c.save(); c.translate(x, y); c.rotate(sw);
    [[-50, 81 - ph / 2], [50, 81 - ph / 2], [0, 21 - ph / 2]].forEach(function (p) { line(c, [[p[0], p[1]], [p[0] * 1.3, -g.T - 400]], '#f3ead2', 2); });
    // 코 연장
    // 코끝 위치는 figure.anchors에서 읽고, 없으면(그림이 교체되면) 인물 뒤에서 가지가 뻗는다
    var an = window.Characters.figure && window.Characters.figure.anchors, nose = an && an.pinocchio && an.pinocchio.nose;
    if (!nose) spritesOver(); else spr(g, 'full', 0, 0, 228);
    function spritesOver() { branch(0, 0.36 * 228 - ph / 2, 345); spr(g, 'full', 0, 0, 228); if (bare(g, 'full')) { c.fillStyle = '#a9604a'; c.fillRect(-104, ph / 2 - 40, 208, 60); c.strokeStyle = INK; c.lineWidth = 4; c.strokeRect(-104, ph / 2 - 40, 208, 60); } }
    if (nose) branch((nose[0] - 0.5) * 228 - 11, nose[1] * 228 - ph / 2 + 2, 262);
    function branch(ox, oy, full) {
      if (grow <= 0) return;
      c.save(); c.translate(ox, oy); c.rotate(-0.22);
      var len = full * grow, tip = 6.5, wood = ['#e6b57a', '#d9ab78', '#dba56a'][g.k];
      c.beginPath(); c.moveTo(-14, -9); c.lineTo(len, -tip); c.quadraticCurveTo(len + 9, 0, len, tip); c.lineTo(-14, 10); c.closePath();
      c.fillStyle = wood; c.fill(); c.strokeStyle = INK; c.lineWidth = 3.6; c.stroke();
      for (i = 0; i < 9; i++) { var lx = 26 + i * 30, lp = back(seg(len, lx, lx + 40)); if (lp > 0) at(c, lx, i % 2 ? 7 : -7, (i % 2 ? 1 : -1) * 1.1 + Math.sin(t * 4 + i) * 0.08, lp, lp, function () { shape(c, 'M0 0 Q12 -16 36 0 Q12 16 0 0Z', i % 3 ? '#7fae45' : '#5d8f3a', 3); line(c, [[4, 0], [28, 0]], INK, 1.6); }); }
      var bp = out(seg(t, 3.6, 4.2)); // 새
      if (bp > 0) at(c, len - 14 + (1 - bp) * 150, -30 - (1 - bp) * 160, 0.2, 1, 1, function () { shape(c, 'M-24 4 Q-20 -22 6 -20 Q26 -18 26 2 Q20 20 0 20 Q-14 20 -44 12Z', '#e2634d', 3.5); shape(c, 'M24 -6 L40 0 L24 6Z', '#f3c14b', 3); disc(c, 13, -6, 3, INK); at(c, -4, 2, bp < 1 ? Math.sin(t * 30) * 0.7 : 0, 1, 1, function () { shape(c, 'M-10 -6 Q6 -10 10 4 Q-4 14 -22 8Z', '#a83c34', 3); }); });
      c.restore();
    }
    c.restore();
    for (i = 0; i < 9; i++) glow(c, -g.X + (i + 0.5) * g.X * 2 / 9, 230, 110, '#7a5320', 0.8); // 발치 조명
    // 막
    var op = io(seg(t, 0.1, 1)), cw = mix(g.X + 10, Math.max(22, g.X - 330), op);
    [-1, 1].forEach(function (d) { for (i = 6; i >= 0; i--) { c.beginPath(); var x1 = d * (g.X + 20), w = cw * (i + 1) / 7 + 20; c.moveTo(x1, -g.T - 20); c.lineTo(x1 - d * w, -g.T - 20); c.quadraticCurveTo(x1 - d * w * (0.8 + 0.2 * (1 - op)), 40, x1 - d * w, g.B + 20); c.lineTo(x1, g.B + 20); c.fillStyle = i % 2 ? '#8c2430' : '#a93340'; c.fill(); } });
    for (i = -7; i <= 7; i++) disc(c, i * 90, -g.T - 4, 56, i % 2 ? '#a93340' : '#8c2430', 4, 44);
  } };

  function wolfHead(c, open, fur) {
    shape(c, 'M-60 -20 L-84 -120 L-34 -76 Q0 -88 34 -76 L84 -120 L60 -20 L84 20 L56 24 L44 58 L0 96 L-44 58 L-56 24 L-84 20Z', fur, 4);
    shape(c, 'M-66 -56 L-74 -98 L-46 -72Z M66 -56 L74 -98 L46 -72Z', '#8a5560');
    shape(c, 'M-22 30 Q0 14 22 30 L14 ' + (66 + open * 20) + ' Q0 ' + (84 + open * 30) + ' -14 ' + (66 + open * 20) + 'Z', '#6d1f25', 3);
    shape(c, 'M-20 36 l6 20 l7 -20Z M20 36 l-6 20 l-7 -20Z', '#fff', 1.5); shape(c, 'M-16 14 Q0 6 16 14 L0 34Z', '#17131a', 3);
    shape(c, 'M-48 -18 L-12 0 L-38 6Z M48 -18 L12 0 L38 6Z', '#ffd84a', 3); disc(c, -31, -3, 4, INK); disc(c, 31, -3, 4, INK);
  }
  // 빨간 망토: 거대한 늑대가 등불 앞에서 강아지만 해진다
  SCENES.redhood = { dur: 5.2, cap: 2.9, peak: 4.4, use: { main: {} }, draw: function (g, t) {
    var c = g.c, i, night = 1 - seg(t, 3, 3.8);
    grad(g, g.k === 2 ? ['#36526d', '#6f96b4', '#dbe7ef'] : ['#101b2b', '#25424a', '#3f6a55']);
    disc(c, 190, -170, 58, g.k === 1 ? '#e2583e' : '#f3e6b4');
    var walk = Math.min(t, 1.6) * 90;
    [0.35, 0.65, 1].forEach(function (d, L) {
      for (i = -7; i <= 7; i++) { var x = ((i * 130 + rnd(i + L * 20) * 60 - walk * d) % 1000 + 1500) % 1000 - 500, h = 300 + rnd(i * 3 + L) * 160; x *= Math.max(1, g.X / 480);
        shape(c, 'M' + x + ' ' + (190 - h) + ' L' + (x + 60 + d * 26) + ' 200 H' + (x - 60 - d * 26) + 'Z', g.k === 2 ? ['#87a9c2', '#5f86a2', '#3f6480'][L] : ['#1f3b40', '#162d31', '#0d1f23'][L]); }
    });
    // 어둠 속 눈
    for (i = 0; i < 9; i++) { var a = seg(t, 0.7 + i * 0.1, 0.9 + i * 0.1) * night, ex = (rnd(i + 50) - 0.5) * g.X * 1.7, ey = -60 + rnd(i + 70) * 170; if (a > 0 && Math.abs(ex) > 90) { c.save(); c.globalAlpha = a; disc(c, ex - 9, ey, 6, '#ffd84a', 0, 3.5); disc(c, ex + 9, ey, 6, '#ffd84a', 0, 3.5); c.restore(); } }
    c.fillStyle = g.k === 2 ? '#eef4f8' : '#2c4a2f'; c.beginPath(); c.moveTo(-g.X - 20, 190); c.quadraticCurveTo(0, 160, g.X + 20, 190); c.lineTo(g.X + 20, g.B + 20); c.lineTo(-g.X - 20, g.B + 20); c.fill();
    var rise = out(seg(t, 1.5, 2.4)), small = io(seg(t, 3, 3.7)), s = mix(2.7, 0.62, small), fur = '#4b4e5c';
    if (rise > 0) {
      var wx = mix(0, 185, small), wy = mix(mix(420, -96, rise), 120, small);
      if (small > 0.4) { at(c, wx + 36, wy + 78, Math.sin(t * 16) * 0.4, small, small, function () { shape(c, 'M0 0 Q40 -4 46 -46 Q18 -34 -6 -12Z', fur, 4); }); shape(c, 'M' + (wx - 36) + ' ' + (wy + 96) + ' Q' + (wx - 40) + ' ' + (wy + 26) + ' ' + wx + ' ' + (wy + 24) + ' Q' + (wx + 44) + ' ' + (wy + 26) + ' ' + (wx + 40) + ' ' + (wy + 96) + 'Z', fur, 4); }
      at(c, wx, wy, small ? Math.sin(t * 5) * 0.06 * small : 0, s, s, function () { wolfHead(c, seg(t, 2.1, 2.7) * (1 - small), fur); });
    }
    var hop = Math.abs(Math.sin(Math.min(t, 1.6) * PI * 2.5)) * 12, step = back(seg(t, 2.75, 3.15));
    glow(c, -40, 40, 460 * step, '#a86a24', step * 0.8);
    spr(g, 'main', mix(0, -60, step), 78 - hop, mix(210, 270, step));
    front(g, 196, -6, g.k === 2 ? '#dbe7ef' : '#223c27');
    if (t > 3.8) for (i = 0; i < 3; i++) { var hp = ((t - 3.8) * 0.7 + i / 3) % 1; c.save(); c.globalAlpha = 1 - hp; at(c, 190 + Math.sin(hp * 6 + i) * 14, 20 - hp * 90, 0, 1.2, 1.2, function () { shape(c, 'M0 9 Q-13 0 -9 -7 Q-4 -12 0 -5 Q4 -12 9 -7 Q13 0 0 9Z', '#e2455a', 2.5); }); c.restore(); }
    if (g.k === 2) for (i = 0; i < 40; i++) disc(c, (rnd(i) - 0.5) * 2 * g.X + Math.sin(t + i) * 12, -g.T + ((rnd(i + 90) + t * 0.12) % 1) * (g.T + g.B), 2.5 + rnd(i + 5) * 3, '#fff');
    // 시작: 붉은 망토가 화면을 쓸고 지나감
    var w = seg(t, 0, 0.8); if (w < 1) { var ox = mix(-g.X * 0.2, g.X * 2.6, w * w); shape(c, 'M' + (ox - g.X * 1.4) + ' ' + (-g.T - 20) + ' Q' + (ox - g.X * 0.9) + ' 0 ' + (ox - g.X * 1.5) + ' ' + (g.B + 20) + ' H' + (g.X * 3) + ' V' + (-g.T - 20) + 'Z', ['#b3202c', '#50545f', '#dfe7ee'][g.k], 6); }
  } };

  function arrow(c, len, split) {
    line(c, [[-len, 0], [0, 0]], INK, 10); line(c, [[-len, 0], [0, 0]], '#d9b07a', 5);
    shape(c, 'M-6 -9 L26 0 L-6 9Z', '#c3ccd4', 3.5);
    if (!split) shape(c, 'M' + -len + ' 0 L' + (-len - 20) + ' -15 H' + (-len + 24) + ' L' + (-len + 38) + ' 0 L' + (-len + 24) + ' 15 H' + (-len - 20) + 'Z', '#f3efe2', 3.5);
  }
  // 로빈 후드: 화살을 따라 날다가, 두 번째 화살이 첫 화살을 쪼갠다
  SCENES.robin = { dur: 4.8, cap: 2.8, peak: 4.2, use: { main: {} }, draw: function (g, t) {
    var c = g.c, i, L, fly = seg(t, 0, 1.45), pan = out(seg(t, 1.2, 1.55)), cs = [['#dcecb4', '#8fb761', '#5d8f45', '#33602f'], ['#fbe3a4', '#e6a44a', '#b8662c', '#7a3d1c'], ['#8791ab', '#5a6685', '#3b4562', '#232b43']][g.k];
    c.save(); shake(g, t, 1.6, 9, 0.35); shake(g, t, 2.5, 12, 0.4);
    grad(g, [cs[0], cs[1]]);
    var dist = (t < 1.45 ? t : 1.45 + (1 - Math.exp(-(t - 1.45) * 6)) / 6) * 900;
    for (L = 0; L < 3; L++) for (i = 0; i < 12; i++) {
      var span = g.X * 2 + 400, x = ((i / 12 + rnd(i + L * 31) * 0.05) * span - dist * (0.3 + L * 0.45)) % span; if (x < 0) x += span; x -= g.X + 200;
      var w = 16 + L * 13; c.fillStyle = cs[L + 1]; c.fillRect(x - w / 2, -g.T - 20, w, g.T + g.B + 40); disc(c, x, -g.T + 10 - L * 14, 100 + L * 20, cs[L + 1], 0, 80);
    }
    c.fillStyle = cs[3]; c.fillRect(-g.X - 20, 215, g.X * 2 + 40, g.B);
    // 과녁
    var tx = mix(g.X + 260, 130, pan), ty = -10;
    if (pan > 0) {
      line(c, [[tx - 70, ty + 100], [tx - 110, 240]], INK, 20); line(c, [[tx - 70, ty + 100], [tx - 110, 240]], '#8a5a2c', 13); line(c, [[tx + 70, ty + 100], [tx + 110, 240]], INK, 20); line(c, [[tx + 70, ty + 100], [tx + 110, 240]], '#8a5a2c', 13);
      [[150, '#f3e4bd'], [120, '#2f2a2a'], [92, '#4f8fc0'], [62, '#d2473c'], [32, '#f3c83f']].forEach(function (r) { disc(c, tx, ty, r[0], r[1], 4); });
    }
    if (t < 1.6) {
      var wob = Math.sin(t * 34) * 0.03 * (1 - fly);
      at(c, mix(-g.X - 200, 20, out(seg(t, 0, 0.35))) + inn(seg(t, 1.35, 1.6)) * (tx - 20), -10, wob, 1.15, 1.15, function () { arrow(c, 210); });
      for (i = 0; i < 10; i++) { var ly = -180 + rnd(i) * 360, lx = g.X - ((t * 1500 + rnd(i + 8) * 1500) % (g.X * 2 + 400)); line(c, [[lx, ly], [lx + 150, ly]], 'rgba(255,255,255,.4)', 3); }
    } else {
      var hit2 = t >= 2.5, sp = out(seg(t, 2.5, 2.8));
      if (!hit2) at(c, tx, ty, Math.sin(t * 60) * 0.05 * (1 - seg(t, 1.6, 2)), 1, 1, function () { arrow(c, 170); });
      else { // 쪼개진 첫 화살
        [-1, 1].forEach(function (d) { c.save(); c.translate(tx, ty); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-90, d * 6, -170, d * 70 * sp); c.strokeStyle = INK; c.lineWidth = 9; c.stroke(); c.strokeStyle = '#b98548'; c.lineWidth = 4.5; c.stroke(); c.restore(); });
      }
      if (t > 2.32) at(c, mix(-g.X - 100, tx, seg(t, 2.32, 2.5)), ty, 0, 1, 1, function () { arrow(c, 170); });
      if (hit2) for (i = 0; i < 14; i++) { var an = rnd(i) * TAU, r = out(seg(t, 2.5, 3.2)) * (60 + rnd(i + 3) * 110); at(c, tx - 40 + Math.cos(an) * r, ty + Math.sin(an) * r + seg(t, 2.5, 3.6) * 90, an + t * 5, 1 - seg(t, 3, 3.6), 1 - seg(t, 3, 3.6), function () { shape(c, 'M-12 -3 L12 -1 L10 4 L-9 3Z', '#d9b07a', 2); }); }
    }
    var rp = back(seg(t, 2.85, 3.35)); if (t > 2.85) spr(g, 'main', mix(-g.X - 200, -150, rp), 70, 290, (1 - rp) * -0.3);
    front(g, 200, -4, ['#28502a', '#5f2e17', '#1a2136'][g.k]);
    for (i = 0; i < 22; i++) { var fp = (rnd(i) + t * (0.12 + rnd(i + 4) * 0.1)) % 1; at(c, (rnd(i + 20) - 0.5) * 2 * g.X + Math.sin(fp * 9 + i) * 30, -g.T + fp * (g.T + g.B), fp * 9 + i, 0.8, 0.8, function () { shape(c, 'M-14 0 Q0 -10 14 0 Q0 10 -14 0Z', ['#a9c95a', '#e0b13f', '#d8703a'][i % 3], 2); }); }
    c.restore();
  } };

  function card(c, red, front) { c.beginPath(); c.rect(-22, -32, 44, 64); c.fillStyle = front ? '#fffaf0' : '#b3283a'; c.fill(); c.lineWidth = 3.5; c.strokeStyle = INK; c.stroke(); if (front) shape(c, red ? 'M0 14 Q-19 0 -13 -10 Q-6 -17 0 -7 Q6 -17 13 -10 Q19 0 0 14Z' : 'M0 -16 L13 0 L0 16 L-13 0Z', red ? '#d5283a' : '#2a2850'); }
  var FALL = [
    function (c) { disc(c, 0, 0, 34, '#e9c65b', 4); disc(c, 0, 0, 25, '#fffaf0', 3); line(c, [[0, -16], [0, 0], [12, 7]], INK, 4); },
    function (c) { card(c, true, true); }, function (c) { card(c, false, true); }, function (c) { card(c, true, false); },
    function (c) { shape(c, 'M22 -10 Q46 -12 40 8 Q34 20 16 14', null, 6); shape(c, 'M-30 -20 H28 Q28 22 0 24 Q-28 22 -30 -20Z', '#f7efe0', 4); shape(c, 'M-24 -6 Q0 4 24 -6', null, 4, '#3fa39a'); },
    function (c) { shape(c, 'M-26 -34 H22 Q28 -34 28 -28 V34 H-26Z', '#6f63b8', 4); shape(c, 'M-26 26 H28', null, 4); shape(c, 'M-12 -18 H14', null, 4, '#f3c83f'); },
    function (c) { disc(c, -22, 0, 15, '#e9c65b', 4); disc(c, -22, 0, 6, '#23211f'); line(c, [[-6, 0], [34, 0]], INK, 9); line(c, [[-6, 0], [34, 0]], '#e9c65b', 4); line(c, [[24, 0], [24, 13], [33, 13], [33, 0]], '#e9c65b', 4); }
  ];
  // 앨리스: 소용돌이치는 토끼굴 낙하, 몸이 작아졌다 커진다
  SCENES.alice = { dur: 5.6, cap: 3.3, peak: 4.9, use: { full: { full: true, prop: false } }, draw: function (g, t) {
    var c = g.c, i, R = Math.sqrt(g.X * g.X + Math.max(g.T, g.B) * Math.max(g.T, g.B)) * 1.15, spd = mix(0.42, 0.12, seg(t, 3, 4.4)), z0 = t < 3 ? t * 0.42 : 1.26 + (t - 3) * (0.42 + spd) / 2;
    var pal = [['#3f8f86', '#2f6b68', '#c98f3c', '#1f504e'], ['#a5283a', '#1f1a22', '#f3e4e0', '#6d1524'], ['#6f63b8', '#d8d3ec', '#38366a', '#9a92d2']][g.k];
    cover(g, '#0b1a1c', 1);
    function dim(h, a) { var n = parseInt(h.slice(1), 16); return 'rgb(' + Math.round(mix(n >> 16, 7, a)) + ',' + Math.round(mix(n >> 8 & 255, 18, a)) + ',' + Math.round(mix(n & 255, 20, a)) + ')'; } // 깊을수록 어둡게
    var rings = []; for (i = 0; i < 14; i++) { var n = Math.floor(z0 * 1 + i / 14), z = (z0 + i / 14) - n; rings.push([z, i]); }
    rings.sort(function (a, b) { return b[0] - a[0]; });
    rings.forEach(function (r) {
      var rr = Math.pow(r[0], 2.1) * R + 8, cx = Math.sin(r[0] * 4 + t * 0.7) * 34 * (1 - r[0]), cy = -20 + Math.cos(r[0] * 3 + t * 0.5) * 26 * (1 - r[0]);
      disc(c, cx, cy, rr, dim(pal[r[1] % 4], 0.75 * (1 - r[0])), 0);
      if (r[0] > 0.12) { c.save(); c.translate(cx, cy); c.rotate(r[1] * 0.45 + t * 0.12); c.strokeStyle = 'rgba(20,10,8,.55)'; c.lineWidth = 2 + r[0] * 6; c.setLineDash([rr * 0.22, rr * 0.08]); c.beginPath(); c.arc(0, 0, rr * 0.96, 0, TAU); c.stroke(); c.restore(); }
    });
    for (i = 0; i < 18; i++) {
      var zz = (z0 * 0.8 + rnd(i)) % 1, an = i * 2.4 + t * 0.35, q = Math.pow(zz, 1.8), rd = 60 + q * R * 0.95;
      c.save(); c.globalAlpha = Math.min(1, zz * 4) * (1 - seg(zz, 0.9, 1)); at(c, Math.cos(an) * rd, -20 + Math.sin(an) * rd * 0.85, t * (rnd(i + 3) - 0.5) * 4 + i, 0.25 + q * 1.8, null, function () { FALL[i % 7](c); }); c.restore();
    }
    // 흰 토끼가 먼저 지나감
    var rb = seg(t, 0.5, 2.1); if (rb > 0 && rb < 1) at(c, mix(-g.X - 60, g.X + 90, rb), -120 + Math.sin(rb * PI) * -60, rb * 2.4 - 0.8, 0.9, null, function () { shape(c, 'M-14 -34 Q-38 -96 -20 -100 Q-4 -96 -2 -40 Q8 -98 24 -94 Q34 -84 14 -34 Q34 -14 22 6 Q42 40 24 62 H-30 Q-44 34 -20 8 Q-32 -16 -14 -34Z', '#fbf8f2', 4); shape(c, 'M-26 18 H28 L24 48 H-28Z', '#b3283a', 3.5); disc(c, 8, -14, 4, '#b3283a'); at(c, 44, 24, 0, 0.6, null, FALL[0]); });
    var p1 = io(seg(t, 1.4, 2)), p2 = back(seg(t, 2.9, 3.6)), s = 170 * mix(1, 0.42, p1) * mix(1, 3.25, p2);
    spr(g, 'full', Math.sin(t * 1.4) * 60 * (1 - p2), mix(-10, 6, p2) + Math.sin(t * 2.4) * 10, Math.max(20, s), (t < 2.9 ? Math.sin(t * 1.7) * 0.9 : mix(Math.sin(2.9 * 1.7) * 0.9, 0, p2)) + Math.sin(t * 2) * 0.05);
    if (bare(g, 'full')) at(c, Math.sin(t * 1.4) * 60 * (1 - p2), mix(-10, 6, p2) + Math.sin(t * 2.4) * 10 + s * 0.42, 0, s / 95, null, FALL[4]); // 상반신 그림이면 찻잔에 태운다
    if (t > 3) for (i = 0; i < 9; i++) { var cp = out(seg(t, 3 + i * 0.05, 3.8 + i * 0.05)), ca = i / 9 * TAU + t * 0.25; at(c, Math.cos(ca) * 250 * cp, -20 + Math.sin(ca) * 200 * cp, ca + PI / 2, cp, cp * (0.25 + 0.75 * Math.abs(Math.cos(t * 1.6 + i))), function () { card(c, i % 2, true); }); }
  } };

  function doll(c) { shape(c, 'M-5 -30 H5 L4 -8 L26 -14 L26 -6 L5 2 L16 34 H4 L0 12 L-4 34 H-16 L-5 2 L-26 -6 L-26 -14 L-4 -8Z', '#d9b45a', 3); disc(c, 0, -30, 9, '#e6c878', 3); line(c, [[-6, -4], [6, 0]], '#a5402f', 3); }
  // 홍길동: 보름달 기와지붕 위 여덟 명의 분신, 가짜는 짚인형으로
  SCENES.hong = { dur: 5.4, cap: 3.5, peak: 4.8, use: { full: { full: true, prop: false }, main: {} }, draw: function (g, t) {
    var c = g.c, i, sky = [['#22314e', '#5d7391', '#d9c9a4'], ['#3b1a2a', '#8f3d33', '#e6a860'], ['#0f2f33', '#2f7a6d', '#e3d9a8']][g.k];
    grad(g, sky); disc(c, 0, -90, 175, '#f7ecc8'); glow(c, 0, -90, 330, '#6b5a34', 0.7);
    for (i = 0; i < 3; i++) { c.save(); c.globalAlpha = 0.35 + i * 0.2; c.beginPath(); c.moveTo(-g.X - 20, 220); for (var x = -g.X - 20; x <= g.X + 20; x += 30) c.lineTo(x, 60 + i * 45 - Math.abs(Math.sin(x * 0.007 + i * 1.7)) * 110 - Math.sin(x * 0.03 + i) * 10); c.lineTo(g.X + 20, 260); c.fillStyle = '#26363a'; c.fill(); c.restore(); }
    for (i = 0; i < 4; i++) { c.save(); c.globalAlpha = 0.5; cloud(c, ((i * 330 + t * 16) % (g.X * 2 + 300)) - g.X - 150, -190 + i * 52, 0.7, '#f4e6c4'); c.restore(); }
    function roofY(x) { return 150 - Math.pow(Math.abs(x) / 300, 2) * 26; }
    // 지붕
    c.beginPath(); c.moveTo(-g.X - 20, g.B + 20); for (x = -g.X - 20; x <= g.X + 20; x += 20) c.lineTo(x, roofY(x)); c.lineTo(g.X + 20, g.B + 20); c.fillStyle = '#2b333d'; c.fill();
    for (x = -Math.ceil(g.X / 34) * 34; x <= g.X; x += 34) { line(c, [[x, roofY(x) + 16], [x * 1.25, g.B + 10]], '#1a2027', 9); line(c, [[x - 3, roofY(x) + 16], [x * 1.25 - 3, g.B + 10]], '#46525f', 3); }
    c.beginPath(); for (x = -g.X - 20; x <= g.X + 20; x += 20) c.lineTo(x, roofY(x)); c.strokeStyle = INK; c.lineWidth = 24; c.stroke(); c.strokeStyle = '#56636f'; c.lineWidth = 15; c.stroke();
    var hh = high(g, 'full', 112), foot = bare(g, 'full') ? -8 : 6;
    var ks = [-255, -182, -109, -36, 36, 109, 182, 255], real = 2, land = seg(t, 0.2, 0.75), fin = io(seg(t, 3.35, 3.85));
    ks.forEach(function (kx, j) {
      var born = 1.25 + Math.abs(j - 3.5) * 0.12, gone = 2.9 + ((j * 5) % 8) * 0.05, on = t > born;
      if (j === real || !on) return;
      var hop = Math.abs(Math.sin((t - born) * 5 + j)) * 26 * (1 - seg(t, 2.7, 2.9));
      if (t < gone) spr(g, 'full', kx, roofY(kx) + foot - hh / 2 - hop, 112, Math.sin(t * 5 + j) * 0.05, 1, j % 2 ? -1 : 1);
      else { var f = seg(t, gone, gone + 0.7); if (f < 1) at(c, kx, roofY(kx) - 90 + f * f * 70, f * 2, 1.1, null, doll); else at(c, kx, roofY(kx) - 20, 1.4 + j, 1.1, null, doll); }
      puff(c, kx, roofY(kx) - 80, 46 + seg(t, born, born + 0.5) * 30, 1 - seg(t, born, born + 0.5), '#f4eee0');
      if (t > gone) puff(c, kx, roofY(kx) - 80, 46 + seg(t, gone, gone + 0.5) * 30, 1 - seg(t, gone, gone + 0.5), '#f4eee0');
    });
    var spread = back(seg(t, 1.2, 1.6)), rx = mix(0, ks[real], spread);
    if (t < 3.4) { var ry = roofY(rx) + foot - hh / 2 - (1 - land) * (1 - land) * 420 - Math.sin(land * PI) * 30 * (land < 1 ? 1 : 0) - (t > 1.6 && t < 2.8 ? Math.abs(Math.sin((t - 1.6) * 5)) * 26 : 0); spr(g, 'full', rx, ry, 112); }
    else { spr(g, 'main', mix(rx, 0, fin), mix(60, 44, fin) - Math.sin(fin * PI) * 90, mix(120, 330, fin), (1 - fin) * 0.4); }
    var nr = 196 + (1 - fin) * 60; front(g, nr, -10, '#1d242c', 5); for (x = -Math.ceil(g.X / 62) * 62; x <= g.X; x += 62) disc(c, x, nr - Math.pow(x / g.X, 2) * 10 + 12, 19, '#3a4550', 4);
    if (t > 1.2 && t < 1.8) puff(c, 0, 60, 90 + seg(t, 1.2, 1.8) * 60, 1 - seg(t, 1.2, 1.8), '#f4eee0');
  } };

  var NOTES = [[-205, -170, -0.08], [10, -190, 0.05], [205, -150, 0.09], [-215, 20, 0.06], [-20, -20, -0.04], [200, 40, -0.07]];
  function note(c, i, t) {
    c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(-62, -50, 134, 112); c.fillStyle = ['#f4e8c8', '#fbf6e8', '#e9dcc0'][i % 3]; c.fillRect(-67, -56, 134, 112); c.lineWidth = 3; c.strokeStyle = INK; c.strokeRect(-67, -56, 134, 112);
    var j;
    if (i === 0) for (j = 0; j < 4; j++) at(c, -40 + j * 27, j % 2 ? 16 : -14, 1.4, 1, null, function () { disc(c, 0, -8, 8, '#5d4632', 0, 12); disc(c, 0, 12, 6, '#5d4632', 0, 6); });
    if (i === 1) { shape(c, 'M-50 40 L-20 -30 L10 20 L30 -36 L52 40', null, 3, '#6b86a0'); shape(c, 'M-52 0 Q0 20 52 -10', null, 4, '#a5402f'); disc(c, 30, -8, 6, '#c9302f'); }
    if (i === 2) { disc(c, 0, 0, 38, '#fff', 4); line(c, [[0, -24], [0, 0], [18, 12]], INK, 5); }
    if (i === 3) { line(c, [[-50, -30], [50, -30]], '#8a7a62', 3); for (j = 0; j < 4; j++) line(c, [[-50, -10 + j * 15], [30 + rnd(j) * 20, -10 + j * 15]], '#8a7a62', 3); }
    if (i === 4) { c.fillStyle = '#d9a75a'; c.fillRect(-54, -44, 108, 88); for (j = -2; j <= 2; j++) { line(c, [[j * 20, -42], [j * 20, 42]], '#5a3c14', 1.5); line(c, [[-52, j * 18], [52, j * 18]], '#5a3c14', 1.5); } for (j = -2; j <= 2; j++) omokStone(c, j * 20, j * 18, 9, 0); omokStone(c, 20, -18, 9, 1); omokStone(c, -20, 0, 9, 1); omokStone(c, 0, 18, 9, 1); }
    if (i === 5) { disc(c, 0, -10, 20, '#8a7a62'); shape(c, 'M-34 44 Q-30 10 0 10 Q30 10 34 44Z', '#8a7a62'); at(c, 0, 0, -0.3, 1, null, function () { shape(c, 'M-8 -30 Q8 -40 10 -24 Q8 -14 0 -8 V0', null, 6, '#c9302f'); disc(c, 0, 12, 4, '#c9302f'); }); }
    disc(c, 0, -52, 6, '#c9302f', 2);
  }
  // 셜록: 돋보기 불빛이 단서를 훑고, 붉은 실이 결론을 잇는다
  SCENES.sherlock = { dur: 5.6, cap: 3.5, peak: 5, use: { main: {} }, draw: function (g, t) {
    var c = g.c, i;
    grad(g, ['#7a5a3a', '#8f6b44', '#6b4d30']);
    for (i = 0; i < 260; i++) { c.fillStyle = i % 2 ? 'rgba(50,30,14,.35)' : 'rgba(230,190,130,.22)'; c.fillRect((rnd(i) - 0.5) * 2 * g.X, -g.T + rnd(i + 300) * (g.T + g.B), 3 + rnd(i + 7) * 5, 3); }
    NOTES.forEach(function (n, j) { at(c, n[0], n[1], n[2], 1, null, function () { note(c, j, t); }); });
    // 결론으로 이어지는 실
    [0, 1, 2, 5, 3].forEach(function (j, o) { var p = io(seg(t, 2.7 + o * 0.14, 3.0 + o * 0.14)), a = NOTES[j], b = NOTES[4]; if (p > 0) line(c, [[a[0], a[1] - 52], [mix(a[0], b[0], p), mix(a[1] - 52, b[1] - 52, p)]], '#d2302c', 4); });
    var ring = back(seg(t, 3.4, 3.7)); if (ring > 0) { c.save(); c.strokeStyle = '#d2302c'; c.lineWidth = 7; c.beginPath(); c.ellipse(-20, -20, 88 * ring, 72 * ring, -0.1, 0.2, 0.2 + TAU * ring * 0.98); c.stroke(); c.restore(); }
    // 어둠과 렌즈
    var path = [[-205, -170], [10, -190], [205, -150], [200, 40], [-215, 20], [-20, -20]], u = cl((t - 0.25) / 2.45) * 5, a = Math.min(4, Math.floor(u)), f = io(u - a), lx = mix(path[a][0], path[a + 1][0], f), ly = mix(path[a][1], path[a + 1][1], f), open = inn(seg(t, 3.1, 3.7)), rad = 84 + open * (g.X + g.B) * 1.6;
    c.save(); c.beginPath(); c.rect(-g.X - 40, -g.T - 40, g.X * 2 + 80, g.T + g.B + 80); c.arc(lx, ly, rad, 0, TAU, true); c.fillStyle = 'rgba(12,9,14,.93)'; c.fill('evenodd'); c.restore();
    if (open < 1) { c.save(); c.globalAlpha = 1 - open; c.beginPath(); c.arc(lx, ly, rad + 5, 0, TAU); c.strokeStyle = INK; c.lineWidth = 19; c.stroke(); c.strokeStyle = '#e8c27a'; c.lineWidth = 11; c.stroke(); at(c, lx, ly, 0.75, 1, null, function () { c.fillStyle = INK; c.fillRect(rad + 10, -13, 120, 26); c.fillStyle = '#5a3520'; c.fillRect(rad + 14, -8, 112, 16); }); c.beginPath(); c.arc(lx, ly, rad - 14, 3.5, 4.4); c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 6; c.stroke(); c.restore(); }
    var s = back(seg(t, 3.5, 4)); if (t > 3.5) { c.save(); var sh = c.createLinearGradient(0, -40, 0, 240); sh.addColorStop(0, 'rgba(20,12,8,0)'); sh.addColorStop(1, 'rgba(20,12,8,.75)'); c.fillStyle = sh; c.fillRect(-g.X - 20, -40, g.X * 2 + 40, g.B + 60); c.restore(); spr(g, 'main', mix(g.X + 200, 120, s), 62, 320); front(g, mix(g.B + 20, 206, out(seg(t, 3.4, 3.8))), 0, '#3b2416', 5); }
    if (t > 3.9) for (i = 0; i < 4; i++) { var q = ((t - 3.9) * 0.35 + i / 4) % 1; c.save(); c.globalAlpha = (1 - q) * 0.7; c.strokeStyle = '#eef0ee'; c.lineWidth = 7 * (1 - q) + 2; c.beginPath(); c.ellipse(206 + q * 30, -10 - q * 190, 12 + q * 34, 6 + q * 14, 0, 0, TAU); c.stroke(); c.restore(); }
  } };

  function bat(c, flap, col) { c.fillStyle = col; var y = -14 * flap; c.fill(new Path2D('M0 -4 L4 -10 L6 -3 Q18 ' + (y - 4) + ' 34 ' + y + ' Q25 ' + (y + 6) + ' 22 ' + (y * 0.4 + 8) + ' Q14 2 10 7 Q4 5 0 13 Q-4 5 -10 7 Q-14 2 -22 ' + (y * 0.4 + 8) + ' Q-25 ' + (y + 6) + ' -34 ' + y + ' Q-18 ' + (y - 4) + ' -6 -3 L-4 -10Z')); }
  // 드라큘라: 박쥐 떼가 소용돌이로 모여 망토가 되고, 망토가 열린다
  SCENES.dracula = { dur: 5.4, cap: 3, peak: 4.6, use: { main: {} }, draw: function (g, t) {
    var c = g.c, i, m = out(seg(t, 0, 1.6)), moon = ['#c22f38', '#cfd3ea', '#e0913c'][g.k], cape = ['#17121b', '#241b40', '#2c1512'][g.k], lin = ['#8f1229', '#5b2f86', '#9a6a28'][g.k];
    grad(g, [['#12091d', '#3a1238', '#7a1f33'], ['#070a20', '#1c2150', '#59609a'], ['#210a0c', '#5b1d1d', '#a5522a']][g.k]);
    disc(c, 0, mix(160, -70, m), 215, moon); glow(c, 0, mix(160, -70, m), 420, moon, 0.35);
    [[-70, -130, 40], [60, -30, 26], [-20, 40, 34], [110, -140, 18]].forEach(function (p) { c.save(); c.globalAlpha = 0.14; disc(c, p[0], mix(230, 0, m) + p[1], p[2], '#000'); c.restore(); });
    // 성
    c.fillStyle = '#0d0713'; [-1, 1].forEach(function (d) { for (i = 0; i < 6; i++) { var x = d * (190 + i * 74), h = 130 + rnd(i + (d > 0 ? 8 : 0)) * 170; c.fillRect(x - 24, 220 - h, 48, h + g.B); c.beginPath(); c.moveTo(x - 32, 220 - h); c.lineTo(x, 130 - h); c.lineTo(x + 32, 220 - h); c.fill(); c.fillStyle = '#f0b440'; c.fillRect(x - 5, 250 - h, 10, 18); c.fillStyle = '#0d0713'; } });
    c.fillRect(-g.X - 20, 205, g.X * 2 + 40, g.B);
    // 박쥐
    for (i = 0; i < 54; i++) {
      var st = rnd(i) * 0.8, p = seg(t, 0.3 + st, 1.9 + st * 0.7), ang = i * 2.4 + p * 5, r = mix(g.X + 250, 26 + rnd(i + 9) * 80, io(p)), y = 30 + Math.sin(ang) * r * 0.7;
      if (p <= 0 || p >= 1) continue;
      at(c, Math.cos(ang) * r, y, Math.sin(ang) * 0.3, 0.7 + rnd(i + 2) * 0.9, null, function () { bat(c, Math.sin(t * 20 + i * 2), '#0c0711'); });
    }
    var body = out(seg(t, 1.6, 2.5)), op = back(seg(t, 2.75, 3.3)), w = 330;
    if (op > 0) spr(g, 'main', 0, 50, w, 0, Math.min(1, op * 3));
    if (body > 0) { // 닫힌 망토가 양옆으로 열림
      [-1, 1].forEach(function (d) { c.save(); c.globalAlpha = Math.min(1, body * 1.4); c.translate(d * op * 128, 0); c.scale(d * mix(body, 0.72, cl(op)), mix(0.5, 1, body)); shape(c, 'M-6 -150 Q60 -120 104 -166 Q112 -40 176 230 L120 214 L84 240 L44 214 L-6 240Z', cape, 5); if (op > 0.05) shape(c, 'M-6 -146 Q26 -20 10 236 L-6 240Z', lin, 4); c.restore(); });
      var ga = seg(t, 2.1, 2.4) * (1 - seg(t, 2.75, 2.95)); if (ga > 0) { c.save(); c.globalAlpha = ga; shape(c, 'M-52 -34 Q-28 -40 -14 -18 Q-36 -14 -52 -34Z M52 -34 Q28 -40 14 -18 Q36 -14 52 -34Z', '#ff3a3a'); c.restore(); glow(c, -32, -26, 60, '#a01020', ga); glow(c, 32, -26, 60, '#a01020', ga); }
    }
    front(g, 206, 0, '#0d0713');
    for (i = 0; i < 9; i++) { c.save(); c.globalAlpha = 0.16; disc(c, ((i * 170 + t * 26) % (g.X * 2 + 300)) - g.X - 150, 225 + rnd(i) * 30, 150, '#e9d3dc', 0, 34); c.restore(); }
    if (t > 3.2) for (i = 0; i < 7; i++) at(c, Math.sin(t * 0.8 + i * 1.7) * (200 + i * 22), -170 + Math.cos(t * 1.1 + i * 2) * 70, 0, 0.8, null, function () { bat(c, Math.sin(t * 14 + i), '#0c0711'); });
  } };

  // 메두사: 눈을 뜨는 순간 화면 전체가 돌로 굳는다
  SCENES.medusa = { dur: 5.8, cap: 3.4, peak: 4.4, use: { shut: { closed: true }, main: {} }, draw: function (g, t) {
    var c = g.c, i, wave = io(seg(t, 2.1, 3.2)) * (g.X + g.T + g.B), oy = 0;
    function tm(x, y) { return wave > Math.sqrt(x * x + (y - oy) * (y - oy)) ? Math.min(t, 2.6) : Math.min(t, 3.2); } // 굳은 것은 멈춤
    c.save(); shake(g, t, 3.35, 7, 0.4);
    grad(g, g.k === 1 ? ['#1f8fae', '#5cc3c9', '#f3dfa4'] : ['#4fa3d6', '#a9dbe8', '#f7e5b0']);
    disc(c, g.X * 0.6, -190, 46, '#fff2ae');
    cloud(c, -200 + tm(-200, -190) * 14, -190, 0.8, '#fff'); cloud(c, 140 + tm(140, -120) * 10, -110, 0.6, '#fff');
    shape(c, 'M' + (-g.X - 20) + ' 120 Q-200 30 -40 110 Q140 10 ' + (g.X + 20) + ' 100 V' + (g.B + 20) + ' H' + (-g.X - 20) + 'Z', '#5fa05a', 4);
    [-250, 250, -420, 420, -590, 590].forEach(function (x) { if (Math.abs(x) > g.X + 60) return; shape(c, 'M' + (x - 34) + ' -150 h68 v16 h-10 V170 h12 v18 h-72 v-18 h12 V-134 h-10Z', '#f3ead2', 4); [-12, 0, 12].forEach(function (d) { line(c, [[x + d, -128], [x + d, 166]], '#c9b88e', 4); }); });
    for (i = 0; i < 16; i++) { var fx = (i / 15 - 0.5) * 2 * g.X, fy = 190 + rnd(i) * 40, sw = Math.sin(tm(fx, fy) * 3 + i) * 5; line(c, [[fx, fy + 40], [fx + sw, fy]], '#3c7a3f', 5); for (var j = 0; j < 5; j++) disc(c, fx + sw + Math.cos(j * 1.257) * 9, fy + Math.sin(j * 1.257) * 9, 7, ['#e2556a', '#f3c14b', '#fff'][i % 3], 2); }
    var birds = []; for (i = 0; i < 7; i++) { var bt = tm((i - 3) * 95, -140), bx = (i - 3) * 95 + Math.sin(bt * 0.8 + i) * 40, by = -150 + (i % 3) * 38 + Math.sin(bt * 2 + i) * 12, fall = inn(seg(t, 3.7 + i * 0.09, 4.5 + i * 0.09)); birds.push([bx, by + fall * 420, fall]); at(c, bx, by + fall * 420, fall * 1.4, 1, null, function () { var f = Math.sin(bt * 14 + i) * 18; shape(c, 'M-26 ' + (-f) + ' Q-12 -8 0 0 Q12 -8 26 ' + (-f) + ' Q12 4 4 8 L14 6 L0 14 L-8 7 Q-14 4 -26 ' + (-f) + 'Z', '#fbf8f2', 3); }); }
    c.restore();
    // 돌로 덮기: 색을 빼고 석재 질감과 금을 얹는다
    if (wave > 0) {
      c.save(); c.beginPath(); c.arc(0, oy, wave, 0, TAU); c.clip();
      c.globalCompositeOperation = 'saturation'; c.fillStyle = '#808080'; c.fillRect(-g.X - 40, -g.T - 40, g.X * 2 + 80, g.T + g.B + 80);
      c.globalCompositeOperation = 'multiply'; c.fillStyle = '#b4b0a8'; c.fillRect(-g.X - 40, -g.T - 40, g.X * 2 + 80, g.T + g.B + 80); c.globalCompositeOperation = 'source-over';
      for (i = 0; i < 240; i++) { c.fillStyle = i % 2 ? 'rgba(30,28,26,.28)' : 'rgba(255,255,255,.22)'; c.fillRect((rnd(i) - 0.5) * 2 * g.X, -g.T + rnd(i + 500) * (g.T + g.B), 2 + rnd(i + 3) * 7, 2 + rnd(i + 5) * 3); }
      var cr = out(seg(t, 3.35, 3.9));
      if (cr > 0) for (i = 0; i < 11; i++) { var a = i / 11 * TAU + rnd(i) * 0.4, pts = [], r = 110; for (var q = 0; q < 9; q++) { pts.push([Math.cos(a) * r * cr, oy + Math.sin(a) * r * cr]); r += 34 + rnd(i * 9 + q) * 40; a += (rnd(i * 7 + q + 40) - 0.5) * 0.34; } line(c, pts, 'rgba(255,255,255,.35)', 7); line(c, pts, '#3a3632', 4); }
      c.restore();
      if (wave < g.X + g.T + g.B) { c.save(); c.strokeStyle = 'rgba(255,240,150,.8)'; c.lineWidth = 12; c.beginPath(); c.arc(0, oy, wave, 0, TAU); c.stroke(); c.restore(); }
    }
    var up = out(seg(t, 0.3, 1.2)), open = t > 1.9, y = mix(g.B + 260, 40, up);
    if (open) glow(c, 0, 20, 260, '#8a7a20', 0.8 * (1 - seg(t, 2, 4)) + 0.2);
    spr(g, open ? 'main' : 'shut', 0, y + Math.sin(t * 2) * 3, 350);
    front(g, 202, 0, wave > 260 ? '#6f6c66' : '#d8c79c', 5); line(c, [[-g.X - 20, 222], [g.X + 20, 222]], wave > 260 ? '#4a4843' : '#a8925f', 4);
    if (t > 3.6) for (i = 0; i < 16; i++) { var dp = seg(t, 3.6 + rnd(i) * 0.8, 4.7 + rnd(i) * 0.8); if (dp > 0 && dp < 1) at(c, (rnd(i + 11) - 0.5) * 2 * g.X, -g.T + inn(dp) * (g.T + g.B), dp * 5 + i, 1, null, function () { shape(c, 'M-10 -6 L4 -11 L12 2 L2 11 L-11 6Z', '#a9a59b', 2.5); }); }
  } };

  // 괴물: 찢어진 네 조각의 초상화를 바늘이 꿰매고, 심장이 뛰고, 꽃이 핀다
  SCENES.franken = { dur: 5.6, cap: 3.3, peak: 5, use: { port: { portrait: true } }, draw: function (g, t) {
    var c = g.c, i, S = 380, cy = -30, sx = S * 0.24, sy = S * 0.27;
    grad(g, [['#1d2030', '#3a3a4a', '#59503f'], ['#26404f', '#5b8494', '#b9d3da'], ['#6a5a35', '#b3955a', '#8fa060']][g.k]);
    // 천 작업대: 바둑판무늬 누빔
    c.save(); c.globalAlpha = 0.16; c.setLineDash([16, 12]); for (i = -9; i <= 9; i++) { line(c, [[i * 110 - 300, -g.T - 20], [i * 110 + 300, g.B + 20]], '#fff', 3); line(c, [[i * 110 + 300, -g.T - 20], [i * 110 - 300, g.B + 20]], '#fff', 3); } c.restore();
    var beat = 0; [3.15, 3.75, 4.35].forEach(function (b) { beat += Math.sin(seg(t, b, b + 0.32) * PI) * 0.035; });
    c.save(); c.translate(0, cy); c.scale(1 + beat, 1 + beat);
    glow(c, 0, 0, 420, g.k === 1 ? '#3f6f80' : '#6b6a2a', seg(t, 3.1, 3.5) * 0.9);
    var im = g.S.port, from = [[-1, -0.6, -0.5], [1, -0.8, 0.6], [-1, 0.9, 0.45], [1, 0.7, -0.55]], pull = io(seg(t, 1.5, 2.9));
    for (i = 0; i < 4; i++) {
      var dx = i % 2 ? 1 : -1, dy = i > 1 ? 1 : -1, p = out(seg(t, 0.15 + i * 0.22, 0.95 + i * 0.22)), gap = mix(15, 0, pull);
      c.save(); c.translate(from[i][0] * (g.X + 300) * (1 - p) + dx * gap, from[i][1] * 500 * (1 - p) + dy * gap); c.rotate(from[i][2] * (1 - p) * 3 + from[i][2] * 0.09 * (1 - pull));
      c.beginPath(); // 찢긴 가장자리
      var e = S / 2, ex = dx * e - sx, ey = dy * e - sy, zz = [[0, 0]], j; // (sx, sy)에서 만나는 네 조각
      c.translate(sx, sy);
      for (j = 1; j < 9; j++) zz.push([ex * j / 9, dy * (j % 2 ? 5 : 0)]);
      zz.push([ex, 0], [ex, ey], [0, ey]);
      for (j = 8; j > 0; j--) zz.push([dx * (j % 2 ? 5 : 0), ey * j / 9]);
      zz.forEach(function (q, n) { if (n) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.closePath();
      c.save(); c.clip(); c.fillStyle = '#555'; c.fillRect(-e - sx, -e - sy, S, S); if (im) c.drawImage(im, -e - sx, -e - sy, S, S); c.restore(); c.strokeStyle = INK; c.lineWidth = 6; c.stroke(); c.restore();
    }
    // 바늘땀: 세로 다음 가로
    var tot = 30, done = seg(t, 1.5, 3.05) * tot;
    function pos(n) { return n < 15 ? [sx, -S / 2 + 12 + n * (S - 24) / 14, 1] : [-S / 2 + 12 + (n - 15) * (S - 24) / 14, sy, 0]; }
    for (i = 0; i < tot && i < done; i++) { var q = pos(i), v = q[2]; line(c, v ? [[sx - 15, q[1] - 5], [sx + 15, q[1] + 5]] : [[q[0] - 5, sy - 15], [q[0] + 5, sy + 15]], INK, 9); line(c, v ? [[sx - 14, q[1] - 5], [sx + 14, q[1] + 5]] : [[q[0] - 5, sy - 14], [q[0] + 5, sy + 14]], '#e6cf74', 4.5); }
    if (done > 0 && done < tot) { var n = pos(Math.min(tot - 1, Math.floor(done))), sw = Math.sin(done * PI) * 24; at(c, n[0] + (n[2] ? sw : 0), n[1] + (n[2] ? 0 : sw), 0.7, 1, null, function () { c.beginPath(); c.moveTo(0, -84); c.bezierCurveTo(60, -140, 90, -60, 170, -190); c.strokeStyle = '#e6cf74'; c.lineWidth = 4; c.stroke(); shape(c, 'M0 8 L-7 -72 Q0 -94 7 -72Z', '#dfe6ec', 4); }); }
    // 꿰맨 자리에서 들꽃
    for (i = 0; i < 12; i++) { var fp = back(seg(t, 3.6 + i * 0.08, 4 + i * 0.08)); if (fp <= 0) continue; var a = i / 12 * TAU, fx = Math.cos(a) * (S / 2 + 6), fy = Math.sin(a) * (S / 2 + 6); fx = Math.max(-S / 2, Math.min(S / 2, fx * 1.35)); fy = Math.max(-S / 2, Math.min(S / 2, fy * 1.35)); at(c, fx, fy, t * 0.2 + i, Math.max(0.01, fp), null, function () { for (var k = 0; k < 5; k++) disc(c, Math.cos(k * 1.257) * 15, Math.sin(k * 1.257) * 15, 12, ['#fff', '#d9576a', '#7d9fd8', '#f3b63f'][i % 4], 3); disc(c, 0, 0, 8, '#f6d467', 2.5); }); }
    c.restore();
  } };

  // 손오공: 근두운이 하늘을 휘돌고, 여의봉이 하늘 끝까지 늘어난다
  SCENES.wukong = { dur: 5.8, cap: 3.5, peak: 5, use: { bare: { prop: false } }, draw: function (g, t) {
    var c = g.c, i, up = io(seg(t, 2.6, 3.4)), gold = ['#fff4d6', '#ffe2a0', '#e6efe6'][g.k];
    c.save(); shake(g, t, 2.7, 6, 0.8);
    grad(g, [['#2f86ad', '#7cc4cf', '#ffe3a1'], ['#7a1d2a', '#d8643a', '#ffd98a'], ['#1f4f4a', '#5b9a86', '#d9e6b8']][g.k]);
    // 멀리 화과산
    [-320, -120, 160, 380].forEach(function (x, j) { shape(c, 'M' + (x - 110) + ' ' + (g.B + 20) + ' Q' + (x - 60) + ' ' + (60 - j * 8) + ' ' + x + ' ' + (10 + (j % 2) * 40) + ' Q' + (x + 50) + ' 70 ' + (x + 110) + ' ' + (g.B + 20) + 'Z', ['rgba(40,90,90,.55)', 'rgba(110,30,40,.45)', 'rgba(20,60,50,.55)'][g.k]); });
    for (i = 0; i < 8; i++) { var x = ((rnd(i) * 1400 - t * (30 + i * 12)) % 1400 + 1400) % 1400 - 700, push = up * 120 * (x > 150 ? 1 : -1); cloud(c, x + (Math.abs(x - 150) < 200 ? push : 0), -210 + i * 62, 0.45 + rnd(i + 4) * 0.5, gold); }
    // 여의봉
    var sp = seg(t, 2.1, 2.35); if (sp > 0) {
      var len = mix(50 * sp, 1500, up), w = mix(10, 62, up), sx = 160; c.save(); c.translate(sx, 30);
      c.fillStyle = ['#b3202c', '#8d1626', '#7a5a34'][g.k]; c.strokeStyle = INK; c.lineWidth = 5; c.beginPath(); c.rect(-w / 2, -len / 2, w, len); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(-w * 0.32, -len / 2, w * 0.16, len);
      var gl = Math.min(70, len * 0.2), top = up < 0.55 ? len / 2 : 0; if (top) [-1, 1].forEach(function (d) { c.beginPath(); c.rect(-w / 2 - 3, d > 0 ? top - gl : -top, w + 6, gl); c.fillStyle = '#f3c83f'; c.fill(); c.stroke(); });
      if (up > 0.5) for (i = -5; i <= 5; i++) { var by = i * 150 + ((t * 40) % 150); c.beginPath(); c.rect(-w / 2 - 4, by - 9, w + 8, 18); c.fillStyle = '#f3c83f'; c.fill(); c.stroke(); }
      c.restore();
      for (i = 0; i < 3; i++) { var rp = seg(t, 2.7 + i * 0.22, 3.6 + i * 0.22); if (rp > 0 && rp < 1) { c.save(); c.globalAlpha = 1 - rp; c.strokeStyle = '#fff'; c.lineWidth = 12 * (1 - rp) + 2; c.beginPath(); c.ellipse(sx, -140, 50 + rp * 330, 14 + rp * 90, 0, 0, TAU); c.stroke(); c.restore(); } }
    }
    // 근두운 궤적: 멀리서 크게 한 바퀴
    function path(u) { var a = -2.4 + u * 7.2, r = mix(330, 40, u); return [Math.cos(a) * r - 70 * u, -60 + Math.sin(a) * r * 0.55 + 70 * u, mix(0.16, 1, u * u)]; }
    var u = out(seg(t, 0, 2.1) * 0.55 + seg(t, 0, 2.1) * seg(t, 0, 2.1) * 0.45);
    if (t < 2.7) for (i = 14; i > 0; i--) { var pu = u - i * 0.022; if (pu > 0) { var q = path(pu); puff(c, q[0], q[1] + 40 * q[2], 40 * q[2] + 6, 0.55 * (1 - i / 15) * (1 - seg(t, 2.1, 2.7)), '#fff'); } }
    var p = path(u), bob = Math.sin(t * 3) * 7;
    at(c, p[0], p[1] + bob, u < 1 ? Math.sin(u * 14) * 0.18 : 0, p[2], null, function () {
      cloud(c, 0, 146, 1.75, '#ffe7ae', true); spr(g, 'bare', 0, 20, 270); cloud(c, -46, 168, 1.05, gold, true); cloud(c, 78, 172, 0.95, gold, true);
      shape(c, 'M-70 176 q-4 -22 18 -20 q16 6 4 16 M58 180 q-2 -20 18 -18 q14 6 4 14', null, 4);
    });
    c.restore();
  } };

  // 아서왕: 바위에서 검을 뽑아 들면 원탁의 방패 열둘이 선다
  SCENES.arthur = { dur: 5.8, cap: 3.6, peak: 5.1, use: { bare: { prop: false }, sword: { prop: 'sword' } }, draw: function (g, t) {
    var c = g.c, i, pull = io(seg(t, 1.1, 2.4)), lift = io(seg(t, 2.5, 3.2)), day = seg(t, 1, 3.2);
    grad(g, [['#16233f', '#3b5b86', '#8fa6b8'], ['#24504f', '#7fb8a6', '#e3efd8'], ['#1d1420', '#5b2430', '#b8603a']][g.k]);
    c.save(); c.globalAlpha = day; grad(g, [['#3f7fb8', '#a9cfe0', '#ffe6a4'], ['#7fc4ae', '#d6efdd', '#fff6dc'], ['#7a2430', '#e0813c', '#ffe09a']][g.k]); c.restore();
    // 천천히 도는 빛살
    var ray = seg(t, 2.6, 3.4); if (ray > 0) { c.save(); c.translate(0, -30); c.rotate(t * 0.12); c.globalAlpha = ray * 0.4; c.fillStyle = '#fff3c0'; for (i = 0; i < 14; i++) { c.rotate(TAU / 14); c.beginPath(); c.moveTo(0, 0); c.lineTo(-70, -1100); c.lineTo(70, -1100); c.fill(); } c.restore(); }
    // 호수와 성
    shape(c, 'M' + (-g.X - 20) + ' 130 L-420 20 L-300 90 L-190 -10 L-60 110 L90 30 L210 100 L330 0 L470 90 L' + (g.X + 20) + ' 40 V150 H' + (-g.X - 20) + 'Z', ['#5d7898', '#6fa595', '#5b2a3a'][g.k]);
    shape(c, 'M-262 118 V40 h14 v-12 h10 v12 h12 v-60 l18 -34 l18 34 v60 h14 v-14 h10 v14 h14 V118Z', ['#3f5676', '#4d8576', '#3b1826'][g.k]);
    c.fillStyle = ['#7fa6c0', '#a9d6c6', '#9a4a3a'][g.k]; c.fillRect(-g.X - 20, 118, g.X * 2 + 40, g.B);
    for (i = 0; i < 24; i++) line(c, [[(rnd(i) - 0.5) * 2 * g.X + Math.sin(t + i) * 10, 126 + rnd(i + 40) * 90], [(rnd(i) - 0.5) * 2 * g.X + 40 + Math.sin(t + i) * 10, 126 + rnd(i + 40) * 90]], 'rgba(255,255,255,.45)', 3);
    // 방패 열둘
    for (i = 0; i < 12; i++) { var sp = back(seg(t, 3.3 + i * 0.07, 3.6 + i * 0.07)); if (sp <= 0) continue; var a = PI + (i + 0.5) / 12 * PI; at(c, Math.cos(a) * 262, 40 + Math.sin(a) * 250, 0, Math.max(0.01, sp) * 0.95, null, function () { shape(c, 'M-22 -26 H22 V0 Q20 22 0 32 Q-20 22 -22 0Z', ['#c23a32', '#2d57a6', '#3f8f6d', '#8a4fa0'][i % 4], 4); if (i % 3 === 0) shape(c, 'M-22 -10 H22 M0 -26 V30', null, 6, '#f3e6bd'); else if (i % 3 === 1) shape(c, 'M-18 -22 L16 14', null, 8, '#f3cf62'); else disc(c, 0, -2, 9, '#f3e6bd', 0); }); }
    // 왕
    var kp = back(seg(t, 2.35, 3)) * (t > 2.35 ? 1 : 0); if (t > 2.35) spr(g, 'bare', 0, mix(330, 66, kp), 300);
    front(g, 204, 0, ['#6b93b0', '#94c6b4', '#84402f'][g.k]); if (kp > 0) { c.save(); c.globalAlpha = 0.6; c.strokeStyle = '#fff'; c.lineWidth = 3; [0, 1].forEach(function (q) { c.beginPath(); c.ellipse(0, 206, 150 + q * 40 + Math.sin(t * 2 + q) * 8, 8 + q * 5, 0, 0, PI); c.stroke(); }); c.restore(); }
    // 바위와 검
    var ry = 150 + lift * 170, jig = t > 0.7 && t < 1.2 ? Math.sin(t * 50) * 3 : 0;
    glow(c, 0, ry - 30, 90 + pull * 260, '#c9a83c', pull * (1 - lift) * 0.9);
    var W = 300, gx = mix(jig, 138, lift), gy = mix(mix(-6, -170, pull), 96, lift), rot = PI - lift * (PI - 0.07); // 가드 위치
    function drawSword() { c.save(); c.translate(gx, gy); c.rotate(rot); spr(g, 'sword', 0, -75, W); c.restore(); }
    if (lift === 0) drawSword();
    shape(c, 'M-150 ' + (ry + 120) + ' Q-150 ' + (ry + 20) + ' -96 ' + (ry - 4) + ' L-40 ' + (ry - 34) + ' L34 ' + (ry - 38) + ' L104 ' + (ry - 2) + ' Q150 ' + (ry + 30) + ' 150 ' + (ry + 120) + 'Z', '#77808a', 5);
    shape(c, 'M-40 ' + (ry - 34) + ' L-20 ' + (ry + 6) + ' L34 ' + (ry - 38) + ' M-20 ' + (ry + 6) + ' L-40 ' + (ry + 80) + ' M104 ' + (ry - 2) + ' L60 ' + (ry + 40), null, 4, '#4f5862');
    shape(c, 'M-96 ' + (ry - 4) + ' Q-60 ' + (ry + 14) + ' -40 ' + (ry - 34) + 'Z', '#7fa05a', 3);
    if (lift === 0) { c.save(); c.globalAlpha = 0.8; disc(c, 0, ry - 34, 18, '#2a2e34', 0, 6); c.restore(); }
    front(g, ry + 64, 0, ['#6b93b0', '#94c6b4', '#84402f'][g.k]);
    if (lift > 0) drawSword();
    // 칼날을 타고 오르는 한 줄기 빛
    var gl = seg(t, 3.3, 3.9); if (gl > 0 && gl < 1) { glow(c, gx + 6, mix(gy, gy - 200, gl), 80, '#fff2b0', Math.sin(gl * PI)); }
    for (i = 0; i < 22; i++) { var mp = (rnd(i) + t * 0.16) % 1; c.save(); c.globalAlpha = Math.sin(mp * PI) * day; if (g.k === 1) at(c, (rnd(i + 5) - 0.5) * 2 * g.X, g.B - mp * (g.B + g.T), mp * 8, 1, null, function () { disc(c, 0, 0, 8, '#fbd0da', 0, 5); }); else disc(c, (rnd(i + 5) - 0.5) * 2 * g.X, g.B - mp * (g.B + g.T), 3.4, '#ffe9a0'); c.restore(); }
  } };

  function bolt(c, x1, y1, x2, y2, seed, w, color) {
    var pts = [[x1, y1]], n = 9; for (var i = 1; i < n; i++) pts.push([mix(x1, x2, i / n) + (rnd(seed + i) - 0.5) * 84, mix(y1, y2, i / n) + (rnd(seed + i + 40) - 0.5) * 16]); pts.push([x2, y2]);
    line(c, pts, color, w * 3); line(c, pts, '#fff', w);
    line(c, [pts[4], [pts[4][0] + 56, pts[4][1] + 30], [pts[4][0] + 44, pts[4][1] + 74], [pts[4][0] + 104, pts[4][1] + 116]], '#dff3ff', w * 0.7);
  }
  // 토르: 돌아온 망치를 받아 번개를 모으고 땅을 내려친다
  SCENES.thor = { dur: 5.6, cap: 3.5, peak: 4.9, use: { bare: { prop: false }, hammer: { prop: 'hammer' } }, draw: function (g, t) {
    var c = g.c, i, HIT = 3.1;
    c.save(); shake(g, t, HIT, 20, 0.6);
    grad(g, [['#0f1a2e', '#2f4a6b', '#7f8fa0'], ['#3a1a3a', '#8a4a6a', '#e3a9a4'], ['#1a0a10', '#5b1f1c', '#c9602f']][g.k]);
    for (i = 0; i < 9; i++) cloud(c, ((i * 230 + t * 34) % (g.X * 2 + 460)) - g.X - 230, -g.T + 24 + (i % 3) * 38, 1.5, ['#1c2a42', '#54304f', '#2b1318'][g.k]);
    shape(c, 'M' + (-g.X - 20) + ' 150 L-360 70 L-240 140 L-120 90 L20 150 L160 80 L300 146 L' + (g.X + 20) + ' 90 V' + (g.B + 20) + ' H' + (-g.X - 20) + 'Z', ['#22344b', '#6d3a55', '#3a1518'][g.k]);
    var up = back(seg(t, 0.9, 1.5)), slam = inn(seg(t, HIT - 0.22, HIT)), charge = seg(t, 2, 2.4) * (1 - seg(t, HIT, HIT + 1.2));
    var fly = seg(t, 0.1, 1.55), hx, hy, hw, hr;
    if (fly < 1) { var e = io(fly); hx = mix(-g.X * 0.7, 120, e) + Math.sin(fly * PI) * -60; hy = mix(-120, -128, e) - Math.sin(fly * PI) * 70; hw = mix(24, 210, e * e); hr = (1 - fly) * -22; }
    else { hx = mix(120, 130, slam); hy = mix(-128 - seg(t, 2.6, 2.85) * 26, 130, slam); hw = 210; hr = mix(-0.25 - seg(t, 2.6, 2.85) * 0.3, PI, slam); }
    if (t > 0.9) { var sq = 1 - Math.sin(seg(t, HIT - 0.1, HIT + 0.3) * PI) * 0.09; spr(g, 'bare', -36, mix(420, 58, up) + (1 - sq) * 120, 320, slam * 0.06, 1, 1, sq); }
    c.fillStyle = ['#3d4753', '#7a4a5a', '#4a2a24'][g.k]; c.fillRect(-g.X - 20, 196, g.X * 2 + 40, g.B); line(c, [[-g.X - 20, 196], [g.X + 20, 196]], INK, 5);
    for (i = 0; i < 40; i++) { var rx = (rnd(i) - 0.5) * 2.3 * g.X, rp = (rnd(i + 60) + t * 1.4) % 1; line(c, [[rx - rp * 40, -g.T + rp * (g.T + g.B)], [rx - rp * 40 - 5, -g.T + rp * (g.T + g.B) + 26]], 'rgba(200,225,245,.35)', 2.5); }
    // 금
    var ck = out(seg(t, HIT, HIT + 0.5)); if (ck > 0) for (i = 0; i < 9; i++) { var a = -0.15 + i / 8 * (PI + 0.3), pts = [[130, 206]], r = 0; for (var q = 0; q < 6; q++) { r += 42 + rnd(i * 5 + q) * 40; pts.push([130 + Math.cos(a) * r * ck, 206 + Math.sin(a) * r * 0.42 * ck + (rnd(i + q * 3) - 0.5) * 12]); } line(c, pts, INK, 9); line(c, pts, '#9fd8ff', 3.5); }
    if (charge > 0) glow(c, hx, hy, 170, '#4f9fe0', charge);
    if (t > 2 && t < 2.55) { c.save(); c.globalAlpha = 1 - seg(t, 2.25, 2.55); bolt(c, hx - 40, -g.T - 20, hx, hy - 20, 3, 7, 'rgba(130,200,255,.55)'); c.restore(); }
    spr(g, 'hammer', hx, hy, hw, hr);
    if (charge > 0) for (i = 0; i < 4; i++) { var sa = i * 1.7 + Math.floor(t * 9), sr = hw * 0.36; line(c, [[hx + Math.cos(sa) * sr, hy + Math.sin(sa) * sr], [hx + Math.cos(sa + 0.2) * sr * 1.3, hy + Math.sin(sa + 0.2) * sr * 1.3], [hx + Math.cos(sa) * sr * 1.6, hy + Math.sin(sa) * sr * 1.6]], 'rgba(190,230,255,' + charge + ')', 4); }
    // 충격파와 튀어 오르는 오목알
    for (i = 0; i < 2; i++) { var rg = seg(t, HIT + i * 0.18, HIT + 0.9 + i * 0.18); if (rg > 0 && rg < 1) { c.save(); c.globalAlpha = 1 - rg; c.strokeStyle = '#dff3ff'; c.lineWidth = 16 * (1 - rg) + 2; c.beginPath(); c.ellipse(130, 206, rg * 620, rg * 170, 0, 0, TAU); c.stroke(); c.restore(); } }
    if (t > HIT) for (i = 0; i < 18; i++) { var tt = (t - HIT) * (0.8 + rnd(i) * 0.4), vx = (rnd(i + 5) - 0.5) * 700, vy = -520 - rnd(i + 9) * 420, y = 200 + vy * tt + 620 * tt * tt; if (y < g.B + 40) omokStone(c, 130 + vx * tt, y, 13 + rnd(i + 2) * 9, i); }
    c.restore();
    flash(g, t, 2.05, 0.32, '#cfe8ff'); flash(g, t, HIT, 0.4, '#e8f5ff'); // 1초 이상 간격, 두 번뿐
  } };

  // ---------- 그림 불러오기 ----------
  function loadSprites(id, skin, use, done) {
    var S = {}, names = Object.keys(use), left = names.length, fin = false;
    function finish() { if (!fin) { fin = true; clearTimeout(tm); done(S); } }
    var tm = setTimeout(finish, 1500);
    if (!left) return finish();
    names.forEach(function (n) {
      var o = use[n], C = window.Characters, im = new Image(); // 그림 함수는 반드시 재생 시점에 부른다 (art.js가 덮어쓸 수 있음)
      function miss() { if (!--left) finish(); }
      im.onload = function () { // 매 프레임 다시 디코딩하지 않도록 비트맵으로 굳힘
        if (fin) return;
        try { S[n] = bake(im, o); } catch (e) { if (window.console) console.error(e); }
        if (!--left) finish();
      };
      im.onerror = miss;
      try {
        var src = o.prop && typeof o.prop === 'string' ? C.prop(o.prop) : o.portrait || !C.figure ? C.portrait(id, skin, { embed: true }) : C.figure(id, skin, o);
        im.src = toUrl(src);
      } catch (e) { if (window.console) console.error(e); miss(); }
    });
    function toUrl(src) {
      src = String(src).trim();
      if (src.charAt(0) !== '<') return src; // 이미 이미지 주소
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src.replace(/^<svg\b[^>]*>/, function (tag) { // 크기와 이름공간을 확실히
        var vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(tag), h = vb ? Math.round(800 * vb[2] / vb[1]) : 800;
        tag = tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/g, '');
        return '<svg' + (/\sxmlns\s*=/.test(tag) ? '' : ' xmlns="http://www.w3.org/2000/svg"') + ' width="800" height="' + h + '"' + tag.slice(4);
      }));
    }
    function bake(im, o) {
      var w = im.naturalWidth || 800, h = im.naturalHeight || 800, k = Math.min(1, 1200 / Math.max(w, h)), b = document.createElement('canvas');
      b.width = Math.round(w * k); b.height = Math.round(h * k);
      var c = b.getContext('2d'); c.drawImage(im, 0, 0, b.width, b.height);
      if (o.portrait || typeof o.prop === 'string') return b;
      var solid = false;
      try { solid = c.getImageData(2, 2, 1, 1).data[3] > 200 && c.getImageData(b.width - 3, 2, 1, 1).data[3] > 200; } catch (e) { /* 읽을 수 없으면 투명으로 간주 */ }
      if (solid) { // 배경이 있는 통그림이면 둥근 메달로 오려서 쓴다
        var q = Math.min(b.width, b.height), m = document.createElement('canvas'); m.width = m.height = q;
        var d = m.getContext('2d'); d.beginPath(); d.arc(q / 2, q / 2, q * 0.48, 0, TAU); d.save(); d.clip(); d.drawImage(b, (q - b.width) / 2, 0); d.restore();
        d.lineWidth = q * 0.035; d.strokeStyle = INK; d.stroke(); d.lineWidth = q * 0.018; d.strokeStyle = '#e9c65b'; d.stroke(); b = m; b.medal = true;
      }
      if (!solid && !o.full) { // 상반신 그림이 화면 가장자리에서 칼로 자른 듯 끊기지 않게
        c = b.getContext('2d'); c.globalCompositeOperation = 'destination-out';
        [[0, 0, b.width * 0.09, 0], [b.width, 0, b.width * 0.91, 0], [0, b.height, 0, b.height * 0.93]].forEach(function (e) {
          var gr = c.createLinearGradient(e[0], e[1], e[2], e[3]); gr.addColorStop(0, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, b.width, b.height);
        });
        c.globalCompositeOperation = 'source-over';
      }
      if (o.closed) { c = b.getContext('2d'); c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(14,10,24,.55)'; c.fillRect(0, 0, b.width, b.height); } // 눈뜨기 전은 전체를 어둡게
      return b;
    }
  }

  function skinNo(s) { return s === 'skin1' ? 1 : s === 'skin2' ? 2 : 0; }
  function renderFrame(cv, W, H, dpr, id, skin, S, t, still) {
    var c = cv.getContext('2d'), s = Math.min(W / 600, H / 640), oy = H * 0.43;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    c.setTransform(dpr * s, 0, 0, dpr * s, W / 2 * dpr, oy * dpr);
    c.lineJoin = c.lineCap = 'round'; c.globalAlpha = 1;
    c.save();
    SCENES[id].draw({ c: c, X: W / 2 / s, T: oy / s, B: (H - oy) / s, S: S, k: skinNo(skin), still: still }, t);
    c.restore();
  }

  // ---------- 재생 관리: 한 번에 하나만 ----------
  var cur = null;
  function end(job) {
    if (!job || job.dead) return;
    job.dead = true;
    if (cur === job) cur = null;
    job.timers.forEach(clearTimeout);
    cancelAnimationFrame(job.raf);
    document.removeEventListener('keydown', job.onKey, true);
    if (job.onSize) window.removeEventListener('resize', job.onSize);
    if (job.root.parentNode) job.root.parentNode.removeChild(job.root);
    if (job.cv) job.cv.width = job.cv.height = 0;
    var f = job.focus;
    if (f && f.focus && document.contains(f)) { try { f.focus({ preventScroll: true }); } catch (e) { /* 포커스 복구 실패는 무시 */ } }
    job.resolve();
  }
  function begin(cls, label, build) {
    end(cur);
    return new Promise(function (resolve) {
      var root = document.createElement('div');
      root.className = cls; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', label); root.tabIndex = -1;
      var job = { root: root, timers: [], raf: 0, resolve: resolve, dead: false, focus: document.activeElement };
      job.onKey = function (e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); end(job); }
        else if (e.key === 'Tab') { e.preventDefault(); (root.querySelector('button') || root).focus(); } // 뒤쪽 화면으로 나가지 않게
      };
      cur = job;
      document.addEventListener('keydown', job.onKey, true);
      root.addEventListener('click', function (e) { e.stopPropagation(); end(job); });
      try { build(job, root); document.body.appendChild(root); (root.querySelector('button') || root).focus({ preventScroll: true }); if (job.start) job.start(); }
      catch (e) { if (window.console) console.error(e); end(job); }
    });
  }
  function el(tag, cls, text) { var e = document.createElement(tag); e.className = cls; if (text != null) e.textContent = text; return e; }
  function reduced() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function charOf(o) { return o && window.Characters ? window.Characters.get(o.id) : null; }

  function play(o) {
    var ch = charOf(o);
    if (!ch) { end(cur); return Promise.resolve(); } // 캐릭터가 없으면 컷신도 없음
    var sc = SCENES[ch.id], still = reduced(), who = String(o.winnerName == null ? '' : o.winnerName) || (o.color === 2 ? '백' : '흑');
    return begin('omok-cs' + (still ? ' is-still' : ''), who + ' 승리', function (job, root) {
      root.style.setProperty('--cs-color', ch.color); root.style.setProperty('--cs-accent', ch.accent);
      var cv = job.cv = el('canvas', 'omok-cs-canvas'); cv.setAttribute('aria-hidden', 'true');
      var cap = el('div', 'omok-cs-cap'), win = el('p', 'omok-cs-win');
      win.appendChild(el('span', 'omok-cs-dot ' + (o.color === 2 ? 'w' : 'b')));
      win.appendChild(el('span', 'omok-cs-who', who)); win.appendChild(el('span', 'omok-cs-v', '승리'));
      cap.appendChild(win); cap.appendChild(el('p', 'omok-cs-quote', '“' + ch.quote.win + '”'));
      var nm = el('p', 'omok-cs-name', ch.name); nm.appendChild(el('span', 'omok-cs-title', ch.title)); cap.appendChild(nm);
      var skip = el('button', 'omok-cs-skip', '건너뛰기'); skip.type = 'button';
      root.appendChild(cv); root.appendChild(cap); root.appendChild(skip);
      var S = null, t0 = 0, W = 0, H = 0, dpr = 1;
      function size() { W = root.clientWidth || window.innerWidth; H = root.clientHeight || window.innerHeight; dpr = Math.min(window.devicePixelRatio || 1, 2, 2560 / Math.max(W, H)); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      function frame() {
        if (job.dead || !S) return;
        var t = still ? sc.peak : Math.min(sc.dur, (performance.now() - t0) / 1000);
        try { renderFrame(cv, W, H, dpr, ch.id, o.skin, S, t, still); } catch (e) { if (window.console) console.error(e); end(job); return; }
        if (!still) { if (t >= sc.cap) cap.classList.add('on'); if (t < sc.dur) job.raf = requestAnimationFrame(frame); }
      }
      job.onSize = function () { size(); if (still) frame(); };
      window.addEventListener('resize', job.onSize);
      job.start = function () {
        size();
        loadSprites(ch.id, o.skin, sc.use, function (r) {
          if (job.dead) return;
          S = r; t0 = performance.now();
          if (still) cap.classList.add('on');
          job.timers.push(setTimeout(function () { end(job); }, still ? 2200 : sc.dur * 1000)); // 숨은 탭에서도 반드시 끝남
          if (!still) job.timers.push(setTimeout(function () { root.classList.add('is-out'); }, sc.dur * 1000 - 250));
          frame();
        });
      };
    });
  }

  function playSkill(o) {
    var ch = charOf(o);
    if (!ch) { end(cur); return Promise.resolve(); }
    var name = String(o.skillName == null ? '' : o.skillName), still = reduced();
    return begin('omok-sk' + (still ? ' is-still' : ''), ch.name + ' ' + name, function (job, root) {
      root.style.setProperty('--cs-color', ch.color); root.style.setProperty('--cs-accent', ch.accent);
      var band = el('div', 'omok-sk-band'), pic = el('div', 'omok-sk-pic'), tx = el('div', 'omok-sk-text');
      pic.innerHTML = window.Characters.portrait(ch.id, o.skin); pic.setAttribute('aria-hidden', 'true');
      tx.appendChild(el('p', 'omok-sk-name', name)); tx.appendChild(el('p', 'omok-sk-quote', ch.quote.skill));
      band.appendChild(pic); band.appendChild(tx); root.appendChild(band);
      job.timers.push(setTimeout(function () { end(job); }, still ? 900 : 1150));
    });
  }
  function stop() { end(cur); }

  return { play: play, playSkill: playSkill, stop: stop };
})();
if (typeof window !== 'undefined') window.Cutscene = Cutscene;
if (typeof module !== 'undefined') module.exports = Cutscene;
