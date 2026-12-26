'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const test = isMainThread ? require('node:test') : () => {}; // 퍼즈 워커에서는 다른 테스트를 돌리지 않는다
const Skills = require('../js/skills.js');
const Match = globalThis.Match;

const IDS = ['pinocchio', 'redhood', 'robin', 'alice', 'hong', 'sherlock', 'dracula', 'medusa', 'franken', 'wukong', 'arthur', 'thor'];
const BASE = { pinocchio: 'step', redhood: 'seal', robin: 'shot', alice: 'swap', hong: 'clone', sherlock: 'reveal', dracula: 'convert', medusa: 'petrify', franken: 'push', wukong: 'double', arthur: 'slash', thor: 'smash' };
const at = (x, y) => y * 15 + x;
const all = id => Skills.tree(id).map(n => n.id);
const lo = (id, nodes = []) => ({ id, skin: 'base', nodes });
// 구석에 서로 떨어진 중립돌을 깔아 "돌 6개" 조건만 채운다
const FILL = [[0, 14], [2, 14], [4, 14], [10, 14], [12, 14], [14, 14]].map(c => at(...c));
function pos(id, nodes, black, white, o = {}) {
  const m = Match.create({ loadouts: { 1: lo(id, nodes), 2: o.foe || null }, skillsOn: true });
  if (!o.nofill) FILL.forEach(p => { m.board[p] = 3; });
  black.forEach(c => { m.board[at(...c)] = 1; });
  white.forEach(c => { m.board[at(...c)] = 2; });
  (o.neutral || []).forEach(c => { m.board[at(...c)] = 3; });
  return m;
}
const use = (m, skill, ...cells) => Match.apply(m, { t: 'skill', skill, targets: cells.map(c => at(...c)) });
const place = (m, x, y) => Match.apply(m, { t: 'place', p: at(x, y) });
const must = r => { assert.equal(r.ok, true, r.error); return r.match; };
const bad = r => { assert.equal(r.ok, false); assert.equal(typeof r.error, 'string'); return r; };
const V = (m, x, y) => m.board[at(x, y)];
const T = (m, id, ...ch) => Match.targets(m, id, ch.map(c => at(...c)));
function anyFive(b) {
  for (let p = 0; p < 225; p++) if (b[p] === 1 || b[p] === 2) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    let n = 0, x = p % 15, y = (p / 15) | 0;
    while (x >= 0 && x < 15 && y >= 0 && y < 15 && b[y * 15 + x] === b[p]) { n++; x += dx; y += dy; }
    if (n >= 5) return true;
  }
  return false;
}
// 제한 규칙의 독립 판정: 빈칸마다 실제로 한 수 더 놓아 본다
function limited(b, cells, c) {
  const lines = new Set(), get = (x, y) => (x >= 0 && x < 15 && y >= 0 && y < 15 ? b[y * 15 + x] : -1);
  for (let q = 0; q < 225; q++) if (!b[q]) {
    const x = q % 15, y = (q / 15) | 0;
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      let lo = 0, hi = 0;
      while (get(x + dx * (lo - 1), y + dy * (lo - 1)) === c) lo--;
      while (get(x + dx * (hi + 1), y + dy * (hi + 1)) === c) hi++;
      let hit = false;
      for (let i = lo; i <= hi; i++) if (i && cells.includes((y + dy * i) * 15 + x + dx * i)) hit = true;
      if (!hit) continue;
      if (hi - lo + 1 >= 5) return true;
      if (hi - lo + 1 === 4 && get(x + dx * (lo - 1), y + dy * (lo - 1)) === 0 && get(x + dx * (hi + 1), y + dy * (hi + 1)) === 0) lines.add([dx, dy, x * dy - y * dx].join());
    }
  }
  return lines.size > 1;
}
function without(id, node) { // node와 그것을 선행으로 쓰는 노드를 뺀 전체 강화
  let ns = Skills.tree(id).filter(n => n.id !== node);
  return Skills.cleanLoadout(lo(id, ns.map(n => n.id))).nodes;
}

// ---------- 일반 규칙 ----------
test('승리: 4방향, 6목, 백 승리', () => {
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    let m = pos('robin', [], [0, 1, 3, 4].map(i => [5 + dx * i, 7 + dy * i]), []);
    const r = place(m, 5 + dx * 2, 7 + dy * 2);
    assert.equal(r.match.winner, 1); assert.equal(r.match.over, true); assert.equal(r.match.winCells.length, 5);
    assert.equal(r.events.at(-1).type, 'win');
    bad(place(r.match, 0, 0));
  }
  const six = place(pos('robin', [], [[3, 3], [4, 3], [5, 3], [7, 3], [8, 3]], []), 6, 3).match;
  assert.equal(six.winner, 1); assert.equal(six.winCells.length, 6);
  const w = pos('robin', [], [], [[3, 3], [4, 3], [5, 3], [6, 3]]); w.turn = 2;
  assert.equal(place(w, 7, 3).match.winner, 2);
  assert.equal(place(pos('robin', [], [[13, 3], [14, 3], [0, 4], [1, 4]], []), 2, 4).match.over, false, '줄바꿈으로 이어지면 안 됨');
});
test('3-3, 4-4 허용', () => {
  assert.equal(must(place(pos('robin', [], [[6, 7], [8, 7], [7, 6], [7, 8]], []), 7, 7)).turn, 2);
  assert.equal(must(place(pos('robin', [], [[4, 7], [5, 7], [6, 7], [7, 4], [7, 5], [7, 6]], []), 7, 7)).over, false);
});
test('무승부: 판이 다 차면 winner 3', () => {
  const m = Match.create({ skillsOn: false });
  for (let p = 0; p < 225; p++) m.board[p] = ((p % 15) + 2 * ((p / 15) | 0)) % 4 < 2 ? 1 : 2;
  assert.equal(anyFive(m.board), false);
  m.board[0] = 0;
  const r = place(m, 0, 0);
  assert.equal(r.match.winner, 3); assert.equal(r.match.over, true); assert.equal(r.events.at(-1).type, 'draw');
});

// ---------- 트리, 로드아웃 ----------
test('트리: 7개, 비용, 배치, 선행', () => {
  for (const id of IDS) {
    const t = Skills.tree(id), ids = t.map(n => n.id), sum = t.reduce((s, n) => s + n.cost, 0);
    assert.equal(t.length, 7); assert.equal(new Set(ids).size, 7);
    assert.equal(new Set(t.map(n => n.x + ',' + n.y)).size, 7);
    assert.ok(sum >= 14 && sum <= 16, id + sum);
    assert.deepEqual(['upgrade', 'skill', 'skin'].map(k => t.filter(n => n.type === k).length), [4, 1, 2]);
    assert.deepEqual(t.filter(n => n.skin).map(n => n.skin), ['skin1', 'skin2']);
    for (const n of t) {
      assert.ok(n.cost >= 1 && n.cost <= 4 && n.x >= 0 && n.x <= 4 && n.y >= 0 && n.y <= 4 && n.name && n.desc && n.icon);
      n.req.forEach(r => assert.ok(ids.includes(r)));
    }
    const base = Skills.resolve(lo(id)), full = Skills.resolve(lo(id, ids));
    assert.equal(base.length, 1); assert.equal(base[0].id, BASE[id]); assert.equal(base[0].uses, 1); assert.equal(base[0].minMoves, 6);
    assert.equal(full.length, 2);
    full.forEach(s => { assert.equal(s.endsTurn, s.id !== 'reveal'); assert.ok(!/undefined|NaN/.test(JSON.stringify(s))); });
    // 강화 노드마다 표시되는 스킬 정보가 달라진다
    for (const n of t.filter(n => n.type === 'upgrade')) {
      assert.notDeepEqual(Skills.resolve(lo(id, without(id, n.id))), full, id + n.id);
    }
  }
  const names = IDS.flatMap(id => Skills.resolve(lo(id, all(id))).map(s => s.name));
  assert.equal(new Set(names).size, 24);
  Skills.tree('thor')[1].req.push('x');
  assert.ok(!Skills.tree('thor')[1].req.includes('x'), '원본 트리가 노출되면 안 됨');
});
test('cleanLoadout: 검증', () => {
  for (const v of [null, undefined, 1, 'thor', [], {}, { id: '__proto__' }, { id: 'constructor' }, { id: ['thor'] }]) assert.equal(Skills.cleanLoadout(v), null);
  assert.deepEqual(Skills.cleanLoadout({ id: 'thor', skin: '__proto__', nodes: ['smash2', '__proto__', 5, null] }), { id: 'thor', skin: 'base', nodes: [] });
  assert.deepEqual(Skills.cleanLoadout({ id: 'thor', skin: 'skin2', nodes: ['smash2', 'smash1', 'smash1', 'final'], x: 1 }), { id: 'thor', skin: 'skin2', nodes: ['smash1', 'smash2'] });
  assert.deepEqual(Skills.cleanLoadout({ id: 'thor', nodes: 'smash1' }).nodes, []);
  assert.deepEqual(Skills.cleanLoadout(JSON.parse(JSON.stringify(Skills.cleanLoadout(lo('hong', all('hong')))))).nodes, all('hong'));
  assert.deepEqual(Skills.tree('__proto__'), []); assert.deepEqual(Skills.resolve(null), []);
});

// ---------- 사용 조건 ----------
test('사용 조건: 돌 6개, 횟수, 클래식, 미보유, 대상 없음', () => {
  const few = pos('robin', [], [[1, 1], [3, 1]], [[1, 3], [3, 3], [5, 3]], { nofill: true });
  assert.equal(Match.canUse(few, 'shot').ok, false); bad(use(few, 'shot', [1, 3])); assert.deepEqual(T(few, 'shot'), []);
  few.board[at(9, 9)] = 1;
  assert.deepEqual(Match.canUse(few, 'shot'), { ok: true, reason: '', left: 1 });
  let m = must(use(few, 'shot', [1, 3]));
  assert.equal(m.used[1].shot, 1); assert.equal(m.turn, 2);
  m = must(place(m, 12, 12));
  assert.equal(Match.canUse(m, 'shot').left, 0); bad(use(m, 'shot', [3, 3]));
  assert.equal(Match.canUse(m, 'smash').ok, false);
  const classic = pos('robin', [], [], [[1, 1]]); classic.skillsOn = false;
  assert.equal(Match.canUse(classic, 'shot').ok, false); bad(use(classic, 'shot', [1, 1]));
  const none = Match.canUse(pos('robin', [], [[1, 1]], []), 'shot');
  assert.equal(none.ok, false); assert.ok(none.reason);
});
test('강화: 사용 횟수와 시작 시점이 설명과 일치', () => {
  for (const id of IDS) for (const n of Skills.tree(id).filter(n => n.type === 'upgrade')) {
    // 선행 노드만 찍은 상태(a)와 거기에 이 노드를 더한 상태(b)
    const need = new Set(), walk = k => Skills.tree(id).find(x => x.id === k).req.forEach(q => { need.add(q); walk(q); });
    walk(n.id);
    const a = Skills.resolve(lo(id, [...need])), b = Skills.resolve(lo(id, [...need, n.id]));
    let hit;
    if ((hit = /사용 횟수 (\d)회 → (\d)회/.exec(n.desc))) assert.ok(b.some((s, i) => a[i] && a[i].uses === +hit[1] && s.uses === +hit[2] && n.desc.startsWith(s.name)), n.desc);
    else assert.deepEqual(a.map(s => s.uses), b.slice(0, a.length).map(s => s.uses));
    if ((hit = /돌 (\d)개 → (\d)개/.exec(n.desc)) && n.desc.includes('시점')) {
      assert.equal(a[0].minMoves, +hit[1]); assert.equal(b[0].minMoves, +hit[2]);
    }
  }
  const four = pos('robin', ['shot1'], [[1, 1], [3, 1]], [[1, 3], [3, 3]], { nofill: true });
  assert.equal(Match.canUse(four, 'shot').ok, true);
  four.board[at(1, 1)] = 0;
  assert.equal(Match.canUse(four, 'shot').ok, false);
  let m = pos('robin', ['shot1', 'shot2'], [], [[1, 1], [3, 1], [5, 1]]);
  m = must(use(m, 'shot', [1, 1])); m = must(place(m, 9, 9)); assert.equal(Match.canUse(m, 'shot').left, 1);
  m = must(use(m, 'shot', [3, 1])); m = must(place(m, 11, 9)); bad(use(m, 'shot', [5, 1]));
});

// ---------- 스킬별 ----------
test('나무 걸음', () => {
  let m = pos('pinocchio', [], [[5, 5]], []);
  const r = use(m, 'step', [5, 5], [6, 6]);
  assert.equal(V(r.match, 5, 5), 0); assert.equal(V(r.match, 6, 6), 1); assert.deepEqual(r.match.seals, []);
  assert.deepEqual(r.events, [{ type: 'move', from: at(5, 5), p: at(6, 6), color: 1 }]);
  bad(use(m, 'step', [5, 5], [7, 7]));
  must(use(pos('pinocchio', ['step1'], [[5, 5]], []), 'step', [5, 5], [7, 6]));
  m = must(use(pos('pinocchio', all('pinocchio'), [[5, 5]], []), 'step', [5, 5], [7, 6]));
  assert.deepEqual(m.seals, [{ p: at(5, 5), by: 1, left: 1 }]); bad(place(m, 5, 5));
  m = must(place(m, 9, 9)); assert.deepEqual(m.seals, []);
  // 떠난 자리가 내 5목 완성 칸이면 봉인하지 않는다
  m = must(use(pos('pinocchio', all('pinocchio'), [[4, 5], [5, 5], [7, 5], [6, 5]], []), 'step', [6, 5], [8, 5]));
  assert.deepEqual(m.seals, []);
});
test('늑대다!: 봉인 만료 2턴/3턴, 상대만 막음', () => {
  for (const [nodes, turns] of [[[], 2], [['seal1'], 3]]) {
    let m = must(use(pos('redhood', nodes, [], []), 'seal', [7, 7]));
    for (let i = 0; i < turns; i++) {
      bad(place(m, 7, 7));
      m = must(place(m, i * 2, 0)); m = must(place(m, i * 2, 2));
    }
    must(place(m, 7, 7));
  }
  let m = must(use(pos('redhood', [], [], []), 'seal', [7, 7]));
  m = must(place(m, 0, 0)); m = must(place(m, 7, 7)); assert.deepEqual(m.seals, []);
  bad(use(pos('redhood', [], [[3, 3], [4, 3], [5, 3], [6, 3]], [[2, 3]]), 'seal', [7, 3]));
  m = must(use(pos('redhood', all('redhood'), [], []), 'seal', [7, 7]));
  assert.deepEqual(m.seals.map(s => s.left).sort(), [1, 1, 1, 1, 3]);
  m = must(place(m, 0, 0)); assert.deepEqual(m.seals, [{ p: at(7, 7), by: 1, left: 2 }]);
});
test('봉인된 칸은 상대의 스킬로도 채울 수 없고, 근두운 강화만 예외', () => {
  const sealAt = (m, x, y) => { m.seals.push({ p: at(x, y), by: 2, left: 2 }); return m; };
  bad(use(sealAt(pos('hong', [], [], []), 7, 7), 'clone', [7, 7]));
  bad(use(sealAt(pos('pinocchio', [], [[6, 7]], []), 7, 7), 'step', [6, 7], [7, 7]));
  bad(use(sealAt(pos('wukong', [], [], []), 7, 7), 'double', [7, 7], [2, 2]));
  const m = must(use(sealAt(pos('wukong', ['double1', 'double2'], [], []), 7, 7), 'double', [7, 7], [2, 2]));
  assert.deepEqual(m.seals, []);
});
test('둘 곳이 봉인뿐인 상태는 생기지 않는다', () => {
  const m = pos('redhood', [], [], []);
  for (let p = 0; p < 225; p++) m.board[p] = 3;
  m.board[0] = 0;
  assert.equal(Match.canUse(m, 'seal').ok, false);
  m.board[5] = 0; m.board[9] = 0;
  let r = must(use(m, 'seal', [0, 0]));
  r = must(place(r, 5, 0)); r = must(place(r, 9, 0)); // 백에게 남은 칸은 봉인된 0뿐
  assert.deepEqual(r.seals, []); assert.equal(place(r, 0, 0).match.winner, 3);
});
test('명중 / 거울 나라 / 분신술 / 추리', () => {
  let m = pos('robin', [], [[5, 5]], [[6, 5]]);
  assert.equal(V(must(use(m, 'shot', [6, 5])), 6, 5), 0); bad(use(m, 'shot', [5, 5])); bad(use(m, 'shot', [0, 14]));
  m = pos('alice', [], [[5, 5]], [[6, 5], [7, 7]]);
  const s = must(use(m, 'swap', [5, 5], [6, 5])); assert.deepEqual([V(s, 5, 5), V(s, 6, 5)], [2, 1]);
  bad(use(m, 'swap', [5, 5], [7, 7])); m.loadouts[1].nodes = ['swap1']; must(use(m, 'swap', [5, 5], [7, 7]));
  assert.equal(V(must(use(pos('hong', [], [], []), 'clone', [7, 7])), 7, 7), 3);
  bad(use(pos('hong', [], [], []), 'clone', [7, 7], [8, 8]));
  const c = must(use(pos('hong', ['clone1'], [], []), 'clone', [7, 7], [8, 8])); assert.equal(V(c, 8, 8), 3);
  m = pos('sherlock', [], [], []);
  const r = Match.apply(m, { t: 'skill', skill: 'reveal', targets: [] });
  assert.equal(r.match.turn, 1); assert.equal(r.match.n, 1); assert.deepEqual(r.match.board, m.board); assert.equal(r.events[0].type, 'reveal');
  assert.equal(Match.canUse(r.match, 'reveal').ok, false); assert.deepEqual(T(m, 'reveal'), []);
});
test('흡혈 / 석화 / 괴력', () => {
  let m = pos('dracula', [], [[5, 5], [5, 6], [9, 9]], [[6, 5], [10, 9]]);
  assert.deepEqual(T(m, 'convert'), [at(6, 5)]); assert.equal(V(must(use(m, 'convert', [6, 5])), 6, 5), 1); bad(use(m, 'convert', [10, 9]));
  m.loadouts[1].nodes = ['convert1']; must(use(m, 'convert', [10, 9]));
  assert.equal(V(must(use(pos('medusa', [], [], [[6, 5]]), 'petrify', [6, 5])), 6, 5), 3);
  m = pos('franken', [], [[6, 4]], [[6, 5]]);
  const r = must(use(m, 'push', [6, 5], [7, 6])); assert.deepEqual([V(r, 6, 5), V(r, 7, 6)], [0, 2]);
  bad(use(m, 'push', [6, 5], [6, 4])); bad(use(m, 'push', [6, 5], [8, 5]));
  m.loadouts[1].nodes = ['push1']; must(use(m, 'push', [6, 5], [8, 5])); bad(use(m, 'push', [6, 5], [8, 6]));
  m.board[at(7, 5)] = 1; bad(use(m, 'push', [6, 5], [8, 5]));
});
test('근두운 / 엑스칼리버 / 묠니르', () => {
  let m = pos('wukong', [], [], []);
  const d = use(m, 'double', [5, 5], [8, 5]); assert.equal(d.events.length, 2); assert.equal(d.match.turn, 2);
  bad(use(m, 'double', [5, 5], [7, 7])); m.loadouts[1].nodes = ['double1']; must(use(m, 'double', [5, 5], [7, 7])); bad(use(m, 'double', [5, 5], [6, 5]));
  m = pos('arthur', [], [[6, 5]], [[5, 5], [7, 5], [8, 5], [6, 6]]);
  let r = must(use(m, 'slash', [6, 5])); assert.deepEqual([5, 6, 7, 8].map(x => V(r, x, 5)), [0, 1, 0, 2]); assert.equal(V(r, 6, 6), 2);
  bad(use(m, 'slash', [2, 2]));
  r = must(use(pos('arthur', ['slash1', 'slash2'], [[6, 5]], [[4, 5], [5, 5], [7, 5], [8, 5]]), 'slash', [6, 5]));
  assert.deepEqual([4, 5, 7, 8].map(x => V(r, x, 5)), [0, 0, 0, 2]);
  m = pos('thor', [], [[5, 5], [4, 4]], [[6, 6], [7, 5]], { neutral: [[4, 6]] });
  r = must(use(m, 'smash', [5, 5])); assert.deepEqual([V(r, 5, 5), V(r, 4, 4), V(r, 6, 6), V(r, 4, 6), V(r, 7, 5)], [0, 0, 0, 0, 2]);
  bad(use(m, 'smash', [10, 5]));
  m.loadouts[1].nodes = ['smash1', 'smash2']; r = must(use(m, 'smash', [5, 5])); assert.deepEqual([V(r, 5, 5), V(r, 4, 4)], [1, 0]);
});
test('꼭두각시 줄 / 심부름 바구니 / 의적의 나눔 / 토끼 굴', () => {
  let m = pos('pinocchio', ['step1', 'strings'], [[3, 3]], [[6, 3], [3, 8], [4, 4]]);
  let r = must(use(m, 'strings', [3, 3], [6, 3])); assert.deepEqual([V(r, 4, 3), V(r, 6, 3)], [2, 0]);
  bad(use(m, 'strings', [3, 3], [4, 4])); bad(use(m, 'strings', [3, 3], [3, 8]));
  m.loadouts[1].nodes = ['step1', 'strings', 'strings1']; assert.equal(V(must(use(m, 'strings', [3, 3], [3, 8])), 3, 4), 2);
  m = pos('redhood', ['seal1', 'basket'], [[3, 3], [4, 3], [5, 3]], [[2, 3]]);
  r = must(use(m, 'basket', [7, 7], [8, 8])); assert.equal(V(r, 7, 7), 1); bad(place(r, 8, 8)); assert.equal(must(place(r, 0, 0)).seals.length, 0);
  bad(use(m, 'basket', [6, 3], [7, 3])); bad(use(m, 'basket', [7, 7], [9, 7]));
  m.loadouts[1].nodes = ['seal1', 'basket', 'basket1']; must(use(m, 'basket', [7, 7], [9, 7]));
  m = pos('robin', ['shot1', 'share'], [[9, 9]], [[3, 3], [4, 3], [5, 3]]);
  assert.deepEqual(T(m, 'share'), [at(4, 3)]);
  r = must(use(m, 'share', [4, 3], [7, 7])); assert.deepEqual([V(r, 4, 3), V(r, 7, 7)], [0, 1]);
  bad(use(m, 'share', [4, 3], [8, 8])); bad(use(m, 'share', [3, 3], [7, 7])); bad(use(m, 'share', [4, 3], [4, 3]));
  m.loadouts[1].nodes = all('robin'); must(use(m, 'share', [3, 3], [8, 8]));
  m = pos('alice', ['swap1', 'rabbit'], [], [[3, 2], [7, 7]]);
  assert.deepEqual(T(m, 'rabbit'), [at(3, 2)]); assert.equal(V(must(use(m, 'rabbit', [3, 2], [11, 12])), 11, 12), 2);
  bad(use(m, 'rabbit', [3, 2], [11, 2])); m.loadouts[1].nodes.push('rabbit1');
  assert.deepEqual(T(m, 'rabbit', [3, 2]), [at(11, 2), at(3, 12), at(11, 12)]);
});
test('회오리 도술 / 라이헨바흐 폭포 / 밤안개 / 페가수스', () => {
  let m = pos('hong', ['clone1', 'whirl'], [[4, 4]], [[6, 5]]);
  let r = must(use(m, 'whirl', [5, 5])); assert.deepEqual([V(r, 5, 4), V(r, 6, 6), V(r, 4, 4), V(r, 6, 5)], [1, 2, 0, 0]);
  bad(use(m, 'whirl', [0, 5])); bad(use(m, 'whirl', [10, 5]));
  m.board[at(5, 5)] = 2; bad(use(m, 'whirl', [5, 5])); m.loadouts[1].nodes.push('whirl1'); must(use(m, 'whirl', [5, 5]));
  m = pos('sherlock', ['reveal1', 'falls'], [[3, 3]], [[4, 3], [5, 3], [6, 3]]);
  r = must(use(m, 'falls', [3, 3], [4, 3])); assert.deepEqual([3, 4, 5, 6].map(x => V(r, x, 3)), [0, 0, 0, 2]);
  m.loadouts[1].nodes.push('falls1'); r = must(use(m, 'falls', [3, 3], [4, 3])); assert.deepEqual([3, 6].map(x => V(r, x, 3)), [0, 0]);
  m.loadouts[1].nodes = all('sherlock'); r = must(use(m, 'falls', [3, 3], [4, 3])); assert.deepEqual([3, 6].map(x => V(r, x, 3)), [1, 0]);
  m = pos('dracula', ['convert1', 'mist'], [[6, 7]], []);
  r = must(use(m, 'mist', [7, 7])); assert.equal(r.seals.length, 8); bad(place(r, 8, 8)); r = must(place(r, 9, 7)); assert.equal(r.seals.length, 0);
  m.loadouts[1].nodes = all('dracula'); assert.equal(must(use(m, 'mist', [7, 7])).seals.length, 24);
  r = must(use(pos('dracula', ['convert1', 'mist'], [[3, 3], [4, 3], [5, 3], [6, 3]], []), 'mist', [7, 3]));
  assert.ok(!r.seals.some(s => s.p === at(7, 3))); assert.equal(r.seals.length, 7);
  m = pos('medusa', ['petrify1', 'pegasus'], [[5, 5]], [[6, 7], [6, 8]]);
  r = must(use(m, 'pegasus', [5, 5], [6, 7])); assert.deepEqual([V(r, 5, 5), V(r, 6, 7)], [0, 1]); bad(use(m, 'pegasus', [5, 5], [6, 8]));
  m.loadouts[1].nodes.push('pegasus1'); must(use(m, 'pegasus', [5, 5], [6, 8]));
  m.loadouts[1].nodes = all('medusa'); assert.equal(V(must(use(m, 'pegasus', [5, 5], [6, 7])), 5, 5), 3);
});
test('고독한 포효 / 여의봉 / 기사단 행진 / 염소 전차', () => {
  let m = pos('franken', ['push1', 'roar'], [[1, 5]], [[0, 5], [2, 5], [2, 6]]);
  let r = must(use(m, 'roar', [1, 5])); assert.deepEqual([V(r, 0, 5), V(r, 3, 5), V(r, 3, 7)], [2, 2, 2]);
  m.loadouts[1].nodes.push('roar1'); r = must(use(m, 'roar', [1, 5])); assert.deepEqual([V(r, 4, 5), V(r, 4, 8)], [2, 2]);
  m.loadouts[1].nodes = all('franken'); assert.equal(V(must(use(m, 'roar', [1, 5])), 0, 5), 0);
  bad(use(pos('franken', ['push1', 'roar'], [[0, 5]], []), 'roar', [0, 5]));
  m = pos('wukong', ['double1', 'staff'], [[3, 3], [3, 6]], [[4, 3], [5, 3], [4, 6], [5, 6], [6, 6]]);
  r = must(use(m, 'staff', [3, 3], [4, 3])); assert.deepEqual([3, 4, 5, 6].map(x => V(r, x, 3)), [1, 1, 2, 2]);
  bad(use(m, 'staff', [3, 6], [4, 6])); m.loadouts[1].nodes.push('staff1'); must(use(m, 'staff', [3, 6], [4, 6]));
  m.board[at(6, 3)] = 3; bad(use(m, 'staff', [3, 3], [4, 3]));
  m.loadouts[1].nodes = all('wukong'); r = must(use(m, 'staff', [3, 3], [4, 3])); assert.deepEqual([3, 4, 5, 6].map(x => V(r, x, 3)), [1, 1, 2, 3]);
  m = pos('arthur', ['slash1', 'march'], [[3, 3], [4, 3], [8, 3], [9, 3], [10, 3]], []);
  r = must(use(m, 'march', [4, 3], [4, 4])); assert.deepEqual([V(r, 3, 3), V(r, 4, 3), V(r, 3, 4), V(r, 4, 4)], [0, 0, 1, 1]);
  bad(use(m, 'march', [8, 3], [8, 4])); bad(use(m, 'march', [4, 3], [5, 4]));
  m.loadouts[1].nodes.push('march1'); must(use(m, 'march', [8, 3], [8, 4]));
  m.loadouts[1].nodes = all('arthur'); r = must(use(m, 'march', [4, 3], [5, 4])); assert.deepEqual([V(r, 4, 4), V(r, 5, 4)], [1, 1]);
  m.board[at(3, 4)] = 3; assert.ok(!T(m, 'march', [4, 3]).includes(at(4, 4)));
  m = pos('thor', ['smash1', 'chariot'], [[3, 3], [3, 6]], [[4, 3], [4, 6], [5, 6]]);
  r = must(use(m, 'chariot', [3, 3], [5, 3])); assert.deepEqual([3, 4, 5].map(x => V(r, x, 3)), [0, 0, 1]);
  bad(use(m, 'chariot', [3, 6], [6, 6])); m.loadouts[1].nodes.push('chariot1'); must(use(m, 'chariot', [3, 6], [6, 6]));
});

// ---------- 5목 금지 ----------
test('스킬로 5목 금지: 내 돌과 상대 돌 모두', () => {
  const X = [[3, 3], [4, 3], [5, 3], [6, 3]];
  const no = (m, id, ...t) => { bad(use(m, id, ...t)); assert.ok(!T(m, id, ...t.slice(0, -1)).includes(at(...t.at(-1))), id); };
  no(pos('pinocchio', [], [...X, [7, 4]], []), 'step', [7, 4], [7, 3]);
  no(pos('alice', [], [...X, [7, 4]], [[7, 3]]), 'swap', [7, 4], [7, 3]);
  no(pos('alice', [], [[7, 3]], [...X, [7, 4]]), 'swap', [7, 3], [7, 4]);
  no(pos('dracula', [], [...X, [7, 4]], [[7, 3]]), 'convert', [7, 3]);
  no(pos('franken', [], [], [...X, [7, 4]]), 'push', [7, 4], [7, 3]);
  no(pos('wukong', [], X, []), 'double', [7, 3]);
  no(pos('wukong', [], [[3, 3], [4, 3], [6, 3]], []), 'double', [2, 3], [5, 3]); // 두 돌이 합쳐져 5목
  no(pos('pinocchio', ['step1', 'strings'], [[8, 4]], [...X, [6, 2]]), 'strings', [8, 4], [6, 2]);
  no(pos('redhood', ['seal1', 'basket'], X, []), 'basket', [7, 3]);
  no(pos('robin', ['shot1', 'share'], [[3, 3], [4, 3], [6, 3], [7, 3]], [[9, 9], [10, 9], [11, 9]]), 'share', [10, 9], [5, 3]);
  no(pos('alice', ['swap1', 'rabbit'], [], [...X, [7, 11]]), 'rabbit', [7, 11], [7, 3]);
  no(pos('hong', ['clone1', 'whirl'], [], [...X, [7, 4]]), 'whirl', [8, 3]);
  no(pos('medusa', ['petrify1', 'pegasus'], [...X, [8, 5]], [[7, 3]]), 'pegasus', [8, 5], [7, 3]);
  no(pos('franken', ['push1', 'roar'], [[9, 3]], [...X, [8, 3]]), 'roar', [9, 3]);
  no(pos('wukong', ['double1', 'staff'], [...X], [[7, 3]]), 'staff', [6, 3], [7, 3]);
  no(pos('arthur', ['slash1', 'march'], [[3, 3], [4, 3], [5, 3], [6, 4], [7, 4]], []), 'march', [6, 4], [6, 3]);
  no(pos('thor', ['smash1', 'chariot'], [...X, [9, 3]], [[8, 3]]), 'chariot', [9, 3], [7, 3]);
});

test('근두운 제한: 재현했던 필승 수순과 4목/열린 3 두 줄 금지, 모든 강화 단계', () => {
  for (const nodes of [[], ['double1'], ['double1', 'double2'], all('wukong')]) {
    const start = [[7, 7], [7, 6], [8, 7], [8, 6], [2, 2], [9, 5]].map(c => ({ t: 'place', p: at(...c) }));
    let r = Match.replay({ loadouts: { 1: lo('wukong', nodes) }, skillsOn: true }, start);
    assert.equal(r.ok, true);
    const no = (m, a, b) => { bad(use(m, 'double', a, b)); bad(use(m, 'double', b, a)); assert.ok(!T(m, 'double', a).includes(at(...b))); };
    no(r.match, [6, 7], [9, 7]); // 열린 2 -> 열린 4
    no(r.match, [6, 7], [10, 7]); // 띈 4
    must(use(r.match, 'double', [6, 7], [12, 12]));
  }
});
test('제한 경계: 막힌 4, 띈 4 금지 / 열린 3 하나, 막힌 3 둘은 허용', () => {
  const W = (b, w = []) => pos('wukong', all('wukong'), b, w);
  bad(use(W([[4, 7], [5, 7]], [[3, 7]]), 'double', [6, 7], [8, 7])); // 막힌 띈 4
  bad(use(W([[4, 7], [5, 7], [6, 7]]), 'double', [7, 7], [12, 2]));  // 한 돌만으로 만든 4
  must(use(W([[4, 7], [5, 7]], [[3, 7], [8, 7]]), 'double', [6, 7], [12, 2])); // 5목이 될 수 없는 3
  must(use(W([[6, 7], [7, 7]]), 'double', [8, 7], [2, 2]));          // 열린 3 하나
  bad(use(W([[6, 7], [7, 7], [3, 2], [3, 3]]), 'double', [8, 7], [3, 4])); // 서로 다른 줄의 열린 3 둘
  bad(use(W([[6, 7], [7, 7], [8, 5], [8, 6]]), 'double', [8, 7], [12, 11])); // 한 돌로 3-3
  must(use(W([[6, 7], [7, 7], [3, 2], [3, 3]], [[5, 7], [3, 1]]), 'double', [8, 7], [3, 4])); // 막힌 3 둘
});
test('근두운 판정이 독립 판정과 양방향으로 일치', () => {
  const r = rng(77); let yes = 0, no = 0;
  for (let i = 0; i < 60; i++) {
    const m = pos('wukong', all('wukong'), [], []);
    for (let k = 0; k < 26; k++) m.board[at(3 + Math.floor(r() * 8), 3 + Math.floor(r() * 8))] = k % 5 < 3 ? 1 : k % 5 === 3 ? 2 : 3;
    if (anyFive(m.board)) continue;
    for (let k = 0; k < 150; k++) {
      const a = at(2 + Math.floor(r() * 10), 2 + Math.floor(r() * 10)), b = at(2 + Math.floor(r() * 10), 2 + Math.floor(r() * 10));
      if (m.board[a] || m.board[b] || Math.max(Math.abs(a % 15 - b % 15), Math.abs((a / 15 | 0) - (b / 15 | 0))) < 2) continue;
      const bd = m.board.slice(); bd[a] = bd[b] = 1;
      const want = !anyFive(bd) && !limited(bd, [a, b], 1);
      assert.equal(Match.apply(m, { t: 'skill', skill: 'double', targets: [a, b] }).ok, want);
      want ? yes++ : no++;
    }
  }
  assert.ok(yes > 200 && no > 200, yes + '/' + no);
});
test('같은 제한: 기사단 행진, 회오리 도술', () => {
  let m = pos('arthur', all('arthur'), [[5, 3], [6, 3], [7, 3], [8, 4]], []);
  bad(use(m, 'march', [5, 3], [5, 4])); must(use(m, 'march', [5, 3], [5, 2]));
  m = pos('hong', all('hong'), [[3, 3], [4, 3], [5, 3], [6, 4], [9, 9]], []);
  bad(use(m, 'whirl', [7, 4])); must(use(m, 'whirl', [9, 8]));
  for (const [id, sk] of [['wukong', 'double'], ['hong', 'whirl'], ['arthur', 'march']]) {
    assert.match(Skills.resolve(lo(id, all(id))).find(s => s.id === sk).desc, /4목.*열린 3/);
    Skills.tree(id).filter(n => n.type === 'upgrade' && n.icon === Skills.resolve(lo(id, all(id))).find(s => s.id === sk).icon).forEach(n => assert.match(n.desc, /4목.*열린 3/));
  }
});

// ---------- 잘못된 입력, 순수성 ----------
test('잘못된 입력은 예외 없이 거부', () => {
  const junk = [NaN, -1, 225, 1.5, '7', null, undefined, {}, [], Infinity, true, '__proto__'];
  const m = pos('wukong', all('wukong'), [[3, 3]], [[4, 3]]), over = { ...m, over: true };
  for (const p of junk) {
    bad(Match.apply(m, { t: 'place', p }));
    bad(Match.apply(m, p));
    bad(Match.apply(p, { t: 'place', p: 0 }));
    bad(Match.apply(m, { t: 'skill', skill: p, targets: [] }));
    bad(Match.apply(m, { t: p }));
    bad(Match.apply(m, { t: 'skill', skill: 'double', targets: p }));
    bad(Match.apply(m, { t: 'skill', skill: 'double', targets: [0, p] }));
    assert.deepEqual(Match.targets(m, 'double', [p]), []);
    assert.deepEqual(Match.targets(m, p, []), []); assert.deepEqual(Match.targets(p, 'double', []), []);
    assert.equal(Match.canUse(m, p).ok, false); assert.equal(Match.canUse(p, 'double').ok, false);
    assert.equal(Match.create(p).turn, 1); assert.equal(Skills.cleanLoadout(p), null); assert.deepEqual(Skills.resolve(p), []);
    assert.equal(Match.replay(p, p).ok, Array.isArray(p));
  }
  for (const k of ['__proto__', 'constructor', 'toString', 'nope']) {
    assert.equal(Match.canUse(m, k).ok, false); bad(Match.apply(m, { t: 'skill', skill: k, targets: [1] }));
  }
  bad(Match.apply(m, { t: 'skill', skill: 'double', targets: [0, 0] }));
  bad(Match.apply(m, { t: 'skill', skill: 'double', targets: [0, 100, 200] }));
  bad(Match.apply(over, { t: 'place', p: 0 })); bad(Match.apply(over, { t: 'skill', skill: 'double', targets: [0, 100] }));
  assert.deepEqual(Match.targets(over, 'double', []), []); assert.equal(Match.canUse(over, 'double').ok, false);
  bad(Match.apply({ ...m, board: [] }, { t: 'place', p: 0 }));
});
test('인라인해도 안전한 소스', () => {
  const src = fs.readFileSync(path.join(__dirname, '../js/skills.js'), 'utf8');
  assert.ok(!/<\/script|<!--|<script/i.test(src)); assert.ok(!/Math\.random|Date|document\./.test(src));
});

// ---------- 퍼즈 ----------
function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function freeze(o) { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; }
const GAMES = 600, SHARDS = 8;
function fuzz(shard) { // gameNo % SHARDS === shard 인 판만
  const count = {}, times = [], pick = (r, a) => a[Math.floor(r() * a.length)];
  for (let gameNo = shard; gameNo < GAMES; gameNo += SHARDS) {
    const r = rng(gameNo + 1), wide = gameNo % 3 === 0; // 셋 중 하나는 판이 거의 찰 때까지
    const mk = i => { const id = IDS[(gameNo * (i ? 5 : 1) + i * (gameNo / 12 | 0)) % 12], n = all(id); return lo(id, gameNo % 4 === 1 ? n.filter(() => r() < .7) : n); };
    const opts = { loadouts: { 1: mk(0), 2: mk(1) }, skillsOn: true }, acts = [];
    let m = freeze(Match.create(opts)), steps = 0;
    while (!m.over) {
      assert.ok(++steps < 260, '멈춤');
      let act = null;
      for (const s of Skills.resolve(m.loadouts[m.turn])) {
        const t0 = performance.now(), can = Match.canUse(m, s.id), first = Match.targets(m, s.id, []);
        times.push([performance.now() - t0, s.id]);
        assert.equal(can.ok, s.steps.length ? first.length > 0 : can.ok);
        if (!can.ok) { assert.ok(can.reason); continue; }
        const chosen = [];
        for (let i = 0; i < s.steps.length; i++) {
          const list = i ? Match.targets(m, s.id, chosen) : first;
          assert.ok(list.length, s.id + ' 막다른 길');
          assert.equal(new Set(list).size, list.length);
          if (i === s.steps.length - 1) { // 목록 = apply가 받는 칸
            for (let k = 0; k < (r() < .15 ? 225 : 0); k++) assert.equal(Match.apply(m, { t: 'skill', skill: s.id, targets: chosen.concat(k) }).ok, list.includes(k), s.id + k);
          }
          chosen.push(pick(r, list));
        }
        assert.deepEqual(Match.targets(m, s.id, chosen), []);
        const a = { t: 'skill', skill: s.id, targets: chosen }, res = Match.apply(m, a);
        assert.equal(res.ok, true, s.id + res.error);
        assert.equal(anyFive(res.match.board), false, s.id + ' 5목'); assert.notEqual(res.match.winner, 1); assert.notEqual(res.match.winner, 2);
        if (['double', 'whirl', 'march'].includes(s.id)) {
          const put = res.events.filter(e => (e.type === 'place' || e.type === 'move') && e.color === m.turn).map(e => e.p);
          assert.equal(limited(res.match.board, put, m.turn), false, s.id + ' 제한 위반');
        }
        assert.equal(res.match.turn === m.turn, !s.endsTurn || res.match.over);
        count[s.id] = (count[s.id] || 0) + 1;
        if (r() < .12) act = a;
      }
      if (!act) {
        const free = [];
        for (let p = 0; p < 225; p++) if (!m.board[p] && !m.seals.some(s => s.p === p && s.by !== m.turn)) free.push(p);
        assert.ok(free.length, '둘 곳 없음');
        let pool = free;
        if (!wide) { const c = free.filter(p => Math.abs(p % 15 - 7) < 4 && Math.abs((p / 15 | 0) - 7) < 4); if (c.length) pool = c; }
        else { const safe = free.filter(p => !Match.apply(m, { t: 'place', p }).match.winCells); if (safe.length) pool = safe; }
        act = { t: 'place', p: pick(r, pool) };
      }
      const res = Match.apply(m, act);
      assert.equal(res.ok, true); assert.equal(res.match.n, m.n + 1);
      acts.push(act); m = freeze(res.match);
      m.seals.forEach(s => assert.ok(s.left > 0 && m.board[s.p] === 0));
      if (m.winner === 1 || m.winner === 2) assert.equal(act.t, 'place');
    }
    const again = Match.replay(JSON.parse(JSON.stringify(opts)), JSON.parse(JSON.stringify(acts)));
    assert.equal(again.ok, true); assert.deepEqual(again.match, JSON.parse(JSON.stringify(m)));
    assert.equal(Match.replay(opts, acts.concat({ t: 'place', p: 0 })).ok, false);
  }
  return { count, times: times.sort((a, b) => b[0] - a[0]) };
}
if (!isMainThread && workerData && workerData.shard !== undefined) parentPort.postMessage(fuzz(workerData.shard));
else test('퍼즈 ' + GAMES + '판: 불변식', { timeout: 300000 }, async t => {
  const parts = await Promise.all(Array.from({ length: SHARDS }, (_, shard) => new Promise((ok, no) => {
    const w = new Worker(__filename, { workerData: { shard } });
    let out;
    w.on('message', m => { out = m; }); w.on('error', no);
    w.on('exit', () => out ? ok(out) : no(new Error('퍼즈 워커가 결과 없이 끝남')));
  })));
  const count = {}, times = parts.flatMap(p => p.times).sort((a, b) => b[0] - a[0]);
  parts.forEach(p => Object.keys(p.count).forEach(k => { count[k] = (count[k] || 0) + p.count[k]; }));
  assert.equal(Object.keys(count).length, 24, '모든 스킬이 쓰여야 함: ' + Object.keys(count));
  t.diagnostic('스킬별 시험 횟수 ' + JSON.stringify(count));
  t.diagnostic('canUse+targets 최대 ms ' + times.slice(0, 3).map(x => x[1] + ' ' + x[0].toFixed(1)).join(', ') + ' / 99.9% ' + times[times.length / 1000 | 0][0].toFixed(2));
  assert.ok(times[times.length / 1000 | 0][0] < 50);
});

test('시간 초과: 차례인 쪽이 지고, 그 뒤에는 둘 수 없고, 재현해도 같다', () => {
  const opts = { loadouts: { 1: null, 2: null }, skillsOn: true };
  const list = [{ t: 'place', p: 112 }, { t: 'timeout' }], r = Match.replay(opts, list);
  assert.equal(r.ok, true); assert.equal(r.match.over, true); assert.equal(r.match.winner, 1); assert.equal(r.match.winCells, null);
  assert.equal(Match.apply(r.match, { t: 'place', p: 0 }).ok, false);
  assert.equal(Match.apply(r.match, { t: 'timeout' }).ok, false);
  assert.equal(Match.apply(Match.create(opts), { t: 'timeout' }).match.winner, 2);
});
