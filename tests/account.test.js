'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require.resolve('../js/store.js'), A = require.resolve('../js/account.js');

// 저장소 흉내: 경로마다 JSON 하나
function cloud() {
  const c = { docs: {}, down: false, sent: '' };
  c.fetch = async (url, o = {}) => {
    if (c.down) throw new TypeError('offline');
    const k = new URL(url).pathname; c.sent += url + (o.body || '');
    if (o.method === 'POST') c.docs[k] = o.body;
    return { ok: k in c.docs, status: k in c.docs ? 200 : 404, json: async () => JSON.parse(c.docs[k]) };
  };
  return c;
}
async function coins(c) { return (await peek(c)).coins; } // 새 기기로 로그인해서 보이는 값
async function peek(c) {
  const keep = [globalThis.Store, globalThis.localStorage], d = device(c);
  await d.Account.start(); await d.Account.signIn('minsu', 'secret-pass'); const s = d.Store.get();
  globalThis.Store = keep[0]; globalThis.localStorage = keep[1]; return s;
}
function device(c, data = new Map()) { // 기기 하나 = localStorage 하나
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: { getItem: k => data.has(k) ? data.get(k) : null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k) } });
  globalThis.fetch = c.fetch;
  delete require.cache[S]; delete require.cache[A];
  globalThis.Store = require(S); const Account = require(A); globalThis.Account = Account;
  return { Store: globalThis.Store, Account, data };
}
const win = d => d.Store.reward({ mode: 'ai' });

test('가입하면 지금 진행이 올라가고, 비밀번호는 기기에도 서버에도 남지 않는다', async () => {
  const c = cloud(), d = device(c); await d.Account.start(); win(d);
  await d.Account.signUp('minsu', 'secret-pass');
  assert.equal(await coins(c), 150); assert.equal(d.Account.info().name, 'minsu');
  assert.ok(![...d.data.values()].join().includes('secret-pass'));
  assert.ok(!/secret-pass|minsu|coins/.test(c.sent)); // 서버에는 암호화된 것만 간다
});
test('새 기기에서 로그인하면 이어지고, 진행은 다시 저장된다', async () => {
  const c = cloud(), a = device(c); await a.Account.start(); win(a); await a.Account.signUp('minsu', 'secret-pass');
  const b = device(c); await b.Account.start(); await b.Account.signIn('minsu', 'secret-pass');
  assert.equal(b.Store.get().coins, 150); win(b); await b.Account.flush(); assert.equal(await coins(c), 200);
  const a2 = device(c, a.data); await a2.Account.start(); assert.equal(a2.Store.get().coins, 200); // 첫 기기를 다시 열면 최신으로
});
test('양쪽 진행이 다르면 덮어쓰지 않고 고르게 한다', async () => {
  for (const useCloud of [true, false]) {
    const c = cloud(), a = device(c); await a.Account.start(); win(a); await a.Account.signUp('minsu', 'secret-pass');
    const b = device(c); await b.Account.start(); win(b); win(b); await b.Account.signIn('minsu', 'secret-pass');
    assert.equal(b.Account.info().choosing, true); assert.equal(await coins(c), 150); assert.equal(b.Store.get().coins, 200);
    await b.Account.pick(useCloud);
    assert.equal(b.Store.get().coins, useCloud ? 150 : 200); assert.equal(await coins(c), useCloud ? 150 : 200);
  }
});
test('두 기기가 동시에 진행하면 나중 기기가 앞 기기 진행을 지우지 않는다', async () => {
  const c = cloud(), a = device(c); await a.Account.start(); win(a); await a.Account.signUp('minsu', 'secret-pass');
  const b = device(c); await b.Account.start(); await b.Account.signIn('minsu', 'secret-pass'); win(b); await b.Account.flush();
  const a2 = device(c, a.data); c.down = true; await a2.Account.start(); win(a2); win(a2); c.down = false; await a2.Account.flush();
  assert.equal(a2.Account.info().choosing, true); assert.equal(await coins(c), 200);
});
test('틀린 비밀번호, 중복 아이디, 입력 규칙', async () => {
  const c = cloud(), d = device(c); await d.Account.start(); await d.Account.signUp('minsu', 'secret-pass'); await d.Account.signOut();
  await assert.rejects(d.Account.signIn('minsu', 'wrong-pass'), /맞지 않아요/);
  await assert.rejects(d.Account.signUp('minsu', 'other-pass'), /이미 있는/);
  assert.match(d.Account.checkId('ab', '12345678'), /4~16자/); assert.match(d.Account.checkId('민수민수', '12345678'), /영어/);
  assert.match(d.Account.checkId('minsu', '123'), /8자/); assert.match(d.Account.checkId('minsu', '12345678', '12345679'), /달라요/); assert.equal(d.Account.checkId('minsu', '12345678', '12345678'), '');
});
test('오프라인이면 게임은 계속되고, 못 올린 진행이 있으면 로그아웃을 막는다', async () => {
  const c = cloud(), d = device(c); await d.Account.start(); await d.Account.signUp('minsu', 'secret-pass');
  c.down = true; win(d); await d.Account.flush(); assert.equal(d.Account.info().state, 'error'); assert.equal(d.Store.get().coins, 150);
  await assert.rejects(d.Account.signOut(), /저장하지 못한/);
  c.down = false; await d.Account.signOut(); assert.equal(await coins(c), 150); assert.equal(d.Store.get().coins, 100); assert.equal(d.data.has('omok.account'), false);
});
test('저장소에서 저장이 사라지면 기기 진행으로 다시 올린다', async () => {
  const c = cloud(), d = device(c); await d.Account.start(); win(d); await d.Account.signUp('minsu', 'secret-pass');
  c.docs = {}; const d2 = device(c, d.data); await d2.Account.start(); assert.equal(await coins(c), 150);
});
test('다른 탭에서 로그아웃하면 이 탭도 올리지 않고 로그아웃된다', async () => {
  const c = cloud(), a = device(c); await a.Account.start(); await a.Account.signUp('minsu', 'secret-pass');
  const b = device(c, a.data); await b.Account.start(); await b.Account.signOut(); win(b);
  await a.Account.flush();
  assert.equal(a.Account.info().name, null); assert.equal(a.data.has('omok.account'), false); assert.equal(await coins(c), 100);
});
