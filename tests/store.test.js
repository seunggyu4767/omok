'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const KEY = 'omok.save.v1';
const PATH = require.resolve('../js/store.js');

const R = { N: ['pinocchio', 'redhood', 'robin'], R: ['alice', 'hong', 'sherlock'], SR: ['dracula', 'medusa', 'franken'], SSR: ['wukong', 'arthur', 'thor'] };
const list = Object.keys(R).flatMap(r => R[r].map(id => ({ id, name: id, rarity: r })));
const tree = () => [
  { id: 'a', cost: 2, req: [], type: 'upgrade' },
  { id: 'b', cost: 3, req: ['a'], type: 'skill' },
  { id: 's1', cost: 1, req: ['a'], type: 'skin', skin: 'skin1' },
];
const realRandom = Math.random;
let listeners;

// 새 탭처럼 Store를 다시 불러온다
function load({ save, storage } = {}) {
  const data = new Map();
  if (save !== undefined) data.set(KEY, typeof save === 'string' ? save : JSON.stringify(save));
  const ls = storage || { getItem: k => data.has(k) ? data.get(k) : null, setItem: (k, v) => { data.set(k, String(v)); } };
  Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });
  listeners = [];
  globalThis.addEventListener = (type, fn) => listeners.push([type, fn]);
  globalThis.Characters = { list };
  globalThis.Skills = { tree };
  return { Store: reload(), data };
}
function reload() { delete require.cache[PATH]; return require(PATH); }
function rng(...values) { let i = 0; Math.random = () => values[i++ % values.length]; }
const char = o => Object.assign({ sp: 0, xp: 0, level: 1, wins: 0, nodes: [], skin: 'base', skins: ['base'] }, o);
const save = (owned, coins = 0, equipped = { main: null, p2: null }) => ({ v: 1, coins, owned, equipped });
test.afterEach(() => { Math.random = realRandom; });

test('첫 시작은 코인 100, 보유 없음', () => {
  const { Store } = load();
  assert.deepEqual(Store.get(), save({}, 100));
  assert.equal(Store.loadout('main'), null);
});

test('get()을 고쳐도 저장 데이터는 그대로', () => {
  const { Store } = load();
  Store.get().coins = 9999;
  assert.equal(Store.get().coins, 100);
});

test('승리 보상: 모드별 코인', () => {
  const { Store } = load({ save: save({}, 0) });
  assert.deepEqual(Store.reward({ mode: 'ai', charId: null }), { coins: 50, sp: 0, xp: 0, levelUp: false, levelCoins: 0, charId: null });
  assert.equal(Store.reward({ mode: 'online', charId: null }).coins, 80);
  assert.equal(Store.reward({ mode: 'pvp', charId: 'thor' }).charId, null); // 미보유
  assert.equal(Store.reward({ mode: 'toString' }).coins, 0);
  assert.equal(Store.get().coins, 150);
});

test('승리 보상: SP, 숙련도, 레벨업', () => {
  const { Store } = load({ save: save({ robin: char() }) });
  const r = [1, 2, 3, 4].map(() => Store.reward({ mode: 'ai', charId: 'robin' }));
  assert.deepEqual(r.map(x => x.sp), [1, 1, 1, 2]);
  assert.deepEqual(r.map(x => x.levelUp), [false, false, false, true]);
  assert.deepEqual(r.map(x => x.coins), [50, 50, 50, 150]); // 레벨업 때만 코인 100 추가
  assert.equal(Store.get().coins, 300);
  const c = Store.get().owned.robin;
  assert.deepEqual([c.sp, c.xp, c.level, c.wins], [5, 120, 2, 4]);
});

test('뽑기: 차감, 저장이 먼저, 새로고침 후 유지', () => {
  const { Store } = load();
  rng(0, 0);
  const r = Store.draw(1);
  assert.deepEqual(r, { ok: true, results: [{ id: 'pinocchio', isNew: true, sp: 0, refund: 0 }] });
  const again = reload().get();
  assert.equal(again.coins, 0);
  assert.ok(again.owned.pinocchio);
  const poor = Store.draw(1);
  assert.equal(poor.ok, false);
  assert.match(poor.error, /100 부족/);
  assert.deepEqual(poor.results, []);
  assert.equal(Store.draw(5).ok, false);
  assert.equal(Store.get().coins, 0);
});

test('뽑기: 확률 경계', () => {
  for (const [v, rarity] of [[0, 'N'], [0.5999, 'N'], [0.6, 'R'], [0.8799, 'R'], [0.88, 'SR'], [0.9799, 'SR'], [0.98, 'SSR'], [0.999999, 'SSR']]) {
    const { Store } = load();
    rng(v, 0.99);
    assert.equal(Store.draw(1).results[0].id, R[rarity][2], String(v));
  }
});

test('뽑기: 실제 난수 분포가 표기 확률과 비슷하다', () => {
  const { Store } = load({ save: save({}, 1e9) });
  const n = 20000, count = { N: 0, R: 0, SR: 0, SSR: 0 };
  let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const { id } = Store.draw(1).results[0];
    count[list.find(c => c.id === id).rarity]++;
  }
  for (const [r, p] of Store.RATES) assert.ok(Math.abs(count[r] / n * 100 - p) < 1.5, r + ' ' + count[r]);
});

test('10회 뽑기: 900 차감, SR 이상 보장, 중복 환급', () => {
  const { Store } = load({ save: save({}, 900) });
  rng(0);
  const r = Store.draw(10).results;
  assert.equal(r.length, 10);
  assert.ok(r.slice(0, 9).every(x => x.id === 'pinocchio'));
  assert.equal(r[9].id, 'dracula');
  assert.deepEqual(r[1], { id: 'pinocchio', isNew: false, sp: 1, refund: 20 });
  assert.equal(Store.get().owned.pinocchio.sp, 8);
  assert.equal(Store.get().coins, 160);
});

test('10회 뽑기: 이미 SR이 나왔으면 마지막은 일반 확률', () => {
  const { Store } = load({ save: save({}, 900) });
  rng(...[0.9, 0].concat(Array(18).fill(0)));
  const r = Store.draw(10).results;
  assert.equal(r[0].id, 'dracula');
  assert.equal(r[9].id, 'pinocchio');
});

test('해금: 선행, SP, 중복, 없는 노드, 스킨 추가', () => {
  const { Store } = load({ save: save({ robin: char({ sp: 4 }) }, 0, { main: 'robin', p2: null }) });
  assert.match(Store.unlockNode('robin', 'b').error, /선행/);
  assert.match(Store.unlockNode('robin', 'zzz').error, /없는/);
  assert.match(Store.unlockNode('thor', 'a').error, /보유/);
  assert.equal(Store.setSkin('robin', 'skin1').ok, false);
  assert.deepEqual(Store.unlockNode('robin', 'a'), { ok: true });
  assert.match(Store.unlockNode('robin', 'a').error, /이미/);
  assert.match(Store.unlockNode('robin', 'b').error, /1 부족/);
  assert.equal(Store.get().owned.robin.sp, 2);
  assert.equal(Store.unlockNode('robin', 's1').ok, true);
  assert.equal(Store.setSkin('robin', 'skin1').ok, true);
  assert.deepEqual(reload().loadout('main'), { id: 'robin', skin: 'skin1', nodes: ['a', 's1'] });
});

test('장착과 해제', () => {
  const { Store } = load({ save: save({ robin: char() }) });
  assert.equal(Store.equip('main', 'thor').ok, false);
  assert.equal(Store.equip('x', 'robin').ok, false);
  assert.equal(Store.equip('p2', 'robin').ok, true);
  assert.equal(Store.loadout('p2').id, 'robin');
  assert.equal(Store.equip('p2', null).ok, true);
  assert.equal(Store.loadout('p2'), null);
});

test('깨진 저장값은 필드별로 복구', () => {
  for (const bad of ['{oops', 'null', '[]', '"x"', '3', '']) {
    assert.deepEqual(load({ save: bad }).Store.get(), save({}, 100), bad);
  }
  const { Store } = load({ save: { v: 1, coins: -5, equipped: { main: 'thor', p2: 'robin' }, owned: {
    robin: { sp: 'x', xp: 250.7, level: 99, wins: null, nodes: ['s1', 'a', 'a', 'ghost', 7], skin: 'skin1', skins: 'no' },
    alice: { sp: 3, nodes: ['b'], skin: 'skin2', skins: ['base', 'skin2'] },
    hong: 5, hacker: char(), constructor: char(),
  } } });
  const s = Store.get();
  assert.equal(s.coins, 100);
  assert.deepEqual(Object.keys(s.owned).sort(), ['alice', 'robin']);
  assert.deepEqual(s.owned.robin, { sp: 0, xp: 250, level: 3, wins: 0, nodes: ['a', 's1'], skin: 'skin1', skins: ['base', 'skin1'] });
  assert.deepEqual(s.owned.alice, char({ sp: 3 })); // 선행 없는 노드와 근거 없는 스킨 제거
  assert.deepEqual(s.equipped, { main: null, p2: 'robin' });
});

test('localStorage가 막혀도 메모리로 동작', () => {
  const boom = () => { throw new Error('denied'); };
  const { Store } = load({ storage: { getItem: boom, setItem: boom } });
  rng(0);
  assert.equal(Store.draw(1).ok, true);
  assert.equal(Store.reward({ mode: 'ai', charId: 'pinocchio' }).sp, 1);
  assert.equal(Store.get().coins, 50);
  assert.equal(Store.isPersistent(), false);
});

test('쓰기만 실패해도(용량 초과) 진행이 되돌아가지 않는다', () => {
  const { Store } = load({ storage: { getItem: () => null, setItem: () => { throw new Error('quota'); } } });
  Store.reward({ mode: 'online' });
  assert.equal(Store.get().coins, 180);
});

test('다른 탭의 저장을 반영하고 덮어쓰지 않는다', () => {
  const { Store, data } = load();
  Store.get();
  const seen = [];
  const off = Store.subscribe(s => seen.push(s.coins));
  data.set(KEY, JSON.stringify(save({ thor: char() }, 500)));
  listeners.filter(l => l[0] === 'storage').forEach(l => l[1]({ key: KEY }));
  assert.deepEqual(seen, [500]);
  data.set(KEY, JSON.stringify(save({ thor: char() }, 700))); // 이벤트가 오기 전
  Store.reward({ mode: 'ai' });
  assert.equal(Store.get().coins, 750);
  assert.ok(Store.get().owned.thor);
  off();
  Store.reward({ mode: 'ai' });
  assert.deepEqual(seen, [500, 750]);
});

test('탈주 벌칙: 코인과 숙련도가 깎이고, 0 아래나 레벨 아래로는 내려가지 않는다', () => {
  const { Store } = load({ save: save({ robin: char({ xp: 150, level: 2 }), thor: char({ xp: 110, level: 2 }) }, 120) });
  assert.deepEqual(Store.penalize('robin'), { coins: 50, xp: 20 });
  assert.equal(Store.get().owned.robin.xp, 130);
  assert.deepEqual(Store.penalize('thor'), { coins: 50, xp: 10 }); // 레벨 2 시작점에서 멈춘다
  assert.equal(Store.get().owned.thor.level, 2);
  assert.deepEqual(Store.penalize('alice'), { coins: 20, xp: 0 }); // 미보유
  assert.deepEqual(Store.penalize(null), { coins: 0, xp: 0 });
  assert.equal(reload().get().coins, 0);
});
