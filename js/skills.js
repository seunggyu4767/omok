/* 오목 스킬 규칙과 대국 상태. DOM/난수/시간을 쓰지 않는 순수 함수만 있다.
 * 새 스킬 = SKILLS 항목 하나(cands: 다음 단계 후보 칸, fx: 판 변화) + CHARS의 트리 노드.
 * 5목 금지, 봉인 칸 채우기 금지, 막다른 선택 제거는 judge/feasible이 모든 스킬에 똑같이 적용한다. */
(function (root) {
  'use strict';
  var N = 15, SZ = 225, NEUTRAL = 3;
  var D4 = [[1, 0], [0, 1], [1, 1], [1, -1]];
  var D8 = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]]; // 시계 방향
  var CROSS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  var KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  var CAMEL = [[1, 3], [3, 1], [3, -1], [1, -3], [-1, -3], [-3, -1], [-3, 1], [-1, 3]];

  // ---------- 판 도우미 ----------
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isCell(p) { return typeof p === 'number' && p >= 0 && p < SZ && Math.floor(p) === p; }
  function at(p, dx, dy) { // p에서 (dx,dy) 떨어진 칸, 판 밖이면 -1
    var x = p % N + dx, y = ((p / N) | 0) + dy;
    return x >= 0 && x < N && y >= 0 && y < N ? y * N + x : -1;
  }
  function dist(a, b) {
    return Math.max(Math.abs(a % N - b % N), Math.abs(((a / N) | 0) - ((b / N) | 0)));
  }
  function cellsOf(b, v) {
    var r = [];
    for (var p = 0; p < SZ; p++) if (b[p] === v) r.push(p);
    return r;
  }
  function within(b, p, r, v) { // p에서 r칸 이내이며 값이 v인 칸 (p 제외)
    var out = [];
    for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
      var q = dx || dy ? at(p, dx, dy) : -1;
      if (q >= 0 && b[q] === v) out.push(q);
    }
    return out;
  }
  function offsets(b, p, list, v) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var q = at(p, list[i][0], list[i][1]);
      if (q >= 0 && b[q] === v) out.push(q);
    }
    return out;
  }
  function line5(b, p) { // p를 지나는 5개 이상 연속 줄 (한쪽 끝에서 다른 끝 순서) 또는 null
    var c = b[p];
    if (c !== 1 && c !== 2) return null;
    for (var d = 0; d < 4; d++) {
      var dx = D4[d][0], dy = D4[d][1], cells = [p], q;
      for (q = at(p, -dx, -dy); q >= 0 && b[q] === c; q = at(q, -dx, -dy)) cells.unshift(q);
      for (q = at(p, dx, dy); q >= 0 && b[q] === c; q = at(q, dx, dy)) cells.push(q);
      if (cells.length >= 5) return cells;
    }
    return null;
  }
  // 방금 놓거나 옮긴 내 돌(cells)이 낀 4목 위협이 있거나, 열린 3이 서로 다른 줄로 2개 이상이면 true
  function tooStrong(b, cells, c) {
    var threes = {}, n = 0;
    for (var i = 0; i < cells.length; i++) for (var d = 0; d < 4; d++) {
      var dx = D4[d][0], dy = D4[d][1], k, t, q, mine, gap;
      for (k = -4; k <= 0; k++) { // 이 돌을 포함하는 5칸 창: 내 돌 4 + 빈칸 1
        for (t = mine = gap = 0; t < 5; t++) {
          q = at(cells[i], dx * (k + t), dy * (k + t));
          if (q >= 0 && b[q] === c) mine++; else if (q >= 0 && !b[q]) gap++;
        }
        if (mine === 4 && gap === 1) return true;
      }
      for (k = -4; k < 0; k++) { // 6칸 창: 빈칸 + (내 돌 3 + 빈칸 1) + 빈칸
        for (t = mine = gap = 0; t < 6; t++) {
          q = at(cells[i], dx * (k + t), dy * (k + t));
          if (q >= 0 && b[q] === c && t > 0 && t < 5) mine++; else if (q >= 0 && !b[q]) gap++;
        }
        if (mine !== 3 || gap !== 3) continue;
        for (q = cells[i]; at(q, -dx, -dy) >= 0;) q = at(q, -dx, -dy);
        if (!threes[d + ':' + q]) { threes[d + ':' + q] = true; if (++n > 1) return true; }
      }
    }
    return false;
  }
  function dirTo(a, b) { // a에서 b로 가는 직선 방향 또는 null
    var dx = b % N - a % N, dy = ((b / N) | 0) - ((a / N) | 0);
    if ((!dx && !dy) || (dx && dy && Math.abs(dx) !== Math.abs(dy))) return null;
    return [Math.sign(dx), Math.sign(dy)];
  }
  function runFrom(b, p, d, v, max) { // p 다음 칸부터 d 방향으로 연속된 v (max개까지)
    var out = [];
    for (var q = at(p, d[0], d[1]); q >= 0 && b[q] === v && out.length < max; q = at(q, d[0], d[1])) out.push(q);
    return out;
  }

  // ---------- 판 변화 만들기 ----------
  function Fx(g) { this.b = g.b; this.set = []; this.ev = []; this.seals = []; this.needSeal = false; }
  Fx.prototype.place = function (p, c) { this.set.push([p, c]); this.ev.push({ type: 'place', p: p, color: c }); return this; };
  Fx.prototype.remove = function (p) { this.set.push([p, 0]); this.ev.push({ type: 'remove', p: p, color: this.b[p] }); return this; };
  Fx.prototype.petrify = function (p) { this.set.push([p, NEUTRAL]); this.ev.push({ type: 'petrify', p: p, color: NEUTRAL }); return this; };
  Fx.prototype.convert = function (p, c) { this.set.push([p, c]); this.ev.push({ type: 'convert', p: p, color: c }); return this; };
  Fx.prototype.moves = function (list) { // [[from,to]...] 동시에 이동
    var i, b = this.b;
    for (i = 0; i < list.length; i++) this.set.push([list[i][0], 0]);
    for (i = 0; i < list.length; i++) {
      this.set.push([list[i][1], b[list[i][0]]]);
      this.ev.push({ type: 'move', from: list[i][0], p: list[i][1], color: b[list[i][0]] });
    }
    return this;
  };
  // hard: 봉인할 수 없으면 스킬 자체가 불가. soft: 그 칸만 건너뜀.
  Fx.prototype.seal = function (p, left, hard) { this.seals.push([p, left, !!hard]); return this; };

  // ---------- 스킬 정의 ----------
  // g: { b:판, me, opp, P:강화 반영 수치, blocked:나에게 봉인된 칸, mine:{내가 봉인한 칸:남은 턴} }
  // limit: 한 턴에 내 돌을 2개 이상 놓거나 옮기는 스킬. tooStrong한 결과를 막는다.
  var LIMIT = ' 이 스킬로 4목(한 수만 더 두면 5목이 되는 모양)을 만들거나 열린 3을 두 줄 이상 만들 수는 없어요.';
  var LIMIT_NODE = '. 4목이나 두 줄 이상의 열린 3은 여전히 만들 수 없음';
  function mineThen(next) { // 1단계 내 돌, 2단계 next
    return function (g, t) { return t.length ? next(g, t[0]) : cellsOf(g.b, g.me); };
  }
  function oppThen(next) {
    return function (g, t) { return t.length ? next(g, t[0]) : cellsOf(g.b, g.opp); };
  }
  function theirs(g) { return cellsOf(g.b, g.opp); }
  function empties(g) { return cellsOf(g.b, 0); }
  function allCells() { var r = []; for (var p = 0; p < SZ; p++) r.push(p); return r; }

  function roarFx(g, t) {
    var f = new Fx(g), mv = [], gone = [];
    D8.forEach(function (d) {
      var s = at(t[0], d[0], d[1]);
      if (s < 0 || g.b[s] !== g.opp) return;
      var to = s;
      for (var i = 0; i < g.P.dist; i++) {
        var q = at(to, d[0], d[1]);
        if (q < 0 || g.b[q] !== 0 || g.blocked[q]) break;
        to = q;
      }
      if (to !== s) mv.push([s, to]);
      else if (g.P.crush) gone.push(s);
    });
    f.moves(mv);
    gone.forEach(function (p) { f.remove(p); });
    return f;
  }
  function marchGroup(g, p) { // p가 속한 가로로 이어진 내 돌
    return runFrom(g.b, p, [-1, 0], g.me, N).reverse().concat([p], runFrom(g.b, p, [1, 0], g.me, N));
  }

  var SKILLS = {
    // ----- 기본 스킬 -----
    step: {
      name: '나무 걸음', icon: '🪵', P: { reach: 1, trail: 0 },
      desc: function (P) {
        return '내 돌 1개를 ' + (P.reach > 1 ? P.reach + '칸 이내' : '인접한') + ' 빈칸으로 옮겨요.' +
          (P.trail ? ' 떠난 자리는 상대가 ' + P.trail + '턴 동안 둘 수 없어요(내가 바로 5목을 만들 칸이면 봉인되지 않아요).' : '');
      },
      steps: function (P) { return ['옮길 내 돌을 고르세요', P.reach > 1 ? P.reach + '칸 이내의 빈칸을 고르세요' : '인접한 빈칸을 고르세요']; },
      cands: mineThen(function (g, a) { return within(g.b, a, g.P.reach, 0); }),
      fx: function (g, t) {
        var f = new Fx(g).moves([[t[0], t[1]]]);
        return g.P.trail ? f.seal(t[0], g.P.trail) : f;
      }
    },
    seal: {
      name: '늑대다!', icon: '🐺', P: { turns: 2, cross: 0 },
      desc: function (P) {
        return '빈칸 1곳을 봉인해 상대가 ' + P.turns + '턴 동안 둘 수 없게 해요.' +
          (P.cross ? ' 상하좌우 빈칸도 ' + P.cross + '턴 함께 봉인해요.' : '') + ' 내가 바로 5목을 만들 칸은 봉인할 수 없어요.';
      },
      steps: function () { return ['봉인할 빈칸을 고르세요']; },
      cands: function (g) { return empties(g).filter(function (p) { return !g.mine[p]; }); },
      fx: function (g, t) {
        var f = new Fx(g).seal(t[0], g.P.turns, true);
        if (g.P.cross) offsets(g.b, t[0], CROSS, 0).forEach(function (q) { f.seal(q, g.P.cross); });
        return f;
      }
    },
    shot: {
      name: '명중', icon: '🏹', P: {},
      desc: function () { return '상대 돌 1개를 맞혀 제거해요.'; },
      steps: function () { return ['제거할 상대 돌을 고르세요']; },
      cands: theirs,
      fx: function (g, t) { return new Fx(g).remove(t[0]); }
    },
    swap: {
      name: '거울 나라', icon: '🪞', P: { reach: 1 },
      desc: function (P) { return '내 돌과 ' + (P.reach > 1 ? P.reach + '칸 이내의' : '인접한') + ' 상대 돌의 자리를 맞바꿔요.'; },
      steps: function (P) { return ['바꿀 내 돌을 고르세요', (P.reach > 1 ? P.reach + '칸 이내의' : '인접한') + ' 상대 돌을 고르세요']; },
      cands: mineThen(function (g, a) { return within(g.b, a, g.P.reach, g.opp); }),
      fx: function (g, t) { return new Fx(g).moves([[t[0], t[1]], [t[1], t[0]]]); }
    },
    clone: {
      name: '분신술', icon: '👥', P: { count: 1 },
      desc: function (P) { return '빈칸에 누구의 돌도 아닌 분신돌 ' + P.count + '개를 세워 길을 막아요.'; },
      steps: function (P) { return P.count > 1 ? ['첫 번째 분신돌을 둘 빈칸을 고르세요', '두 번째 분신돌을 둘 빈칸을 고르세요'] : ['분신돌을 둘 빈칸을 고르세요']; },
      cands: empties,
      fx: function (g, t) { var f = new Fx(g); t.forEach(function (p) { f.place(p, NEUTRAL); }); return f; }
    },
    reveal: {
      name: '추리', icon: '🔍', P: {}, free: true,
      desc: function () { return 'AI가 지금 가장 좋은 수를 알려줘요. 턴을 쓰지 않아요.'; },
      steps: function () { return []; },
      cands: function () { return []; },
      fx: function (g) { return new Fx(g); }
    },
    convert: {
      name: '흡혈', icon: '🩸', P: { need: 2 },
      desc: function (P) { return '내 돌 ' + P.need + '개 이상과 인접한 상대 돌 1개를 내 돌로 바꿔요.'; },
      steps: function (P) { return ['내 돌 ' + P.need + '개 이상과 인접한 상대 돌을 고르세요']; },
      cands: function (g) { return theirs(g).filter(function (p) { return within(g.b, p, 1, g.me).length >= g.P.need; }); },
      fx: function (g, t) { return new Fx(g).convert(t[0], g.me); }
    },
    petrify: {
      name: '석화', icon: '🗿', P: {},
      desc: function () { return '상대 돌 1개를 누구의 돌도 아닌 중립돌로 굳혀요.'; },
      steps: function () { return ['굳힐 상대 돌을 고르세요']; },
      cands: theirs,
      fx: function (g, t) { return new Fx(g).petrify(t[0]); }
    },
    push: {
      name: '괴력', icon: '💪', P: { dist: 1 },
      desc: function (P) { return '상대 돌 1개를 상하좌우나 대각선으로 ' + (P.dist > 1 ? '최대 ' : '') + P.dist + '칸 밀어요. 지나는 칸은 비어 있어야 해요.'; },
      steps: function () { return ['밀어낼 상대 돌을 고르세요', '밀려날 빈칸을 고르세요']; },
      cands: oppThen(function (g, a) {
        return D8.reduce(function (r, d) { return r.concat(runFrom(g.b, a, d, 0, g.P.dist)); }, []);
      }),
      fx: function (g, t) { return new Fx(g).moves([[t[0], t[1]]]); }
    },
    double: {
      name: '근두운', icon: '☁️', limit: true, P: { gap: 3, fly: 0 },
      desc: function (P) {
        return '한 턴에 내 돌 2개를 놓아요. 두 돌은 서로 ' + P.gap + '칸 이상 떨어져야 해요.' + (P.fly ? ' 봉인된 칸에도 놓을 수 있어요.' : '') + LIMIT;
      },
      steps: function (P) { return ['첫 번째 돌을 놓을 빈칸을 고르세요', P.gap + '칸 이상 떨어진 빈칸을 고르세요']; },
      cands: function (g, t) { return t.length ? empties(g).filter(function (p) { return dist(p, t[0]) >= g.P.gap; }) : empties(g); },
      fx: function (g, t) { return new Fx(g).place(t[0], g.me).place(t[1], g.me); }
    },
    slash: {
      name: '엑스칼리버', icon: '⚔️', P: { half: 1 },
      desc: function (P) {
        return '고른 칸을 중심으로 가로 ' + (P.half * 2 + 1) + '칸 안의 상대 돌을 ' +
          (P.half > 1 ? '가까운 순서로 최대 3개 제거해요(거리가 같으면 왼쪽부터).' : '모두 제거해요.');
      },
      steps: function (P) { return ['가로 ' + (P.half * 2 + 1) + '칸을 벨 중심 칸을 고르세요']; },
      cands: allCells,
      fx: function (g, t) {
        var f = new Fx(g), n = 0;
        for (var i = 0; i <= g.P.half; i++) for (var s = -1; s <= 1; s += 2) {
          var q = i || s < 0 ? at(t[0], i * s, 0) : -1;
          if (q >= 0 && g.b[q] === g.opp && n < 3) { f.remove(q); n++; }
        }
        return f;
      }
    },
    smash: {
      name: '묠니르', icon: '🔨', P: { guard: 0 },
      desc: function (P) {
        return '고른 칸을 중심으로 3×3 안의 모든 돌을 부숴요. 내 돌도 부서져요.' + (P.guard ? ' 단, 중심 칸의 내 돌은 남아요.' : '') +
          ' 범위에 상대 돌이나 중립돌이 있어야 해요.';
      },
      steps: function () { return ['3×3을 내리칠 중심 칸을 고르세요']; },
      cands: function (g) {
        return allCells().filter(function (p) {
          return g.b[p] === g.opp || g.b[p] === NEUTRAL || within(g.b, p, 1, g.opp).length || within(g.b, p, 1, NEUTRAL).length;
        });
      },
      fx: function (g, t) {
        var f = new Fx(g);
        if (g.b[t[0]] && !(g.P.guard && g.b[t[0]] === g.me)) f.remove(t[0]);
        D8.forEach(function (d) { var q = at(t[0], d[0], d[1]); if (q >= 0 && g.b[q]) f.remove(q); });
        return f;
      }
    },

    // ----- 두 번째 고유 스킬 -----
    strings: {
      name: '꼭두각시 줄', icon: '🎭', P: { reach: 3 },
      desc: function (P) { return '내 돌에서 직선으로 2~' + P.reach + '칸 떨어진 상대 돌을 줄로 당겨 내 돌 바로 옆에 붙여요. 사이는 모두 비어 있어야 해요.'; },
      steps: function (P) { return ['줄을 당길 내 돌을 고르세요', '직선으로 2~' + P.reach + '칸 떨어진 상대 돌을 고르세요']; },
      cands: mineThen(function (g, a) {
        var out = [];
        D8.forEach(function (d) {
          var gap = runFrom(g.b, a, d, 0, g.P.reach - 1);
          if (!gap.length) return;
          var q = at(gap[gap.length - 1], d[0], d[1]);
          if (q >= 0 && g.b[q] === g.opp) out.push(q);
        });
        return out;
      }),
      fx: function (g, t) { var d = dirTo(t[0], t[1]); return new Fx(g).moves([[t[1], at(t[0], d[0], d[1])]]); }
    },
    basket: {
      name: '심부름 바구니', icon: '🧺', P: { reach: 1 },
      desc: function (P) {
        return '내 돌 1개를 놓고, 그 돌에서 ' + P.reach + '칸 이내의 빈칸 1곳을 상대가 1턴 동안 둘 수 없게 해요. 내가 바로 5목을 만들 칸은 봉인할 수 없어요.';
      },
      steps: function (P) { return ['내 돌을 놓을 빈칸을 고르세요', P.reach + '칸 이내의 봉인할 빈칸을 고르세요']; },
      cands: function (g, t) {
        return t.length ? within(g.b, t[0], g.P.reach, 0).filter(function (p) { return !g.mine[p]; }) : empties(g);
      },
      fx: function (g, t) { return new Fx(g).place(t[0], g.me).seal(t[1], 1, true); }
    },
    share: {
      name: '의적의 나눔', icon: '💰', P: { rich: 2, poor: 0 },
      desc: function (P) {
        return '다른 상대 돌 ' + P.rich + '개 이상과 인접한 상대 돌 1개를 빼앗고, 인접한 내 돌이 ' + (P.poor ? P.poor + '개 이하인' : '없는') +
          ' 다른 빈칸에 내 돌로 놓아요.';
      },
      steps: function (P) { return ['상대 돌 ' + P.rich + '개 이상과 인접한 상대 돌을 고르세요', '인접한 내 돌이 ' + (P.poor ? P.poor + '개 이하인' : '없는') + ' 빈칸을 고르세요']; },
      cands: function (g, t) {
        return t.length ? empties(g).filter(function (p) { return within(g.b, p, 1, g.me).length <= g.P.poor; })
          : theirs(g).filter(function (p) { return within(g.b, p, 1, g.opp).length >= g.P.rich; });
      },
      fx: function (g, t) { return new Fx(g).remove(t[0]).place(t[1], g.me); }
    },
    rabbit: {
      name: '토끼 굴', icon: '🐇', P: { mirror: 0 },
      desc: function (P) {
        return '상대 돌 1개를 굴에 빠뜨려 판 한가운데를 기준으로 정반대 빈칸' + (P.mirror ? '이나 좌우·상하로 마주 보는 빈칸' : '') + '으로 보내요.';
      },
      steps: function () { return ['굴에 빠뜨릴 상대 돌을 고르세요', '굴의 출구가 될 빈칸을 고르세요']; },
      cands: oppThen(function (g, a) {
        var x = a % N, y = (a / N) | 0, m = N - 1, out = [];
        (g.P.mirror ? [[m - x, m - y], [m - x, y], [x, m - y]] : [[m - x, m - y]]).forEach(function (c) {
          var q = c[1] * N + c[0];
          if (g.b[q] === 0 && out.indexOf(q) < 0) out.push(q);
        });
        return out;
      }),
      fx: function (g, t) { return new Fx(g).moves([[t[0], t[1]]]); }
    },
    whirl: {
      name: '회오리 도술', icon: '🌀', limit: true, P: { any: 0 },
      desc: function (P) {
        return (P.any ? '아무 칸' : '빈칸') + '을 중심으로 고르면 둘레 8칸의 돌이 모두 시계 방향으로 1칸씩 돌아요. 판 가장자리는 중심이 될 수 없어요.' + LIMIT;
      },
      steps: function (P) { return ['회오리의 중심이 될 ' + (P.any ? '칸' : '빈칸') + '을 고르세요']; },
      cands: function (g) {
        return allCells().filter(function (p) {
          var x = p % N, y = (p / N) | 0;
          return x > 0 && y > 0 && x < N - 1 && y < N - 1 && (g.P.any || g.b[p] === 0);
        });
      },
      fx: function (g, t) {
        var mv = [];
        for (var i = 0; i < 8; i++) {
          var a = at(t[0], D8[i][0], D8[i][1]), d = D8[(i + 1) % 8];
          if (g.b[a]) mv.push([a, at(t[0], d[0], d[1])]);
        }
        return new Fx(g).moves(mv);
      }
    },
    falls: {
      name: '라이헨바흐 폭포', icon: '🌊', P: { len: 2, back: 0 },
      desc: function (P) {
        return (P.back ? '내 돌 1개를 고르고, 그 옆에서 한 줄로 이어진 상대 돌을 최대 ' + P.len + '개까지 떨어뜨려 제거해요. 내 돌은 살아 돌아와요.'
          : '내 돌 1개를 희생해, 그 옆에서 한 줄로 이어진 상대 돌을 최대 ' + P.len + '개까지 함께 제거해요.');
      },
      steps: function (P) { return [P.back ? '뛰어들 내 돌을 고르세요' : '희생할 내 돌을 고르세요', '함께 떨어질 방향의 인접한 상대 돌을 고르세요']; },
      cands: mineThen(function (g, a) { return within(g.b, a, 1, g.opp); }),
      fx: function (g, t) {
        var f = new Fx(g);
        if (!g.P.back) f.remove(t[0]);
        runFrom(g.b, t[0], dirTo(t[0], t[1]), g.opp, g.P.len).forEach(function (p) { f.remove(p); });
        return f;
      }
    },
    mist: {
      name: '밤안개', icon: '🌫️', P: { r: 1 },
      desc: function (P) {
        var w = P.r * 2 + 1;
        return '고른 칸을 중심으로 ' + w + '×' + w + ' 안의 빈칸을 모두 상대가 1턴 동안 둘 수 없게 해요. 내가 바로 5목을 만들 칸은 빠져요.';
      },
      steps: function (P) { var w = P.r * 2 + 1; return ['안개를 깔 ' + w + '×' + w + '의 중심 칸을 고르세요']; },
      cands: allCells,
      fx: function (g, t) {
        var f = new Fx(g);
        f.needSeal = true;
        if (g.b[t[0]] === 0) f.seal(t[0], 1);
        within(g.b, t[0], g.P.r, 0).forEach(function (p) { f.seal(p, 1); });
        return f;
      }
    },
    pegasus: {
      name: '페가수스', icon: '🪽', P: { far: 0, statue: 0 },
      desc: function (P) {
        return '내 돌 1개가 날 일(日) 자' + (P.far ? '나 한 칸 더 긴 (1칸+3칸)' : '') + ' 모양으로 날아올라 그 자리의 상대 돌을 제거하고 차지해요.' +
          (P.statue ? ' 떠난 자리에는 중립 석상이 남아요.' : ' 떠난 자리는 비어요.');
      },
      steps: function (P) { return ['날아오를 내 돌을 고르세요', '날 일(日) 자' + (P.far ? '나 1칸+3칸' : '') + ' 위치의 상대 돌을 고르세요']; },
      cands: mineThen(function (g, a) { return offsets(g.b, a, g.P.far ? KNIGHT.concat(CAMEL) : KNIGHT, g.opp); }),
      fx: function (g, t) {
        var f = new Fx(g).remove(t[1]).moves([[t[0], t[1]]]);
        return g.P.statue ? f.place(t[0], NEUTRAL) : f;
      }
    },
    roar: {
      name: '고독한 포효', icon: '🌩️', P: { dist: 1, crush: 0 },
      desc: function (P) {
        return '내 돌 1개가 포효해 인접한 상대 돌을 모두 바깥쪽으로 ' + (P.dist > 1 ? '최대 ' : '') + P.dist + '칸 밀어내요. ' +
          (P.crush ? '막혀서 밀리지 않는 돌은 제거돼요.' : '막힌 돌은 그대로 있어요.');
      },
      steps: function () { return ['포효할 내 돌을 고르세요']; },
      cands: function (g) { return cellsOf(g.b, g.me); },
      fx: roarFx
    },
    staff: {
      name: '여의봉', icon: '🥢', P: { len: 2, ko: 0 },
      desc: function (P) {
        return '내 돌 옆에 한 줄로 이어진 상대 돌 1~' + P.len + '개를 통째로 1칸 밀고, 비워진 자리에 내 돌을 놓아요. ' +
          (P.ko ? '뒤가 막혀 있으면 맨 끝 돌이 제거돼요.' : '뒤가 비어 있어야 해요.');
      },
      steps: function () { return ['여의봉을 뻗을 내 돌을 고르세요', '밀어낼 방향의 인접한 상대 돌을 고르세요']; },
      cands: mineThen(function (g, a) { return within(g.b, a, 1, g.opp); }),
      fx: function (g, t) {
        var d = dirTo(t[0], t[1]), run = runFrom(g.b, t[0], d, g.opp, N), end = run[run.length - 1], q = at(end, d[0], d[1]);
        if (run.length > g.P.len) return null;
        var f = new Fx(g), open = q >= 0 && g.b[q] === 0 && !g.blocked[q], mv = [];
        if (!open) { if (!g.P.ko) return null; f.remove(end); }
        for (var i = open ? run.length - 1 : run.length - 2; i >= 0; i--) mv.push([run[i], i + 1 < run.length ? run[i + 1] : q]);
        return f.moves(mv).place(run[0], g.me);
      }
    },
    march: {
      name: '기사단 행진', icon: '🛡️', limit: true, P: { max: 2, diag: 0 },
      desc: function (P) {
        return '가로로 이어진 내 돌 ' + (P.max > 2 ? '2~' + P.max : P.max) + '개가 줄을 맞춰 위나 아래' + (P.diag ? ', 또는 대각선으' : '') + '로 1칸 함께 움직여요. 도착할 칸은 모두 비어 있어야 해요.' + LIMIT;
      },
      steps: function (P) { return ['가로로 이어진 내 돌 ' + (P.max > 2 ? '2~' + P.max : P.max) + '개 중 하나를 고르세요', '고른 돌이 움직일 ' + (P.diag ? '위·아래·대각선' : '위나 아래') + ' 빈칸을 고르세요']; },
      cands: function (g, t) {
        if (t.length) return offsets(g.b, t[0], g.P.diag ? D8.filter(function (d) { return d[1]; }) : [[0, -1], [0, 1]], 0);
        return cellsOf(g.b, g.me).filter(function (p) { var n = marchGroup(g, p).length; return n >= 2 && n <= g.P.max; });
      },
      fx: function (g, t) {
        var d = dirTo(t[0], t[1]), mv = [], grp = marchGroup(g, t[0]);
        for (var i = 0; i < grp.length; i++) {
          var q = at(grp[i], d[0], d[1]);
          if (q < 0 || g.b[q] !== 0) return null;
          mv.push([grp[i], q]);
        }
        return new Fx(g).moves(mv);
      }
    },
    chariot: {
      name: '염소 전차', icon: '🐐', P: { len: 1 },
      desc: function (P) { return '내 돌이 옆에 이어진 상대 돌 ' + (P.len > 1 ? '1~' + P.len : P.len) + '개를 직선으로 뛰어넘어 바로 뒤 빈칸에 내리고, 넘은 돌을 모두 제거해요.'; },
      steps: function () { return ['전차가 될 내 돌을 고르세요', '상대 돌 너머에 내릴 빈칸을 고르세요']; },
      cands: mineThen(function (g, a) {
        var out = [];
        D8.forEach(function (d) {
          var run = runFrom(g.b, a, d, g.opp, N);
          if (!run.length || run.length > g.P.len) return;
          var q = at(run[run.length - 1], d[0], d[1]);
          if (q >= 0 && g.b[q] === 0) out.push(q);
        });
        return out;
      }),
      fx: function (g, t) {
        var f = new Fx(g);
        runFrom(g.b, t[0], dirTo(t[0], t[1]), g.opp, N).forEach(function (p) { f.remove(p); });
        return f.moves([[t[0], t[1]]]);
      }
    }
  };

  // ---------- 캐릭터와 스킬트리 ----------
  // up 항목: [이름, 설명, 스킬, 바뀌는 수치]. 순서: 기본 강화 1, 2, 두 번째 스킬 강화, 최종 강화.
  var U = 'uses', M = 'min';
  function p1(k, v) { var o = {}; o[k] = v; return o; }
  var CHARS = {
    pinocchio: { a: 'step', b: 'strings', why: '줄에 매달려 살던 인형이 이번엔 직접 줄을 당겨요.', cost: [1, 2, 3, 2, 3, 1, 2], up: [
      ['긴 다리', '나무 걸음의 이동 거리 1칸 → 2칸', 'step', { reach: 2 }],
      ['지치지 않는 나무', '나무 걸음 사용 횟수 1회 → 2회', 'step', p1(U, 2)],
      ['긴 줄', '꼭두각시 줄의 최대 거리 3칸 → 5칸', 'strings', { reach: 5 }],
      ['진짜 아이의 발자국', '나무 걸음으로 떠난 자리를 상대가 1턴 동안 둘 수 없음 (내가 바로 5목을 만들 칸은 제외)', 'step', { trail: 1 }]] },
    redhood: { a: 'seal', b: 'basket', why: '할머니께 가는 길, 바구니를 내려놓으면 그 옆은 내 자리예요.', cost: [1, 2, 3, 2, 3, 1, 2], up: [
      ['더 큰 외침', '늑대다! 봉인 2턴 → 3턴', 'seal', { turns: 3 }],
      ['두 번째 외침', '늑대다! 사용 횟수 1회 → 2회', 'seal', p1(U, 2)],
      ['넉넉한 바구니', '심부름 바구니의 봉인 거리 1칸 → 2칸 이내', 'basket', { reach: 2 }],
      ['온 숲에 퍼진 소문', '늑대다!를 쓰면 상하좌우 빈칸도 1턴 함께 봉인 (내가 바로 5목을 만들 칸은 제외)', 'seal', { cross: 1 }]] },
    robin: { a: 'shot', b: 'share', why: '부자에게서 빼앗아 가난한 이에게 나눠 줘요.', cost: [1, 2, 3, 2, 3, 1, 2], up: [
      ['빠른 시위', '명중을 쓸 수 있는 시점: 돌 6개 → 4개', 'shot', p1(M, 4)],
      ['두 번째 화살', '명중 사용 횟수 1회 → 2회', 'shot', p1(U, 2)],
      ['날카로운 눈', '의적의 나눔에서 빼앗을 돌의 조건: 인접한 상대 돌 2개 → 1개 이상', 'share', { rich: 1 }],
      ['셔우드의 영웅', '의적의 나눔에서 놓을 칸의 조건: 인접한 내 돌 없음 → 1개 이하', 'share', { poor: 1 }]] },
    alice: { a: 'swap', b: 'rabbit', why: '토끼 굴에 빠지면 엉뚱한 곳에서 나와요.', cost: [1, 2, 3, 2, 4, 1, 2], up: [
      ['깊은 거울', '거울 나라의 교환 거리 1칸 → 2칸 이내', 'swap', { reach: 2 }],
      ['두 겹의 거울', '거울 나라 사용 횟수 1회 → 2회', 'swap', p1(U, 2)],
      ['갈림길 굴', '토끼 굴의 출구에 좌우·상하로 마주 보는 칸 추가 (1곳 → 최대 3곳)', 'rabbit', { mirror: 1 }],
      ['끝없는 이상한 나라', '토끼 굴 사용 횟수 1회 → 2회', 'rabbit', p1(U, 2)]] },
    hong: { a: 'clone', b: 'whirl', why: '비바람을 부르는 도술로 판을 휘저어요.', cost: [1, 2, 3, 2, 4, 1, 2], up: [
      ['쌍둥이 분신', '분신술로 세우는 분신돌 1개 → 2개', 'clone', { count: 2 }],
      ['신출귀몰', '분신술 사용 횟수 1회 → 2회', 'clone', p1(U, 2)],
      ['태풍의 눈', '회오리 도술의 중심: 빈칸만 → 돌이 있는 칸도 가능', 'whirl', { any: 1 }],
      ['율도국의 바람', '회오리 도술 사용 횟수 1회 → 2회', 'whirl', p1(U, 2)]] },
    sherlock: { a: 'reveal', b: 'falls', why: '숙적과 함께 폭포로 몸을 던져요.', cost: [1, 2, 3, 2, 4, 1, 2], up: [
      ['두 번째 단서', '추리 사용 횟수 1회 → 2회', 'reveal', p1(U, 2)],
      ['첫눈에 간파', '추리를 쓸 수 있는 시점: 돌 6개 → 2개', 'reveal', p1(M, 2)],
      ['깊은 소용돌이', '라이헨바흐 폭포의 최대 제거 수 2개 → 3개', 'falls', { len: 3 }],
      ['빈집의 귀환', '라이헨바흐 폭포를 써도 내 돌이 희생되지 않음', 'falls', { back: 1 }]] },
    dracula: { a: 'convert', b: 'mist', why: '안개로 변한 백작이 밤을 뒤덮어요.', cost: [2, 1, 3, 2, 4, 1, 2], up: [
      ['깊은 갈증', '흡혈 조건: 인접한 내 돌 2개 → 1개 이상', 'convert', { need: 1 }],
      ['이른 황혼', '흡혈을 쓸 수 있는 시점: 돌 6개 → 4개', 'convert', p1(M, 4)],
      ['돌아온 밤', '밤안개 사용 횟수 1회 → 2회', 'mist', p1(U, 2)],
      ['영원한 밤', '밤안개 범위 3×3 → 5×5', 'mist', { r: 2 }]] },
    medusa: { a: 'petrify', b: 'pegasus', why: '메두사의 피에서 태어난 천마가 날아올라요.', cost: [1, 2, 3, 2, 4, 1, 2], up: [
      ['번뜩이는 눈', '석화를 쓸 수 있는 시점: 돌 6개 → 4개', 'petrify', p1(M, 4)],
      ['두 번째 시선', '석화 사용 횟수 1회 → 2회', 'petrify', p1(U, 2)],
      ['큰 날개', '페가수스의 비행 거리에 1칸+3칸 모양 추가', 'pegasus', { far: 1 }],
      ['남겨진 석상', '페가수스가 떠난 자리에 중립 석상이 남음', 'pegasus', { statue: 1 }]] },
    franken: { a: 'push', b: 'roar', why: '외로운 외침에 모두가 물러나요.', cost: [1, 2, 3, 2, 4, 1, 2], up: [
      ['거인의 팔', '괴력으로 미는 거리 1칸 → 최대 2칸', 'push', { dist: 2 }],
      ['꺼지지 않는 전류', '괴력 사용 횟수 1회 → 2회', 'push', p1(U, 2)],
      ['산울림', '고독한 포효로 미는 거리 1칸 → 최대 2칸', 'roar', { dist: 2 }],
      ['폭풍 속의 절규', '고독한 포효에 밀리지 않는 돌은 제거', 'roar', { crush: 1 }]] },
    wukong: { a: 'double', b: 'staff', why: '늘어나라, 여의봉!', cost: [2, 1, 3, 2, 4, 1, 3], up: [
      ['구름 타기', '근두운의 두 돌 사이 최소 거리 3칸 → 2칸', 'double', { gap: 2 }],
      ['화안금정', '근두운으로 봉인된 칸에도 착수 가능', 'double', { fly: 1 }],
      ['만 삼천오백 근', '여의봉으로 미는 상대 돌 최대 2개 → 3개', 'staff', { len: 3 }],
      ['제천대성', '여의봉의 뒤가 막혀 있어도 사용 가능, 맨 끝 돌 제거', 'staff', { ko: 1 }]] },
    arthur: { a: 'slash', b: 'march', why: '원탁의 기사들이 대열을 맞춰 나아가요.', cost: [1, 2, 3, 2, 4, 1, 3], up: [
      ['바위에서 뽑은 검', '엑스칼리버를 쓸 수 있는 시점: 돌 6개 → 4개', 'slash', p1(M, 4)],
      ['빛나는 검신', '엑스칼리버 범위 가로 3칸 → 5칸 (가까운 순서로 최대 3개 제거)', 'slash', { half: 2 }],
      ['늘어난 대열', '기사단 행진의 인원 2개 → 2~3개', 'march', { max: 3 }],
      ['카멜롯의 전술', '기사단 행진 방향에 대각선 추가', 'march', { diag: 1 }]] },
    thor: { a: 'smash', b: 'chariot', why: '두 염소가 끄는 전차가 적을 짓밟고 지나가요.', cost: [1, 2, 3, 2, 4, 1, 3], up: [
      ['먹구름', '묠니르를 쓸 수 있는 시점: 돌 6개 → 4개', 'smash', p1(M, 4)],
      ['주인을 알아보는 망치', '묠니르 중심 칸의 내 돌은 부서지지 않음', 'smash', { guard: 1 }],
      ['거센 질주', '염소 전차로 뛰어넘는 상대 돌 1개 → 1~2개', 'chariot', { len: 2 }],
      ['되살아나는 염소', '염소 전차 사용 횟수 1회 → 2회', 'chariot', p1(U, 2)]] }
  };

  function paramsOf(key, patches) {
    var P = { uses: 1, min: 6 }, src = [SKILLS[key].P].concat(patches || []);
    src.forEach(function (o) { for (var k in o) P[k] = o[k]; });
    return P;
  }
  var TREES = {}, PATCH = {};
  Object.keys(CHARS).forEach(function (id) {
    var c = CHARS[id], A = SKILLS[c.a], B = SKILLS[c.b], u = c.up, k = c.cost;
    var ids = [c.a + '1', c.a + '2', c.b, c.b + '1', 'final'], pt = PATCH[id] = {};
    [0, 1, 3, 4].forEach(function (n, i) { pt[ids[n]] = { skill: u[i][2], P: u[i][3] }; });
    function up(n, i, req, x, y) {
      return { id: ids[n], name: u[i][0], desc: u[i][1] + (SKILLS[u[i][2]].limit ? LIMIT_NODE : ''), icon: SKILLS[u[i][2]].icon, cost: k[n], req: req, x: x, y: y, type: 'upgrade' };
    }
    TREES[id] = [
      up(0, 0, [], 2, 0),
      up(1, 1, [ids[0]], 1, 1),
      { id: ids[2], name: B.name, desc: '새 스킬 해금. ' + c.why + ' ' + B.desc(paramsOf(c.b)), icon: B.icon, cost: k[2], req: [ids[0]], x: 3, y: 1, type: 'skill' },
      up(3, 2, [ids[2]], 3, 2),
      up(4, 3, [ids[1], ids[3]], 2, 3),
      { id: 'skin1', name: '새 스킨 1', desc: '첫 번째 스킨을 해금해요. 스킬 효과는 바뀌지 않아요.', icon: '🎨', cost: k[5], req: [ids[1]], x: 0, y: 2, type: 'skin', skin: 'skin1' },
      { id: 'skin2', name: '새 스킨 2', desc: '두 번째 스킨을 해금해요. 스킬 효과는 바뀌지 않아요.', icon: '👑', cost: k[6], req: [ids[2]], x: 4, y: 2, type: 'skin', skin: 'skin2' }
    ];
  });

  // ---------- Skills ----------
  function knownChar(id) { return typeof id === 'string' && has(CHARS, id); }
  function tree(id) {
    if (!knownChar(id)) return [];
    return TREES[id].map(function (n) {
      var o = {};
      for (var k in n) o[k] = n[k];
      o.req = n.req.slice();
      return o;
    });
  }
  function cleanLoadout(lo) {
    try {
      if (!lo || typeof lo !== 'object' || !knownChar(lo.id)) return null;
      var want = Array.isArray(lo.nodes) ? lo.nodes : [], ok = [];
      // 트리는 선행 노드가 먼저 나오는 순서라 한 번만 훑으면 된다
      TREES[lo.id].forEach(function (n) {
        if (want.indexOf(n.id) >= 0 && n.req.every(function (r) { return ok.indexOf(r) >= 0; })) ok.push(n.id);
      });
      return { id: lo.id, skin: lo.skin === 'skin1' || lo.skin === 'skin2' ? lo.skin : 'base', nodes: ok };
    } catch (e) { return null; } // 접근만 해도 던지는 이상한 객체
  }
  function active(lo) { // [{ key, P }]
    lo = cleanLoadout(lo);
    if (!lo) return [];
    var c = CHARS[lo.id], keys = lo.nodes.indexOf(c.b) >= 0 ? [c.a, c.b] : [c.a];
    return keys.map(function (key) {
      return { key: key, P: paramsOf(key, lo.nodes.map(function (n) { return PATCH[lo.id][n]; })
        .filter(function (x) { return x && x.skill === key; }).map(function (x) { return x.P; })) };
    });
  }
  function resolve(lo) {
    return active(lo).map(function (a) {
      var s = SKILLS[a.key];
      return { id: a.key, name: s.name, desc: s.desc(a.P), icon: s.icon, uses: a.P.uses, endsTurn: !s.free, minMoves: a.P.min, steps: s.steps(a.P) };
    });
  }

  // ---------- 대국 ----------
  function create(opts) {
    var o = opts && typeof opts === 'object' ? opts : {}, lo = o.loadouts && typeof o.loadouts === 'object' ? o.loadouts : {}, b = [];
    for (var i = 0; i < SZ; i++) b.push(0);
    return { board: b, turn: 1, n: 0, over: false, winner: 0, winCells: null, lastCell: -1, seals: [], used: { 1: {}, 2: {} },
      loadouts: { 1: cleanLoadout(lo[1]), 2: cleanLoadout(lo[2]) }, skillsOn: !!o.skillsOn };
  }
  function validMatch(m) {
    if (!m || typeof m !== 'object' || !Array.isArray(m.board) || m.board.length !== SZ || (m.turn !== 1 && m.turn !== 2)) return false;
    if (!Array.isArray(m.seals) || !m.used || !m.used[1] || !m.used[2] || !m.loadouts) return false;
    for (var p = 0; p < SZ; p++) { var v = m.board[p]; if (v !== 0 && v !== 1 && v !== 2 && v !== 3) return false; }
    return m.seals.every(function (s) { return s && isCell(s.p) && (s.by === 1 || s.by === 2) && s.left > 0; });
  }
  function copy(m) {
    function cp(o) { var r = {}; for (var k in o) r[k] = o[k]; return r; }
    var r = cp(m);
    r.board = m.board.slice();
    r.winCells = m.winCells ? m.winCells.slice() : null;
    r.seals = m.seals.map(cp);
    r.used = { 1: cp(m.used[1]), 2: cp(m.used[2]) };
    r.loadouts = { 1: cleanLoadout(m.loadouts[1]), 2: cleanLoadout(m.loadouts[2]) };
    return r;
  }
  function sealed(m, p, c) { // c가 p에 두는 것이 봉인으로 막혔는가
    return m.seals.some(function (s) { return s.p === p && s.by !== c; });
  }

  // 스킬 사용 준비. 쓸 수 없으면 { reason }
  function open(m, id) {
    if (!validMatch(m)) return { reason: '대국 상태가 올바르지 않아요', left: 0 };
    var a = null;
    if (typeof id === 'string') active(m.loadouts[m.turn]).forEach(function (x) { if (x.key === id) a = x; });
    if (!a) return { reason: '가지고 있지 않은 스킬이에요', left: 0 };
    var used = has(m.used[m.turn], id) ? m.used[m.turn][id] : 0, left = Math.max(0, a.P.uses - used);
    if (!m.skillsOn) return { reason: '클래식 대전에서는 스킬을 쓸 수 없어요', left: left };
    if (m.over) return { reason: '이미 끝난 대국이에요', left: left };
    if (!left) return { reason: '이번 판에서 모두 사용했어요', left: 0 };
    var stones = 0, p;
    for (p = 0; p < SZ; p++) if (m.board[p]) stones++;
    if (stones < a.P.min) return { reason: '판에 돌이 ' + a.P.min + '개 이상일 때 쓸 수 있어요', left: left };
    var g = { b: m.board.slice(), me: m.turn, opp: 3 - m.turn, P: a.P, blocked: {}, mine: {}, def: SKILLS[id], left: left };
    g.n = g.def.steps(a.P).length;
    m.seals.forEach(function (s) { if (s.by === g.me) g.mine[s.p] = s.left; else g.blocked[s.p] = true; });
    return g;
  }

  // 이 대상으로 쓴 결과가 규칙에 맞으면 { fx, seals:[[p,left]] }, 아니면 null. g.b는 원래대로 되돌린다.
  function judge(g, t) {
    var f = g.def.fx(g, t), b = g.b, old = [], i, p, bad = false, out = [];
    if (!f || (!f.set.length && !f.seals.length && !g.def.free)) return null;
    for (i = 0; i < f.set.length; i++) {
      p = f.set[i][0];
      if (f.set[i][1] && g.blocked[p] && !g.P.fly) return null; // 봉인은 늘 빈칸에만 있다
    }
    for (i = 0; i < f.set.length; i++) { p = f.set[i][0]; old.push(b[p]); b[p] = f.set[i][1]; }
    for (i = 0; i < f.set.length && !bad; i++) if (line5(b, f.set[i][0])) bad = true;
    if (!bad && f.set.length) { // 돌이 하나도 바뀌지 않는 사용은 턴 낭비라 막는다
      var first = {};
      f.set.forEach(function (s, k) { if (!has(first, s[0])) first[s[0]] = old[k]; });
      bad = !Object.keys(first).some(function (k) { return b[k] !== first[k]; });
    }
    if (!bad && g.def.limit) {
      bad = tooStrong(b, f.set.map(function (s) { return s[0]; }).filter(function (q, k, a) { return b[q] === g.me && a.indexOf(q) === k; }), g.me);
    }
    if (!bad && f.seals.length) {
      var free = 0; // 상대가 둘 수 있는 칸. 하나는 꼭 남긴다.
      for (p = 0; p < SZ; p++) if (!b[p] && !g.mine[p]) free++;
      for (i = 0; i < f.seals.length && !bad; i++) {
        var s = f.seals[i], isNew = !g.mine[s[0]];
        p = s[0];
        b[p] = g.me;
        var five = line5(b, p);
        b[p] = 0;
        if (five || (isNew ? free < 2 : g.mine[p] >= s[1])) { if (s[2]) bad = true; continue; }
        if (isNew) free--;
        out.push([p, s[1]]);
      }
      if (f.needSeal && !out.length) bad = true;
    }
    for (i = f.set.length - 1; i >= 0; i--) b[f.set[i][0]] = old[i];
    return bad ? null : { fx: f, seals: out };
  }
  function feasible(g, t) { // t를 고른 뒤 끝까지 쓸 방법이 있는가
    if (t.length === g.n) return !!judge(g, t);
    return g.def.cands(g, t).some(function (p) { return t.indexOf(p) < 0 && feasible(g, t.concat(p)); });
  }
  function validPrefix(g, t) {
    if (!Array.isArray(t) || t.length > g.n) return false;
    for (var i = 0; i < t.length; i++) {
      if (!isCell(t[i]) || t.indexOf(t[i]) !== i || g.def.cands(g, t.slice(0, i)).indexOf(t[i]) < 0) return false;
    }
    return true;
  }
  function targets(m, id, chosen) {
    var g = open(m, id), t = chosen === undefined || chosen === null ? [] : chosen;
    if (g.reason || !validPrefix(g, t) || t.length >= g.n) return [];
    return g.def.cands(g, t).filter(function (p) { return t.indexOf(p) < 0 && feasible(g, t.concat(p)); })
      .sort(function (a, b) { return a - b; });
  }
  function canUse(m, id) {
    var g = open(m, id);
    if (g.reason) return { ok: false, reason: g.reason, left: g.left };
    return feasible(g, []) ? { ok: true, reason: '', left: g.left } : { ok: false, reason: '지금은 쓸 수 있는 대상이 없어요', left: g.left };
  }

  function endTurn(r, ev) {
    var c = r.turn, foe = 3 - c;
    r.seals = r.seals.filter(function (s) { return r.board[s.p] === 0; });
    if (r.over) return;
    if (r.board.indexOf(0) < 0) {
      r.over = true; r.winner = 3;
      ev.push({ type: 'draw', p: -1 });
      return;
    }
    // 봉인은 막힌 쪽이 턴을 마칠 때 1씩 준다. 방금 c가 건 봉인은 그대로.
    r.seals = r.seals.filter(function (s) { return s.by === c || --s.left > 0; });
    r.turn = foe;
    for (var p = 0; p < SZ; p++) if (!r.board[p] && !sealed(r, p, foe)) return;
    r.seals = r.seals.filter(function (s) { return s.by === foe; }); // 둘 곳이 봉인뿐이면 풀어 준다
  }
  function apply(m, action) {
    function no(msg) { return { ok: false, error: msg, match: m, events: [] }; }
    if (!validMatch(m)) return no('대국 상태가 올바르지 않아요');
    if (!action || typeof action !== 'object') return no('알 수 없는 행동이에요');
    if (m.over) return no('이미 끝난 대국이에요');
    var c = m.turn, r, ev = [];
    if (action.t === 'timeout') { // 차례인 쪽이 제한 시간을 넘겨 진다
      r = copy(m);
      r.over = true; r.winner = 3 - c;
      return { ok: true, match: r, events: [{ type: 'timeout', p: -1, color: c }] };
    }
    if (action.t === 'place') {
      var p = action.p;
      if (!isCell(p)) return no('판 밖의 칸이에요');
      if (m.board[p]) return no('이미 돌이 있어요');
      if (sealed(m, p, c)) return no('봉인된 칸이에요');
      r = copy(m);
      r.board[p] = c; r.lastCell = p; r.n++;
      ev.push({ type: 'place', p: p, color: c });
      var win = line5(r.board, p);
      if (win) {
        r.over = true; r.winner = c; r.winCells = win;
        ev.push({ type: 'win', p: p, color: c });
      }
      endTurn(r, ev);
      return { ok: true, match: r, events: ev };
    }
    if (action.t === 'skill') {
      var id = action.skill, g = open(m, id), t = action.targets === undefined ? [] : action.targets;
      if (g.reason) return no(g.reason);
      if (!validPrefix(g, t) || t.length !== g.n) return no('고를 수 없는 대상이에요');
      var j = judge(g, t);
      if (!j) return no('이 대상에는 쓸 수 없어요 (5목이나 이 스킬로 금지된 모양이 돼요)');
      r = copy(m);
      r.n++;
      r.used[c][id] = (has(r.used[c], id) ? r.used[c][id] : 0) + 1;
      if (g.def.free) return { ok: true, match: r, events: [{ type: 'reveal', p: -1, color: c }] };
      j.fx.set.forEach(function (s) { r.board[s[0]] = s[1]; });
      ev = j.fx.ev;
      j.seals.forEach(function (s) {
        r.seals = r.seals.filter(function (x) { return x.p !== s[0] || x.by !== c; });
        r.seals.push({ p: s[0], by: c, left: s[1] });
        ev.push({ type: 'seal', p: s[0], color: c });
      });
      r.lastCell = t[t.length - 1];
      endTurn(r, ev);
      return { ok: true, match: r, events: ev };
    }
    return no('알 수 없는 행동이에요');
  }
  function replay(opts, actions) {
    var m = create(opts);
    if (!Array.isArray(actions)) return { ok: false, match: m };
    for (var i = 0; i < actions.length; i++) {
      var r = apply(m, actions[i]);
      if (!r.ok) return { ok: false, match: m };
      m = r.match;
    }
    return { ok: true, match: m };
  }

  var Skills = { tree: tree, resolve: resolve, cleanLoadout: cleanLoadout };
  var Match = { create: create, apply: apply, replay: replay, canUse: canUse, targets: targets };
  root.Skills = Skills;
  root.Match = Match;
  // 계약: require 결과는 Skills. Match는 Skills.Match로도 얻을 수 있다.
  Skills.Match = Match;
  if (typeof module !== 'undefined') module.exports = Skills;
})(typeof window !== 'undefined' ? window : globalThis);
