// 저장 데이터: 코인, 보유 캐릭터, 장착, 뽑기, 보상. DOM 없음.
var Store = (function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var KEY = 'omok.save.v1';
  var START_COINS = 100, COST = { 1: 100, 10: 900 };
  var RATES = [['N', 60], ['R', 28], ['SR', 10], ['SSR', 2]];
  var DUP_SP = 1, DUP_REFUND = 20;
  var WIN_COINS = { ai: 50, online: 80, pvp: 20 };
  var QUIT_COINS = 50, QUIT_XP = 20;
  var WIN_XP = 30, LEVEL_XP = 100, LEVEL_COINS = 100, MAX = 1e9;
  var IDS = ['pinocchio', 'redhood', 'robin', 'alice', 'hong', 'sherlock', 'dracula', 'medusa', 'franken', 'wukong', 'arthur', 'thor'];

  var state = null;      // 현재 저장 데이터
  var lastRaw = null;    // state와 일치하는 localStorage 문자열
  var memoryOnly = false; // 마지막 저장이 실패하면 메모리를 기준으로 삼는다
  var subs = [];

  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function int(v, fallback) {
    return typeof v === 'number' && isFinite(v) && v >= 0 ? Math.min(MAX, Math.floor(v)) : fallback;
  }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function fail(error) { return { ok: false, error: error }; }
  function known(id) { return typeof id === 'string' && IDS.indexOf(id) >= 0; }
  function levelOf(xp) { return 1 + Math.floor(xp / LEVEL_XP); }

  // 스킬트리를 읽을 수 없으면 null (그때는 저장된 노드를 지우지 않는다)
  function treeOf(id) {
    try {
      var t = root.Skills && root.Skills.tree(id);
      return Array.isArray(t) ? t : null;
    } catch (e) { return null; }
  }
  function byId(tree, nodeId) {
    for (var i = 0; i < tree.length; i++) if (tree[i].id === nodeId) return tree[i];
    return null;
  }
  function reqMet(node, nodes) {
    return (node.req || []).every(function (r) { return nodes.indexOf(r) >= 0; });
  }

  // ---------- 검증/복구 ----------
  function fresh() { return { v: 1, coins: START_COINS, owned: {}, equipped: { main: null, p2: null } }; }
  function newChar() { return { sp: 0, xp: 0, level: 1, wins: 0, nodes: [], skin: 'base', skins: ['base'] }; }

  function cleanNodes(id, raw) {
    var want = (Array.isArray(raw) ? raw : []).filter(function (n, i, a) { return typeof n === 'string' && a.indexOf(n) === i; });
    var tree = treeOf(id);
    if (!tree) return want;
    var out = [], grew = true;
    while (grew) { // 저장 순서와 무관하게 선행 노드가 갖춰진 것만 남긴다
      grew = false;
      want.forEach(function (n) {
        var node = byId(tree, n);
        if (node && out.indexOf(n) < 0 && reqMet(node, out)) { out.push(n); grew = true; }
      });
    }
    return out;
  }
  function cleanSkins(id, nodes, raw) {
    var tree = treeOf(id), out = ['base'];
    if (!tree) return out.concat(['skin1', 'skin2'].filter(function (s) { return Array.isArray(raw) && raw.indexOf(s) >= 0; }));
    tree.forEach(function (n) {
      if (n.type === 'skin' && nodes.indexOf(n.id) >= 0 && out.indexOf(n.skin) < 0) out.push(n.skin);
    });
    return out;
  }
  function clean(raw) {
    var s = fresh();
    if (!isObj(raw)) return s;
    s.coins = int(raw.coins, START_COINS);
    if (isObj(raw.owned)) IDS.forEach(function (id) {
      if (!has(raw.owned, id) || !isObj(raw.owned[id])) return;
      var r = raw.owned[id], c = newChar();
      c.sp = int(r.sp, 0);
      c.xp = int(r.xp, 0);
      c.level = levelOf(c.xp);
      c.wins = int(r.wins, 0);
      c.nodes = cleanNodes(id, r.nodes);
      c.skins = cleanSkins(id, c.nodes, r.skins);
      c.skin = c.skins.indexOf(r.skin) >= 0 ? r.skin : 'base';
      s.owned[id] = c;
    });
    if (isObj(raw.equipped)) ['main', 'p2'].forEach(function (slot) {
      var id = raw.equipped[slot];
      if (known(id) && has(s.owned, id)) s.equipped[slot] = id;
    });
    return s;
  }

  // ---------- 읽기/쓰기 ----------
  // 매번 원본 문자열을 비교하므로 다른 탭이 저장한 직후에도 옛 데이터로 덮어쓰지 않는다.
  function sync() {
    if (state && memoryOnly) return state;
    var raw;
    try { raw = root.localStorage.getItem(KEY); }
    catch (e) { memoryOnly = true; return state || (state = fresh()); }
    if (state && raw === lastRaw) return state;
    var data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch (e) { /* 깨진 저장값은 새로 시작 */ }
    state = clean(data);
    lastRaw = raw;
    return state;
  }
  function commit(next) {
    state = next;
    var raw = JSON.stringify(next);
    try { root.localStorage.setItem(KEY, raw); lastRaw = raw; memoryOnly = false; }
    catch (e) { memoryOnly = true; }
    notify();
  }
  function notify() {
    subs.slice().forEach(function (fn) {
      try { fn(get()); } catch (e) { if (root.console) console.error(e); }
    });
  }
  function get() { return clone(sync()); }

  // ---------- 장착/성장 ----------
  function loadout(slot) {
    var s = sync(), id = slot === 'main' || slot === 'p2' ? s.equipped[slot] : null;
    return id ? { id: id, skin: s.owned[id].skin, nodes: s.owned[id].nodes.slice() } : null;
  }
  function equip(slot, id) {
    if (slot !== 'main' && slot !== 'p2') return fail('알 수 없는 장착 칸이에요.');
    var s = get();
    if (id == null) id = null;
    else if (!known(id) || !has(s.owned, id)) return fail('아직 보유하지 않은 캐릭터예요.');
    s.equipped[slot] = id;
    commit(s);
    return { ok: true };
  }
  function setSkin(id, skin) {
    var s = get();
    if (!known(id) || !has(s.owned, id)) return fail('아직 보유하지 않은 캐릭터예요.');
    if (s.owned[id].skins.indexOf(skin) < 0) return fail('아직 열지 않은 스킨이에요.');
    s.owned[id].skin = skin;
    commit(s);
    return { ok: true };
  }
  function unlockNode(id, nodeId) {
    var s = get();
    if (!known(id) || !has(s.owned, id)) return fail('아직 보유하지 않은 캐릭터예요.');
    var c = s.owned[id], tree = treeOf(id), node = tree && byId(tree, nodeId);
    if (!node) return fail('스킬트리에 없는 노드예요.');
    if (c.nodes.indexOf(nodeId) >= 0) return fail('이미 해금한 노드예요.');
    if (!reqMet(node, c.nodes)) return fail('선행 노드를 먼저 해금하세요.');
    if (c.sp < node.cost) return fail('스킬포인트가 ' + (node.cost - c.sp) + ' 부족해요.');
    c.sp -= node.cost;
    c.nodes.push(nodeId);
    if (node.type === 'skin' && c.skins.indexOf(node.skin) < 0) c.skins.push(node.skin);
    commit(s);
    return { ok: true };
  }

  // ---------- 뽑기 ----------
  function rollRarity(minSR) {
    var pool = minSR ? RATES.slice(2) : RATES;
    var total = pool.reduce(function (a, r) { return a + r[1]; }, 0);
    var v = Math.random() * total;
    for (var i = 0; i < pool.length; i++) { if (v < pool[i][1]) return pool[i][0]; v -= pool[i][1]; }
    return pool[pool.length - 1][0];
  }
  function draw(n) {
    if (n !== 1 && n !== 10) return { ok: false, error: '뽑기는 1회 또는 10회만 할 수 있어요.', results: [] };
    var list = root.Characters && root.Characters.list;
    if (!Array.isArray(list) || !list.length) return { ok: false, error: '캐릭터 목록을 불러오지 못했어요. 새로고침해 주세요.', results: [] };
    var s = get(), cost = COST[n];
    if (s.coins < cost) return { ok: false, error: '코인이 ' + (cost - s.coins) + ' 부족해요.', results: [] };
    s.coins -= cost;
    var results = [], high = false;
    for (var i = 0; i < n; i++) {
      var rarity = rollRarity(n === 10 && i === 9 && !high);
      if (rarity === 'SR' || rarity === 'SSR') high = true;
      var pool = list.filter(function (c) { return c.rarity === rarity && known(c.id); });
      var id = pool[Math.floor(Math.random() * pool.length)].id;
      var isNew = !has(s.owned, id);
      if (isNew) s.owned[id] = newChar();
      else { s.owned[id].sp += DUP_SP; s.coins += DUP_REFUND; }
      results.push({ id: id, isNew: isNew, sp: isNew ? 0 : DUP_SP, refund: isNew ? 0 : DUP_REFUND });
    }
    commit(s); // 연출보다 저장이 먼저
    return { ok: true, results: results };
  }

  // ---------- 승리 보상 ----------
  function reward(opt) {
    opt = opt || {};
    var s = get(), coins = has(WIN_COINS, opt.mode) ? WIN_COINS[opt.mode] : 0;
    var out = { coins: coins, sp: 0, xp: 0, levelUp: false, levelCoins: 0, charId: null }; // coins에 levelCoins가 포함됨
    if (!coins) return out;
    s.coins += coins;
    if (known(opt.charId) && has(s.owned, opt.charId)) {
      var c = s.owned[opt.charId], before = c.level;
      c.wins++;
      c.xp += WIN_XP;
      c.level = levelOf(c.xp);
      out.charId = opt.charId;
      out.xp = WIN_XP;
      out.sp = 1 + (c.level - before);
      out.levelUp = c.level > before;
      c.sp += out.sp;
      out.levelCoins = LEVEL_COINS * (c.level - before); // 숙련도 레벨이 오를 때마다 뽑기 1회분
      out.coins += out.levelCoins;
      s.coins += out.levelCoins;
    }
    commit(s);
    return out;
  }

  // ---------- 탈주 벌칙 ----------
  // 레벨은 내리지 않는다. 내리면 다시 올릴 때 레벨업 코인을 또 받게 된다.
  function penalize(charId) {
    var s = get(), out = { coins: Math.min(s.coins, QUIT_COINS), xp: 0 };
    s.coins -= out.coins;
    if (known(charId) && has(s.owned, charId)) {
      var c = s.owned[charId];
      out.xp = Math.min(QUIT_XP, c.xp - (c.level - 1) * LEVEL_XP);
      c.xp -= out.xp;
    }
    commit(s);
    return out;
  }

  function subscribe(fn) {
    subs.push(fn);
    return function () { subs = subs.filter(function (f) { return f !== fn; }); };
  }

  if (typeof root.addEventListener === 'function') {
    root.addEventListener('storage', function (e) {
      if (e.key !== KEY && e.key !== null) return;
      memoryOnly = false;
      sync();
      notify();
    });
  }

  return {
    get: get, loadout: loadout, equip: equip, setSkin: setSkin, unlockNode: unlockNode,
    clean: clean, replace: function (raw) { commit(clean(raw)); }, // 계정 동기화용
    draw: draw, reward: reward, penalize: penalize, subscribe: subscribe,
    LEVEL_COINS: LEVEL_COINS, QUIT_COINS: QUIT_COINS, QUIT_XP: QUIT_XP, COST: COST, RATES: RATES,
    isPersistent: function () { sync(); return !memoryOnly; }
  };
})();
if (typeof module !== 'undefined') module.exports = Store;
