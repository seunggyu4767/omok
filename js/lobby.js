// 로비: 홈 / 뽑기 / 인벤토리 / 스킬트리. 저장은 모두 Store가 맡고 여기서는 그리기와 입력만 한다.
var Lobby = (function () {
  'use strict';
  var RARITIES = ['N', 'R', 'SR', 'SSR'];
  var STONES = { N: 1, R: 2, SR: 3, SSR: 5 }; // 등급을 이어진 돌 수로 표시 (SSR = 오목)
  var MODES = [
    { id: 'pvp', name: '2인 대국', desc: '한 화면에서 번갈아 두기', stones: 'bw' },
    { id: 'online', name: '온라인 대국', desc: '방 코드로 친구와 두기', stones: 'net' },
    { id: 'ai-white', name: 'AI전, 나는 흑', desc: '내가 먼저 둬요', stones: 'b' },
    { id: 'ai-black', name: 'AI전, 나는 백', desc: 'AI가 먼저 둬요', stones: 'w' }
  ];
  var TYPES = { upgrade: '강화', skill: '새 스킬', skin: '스킨' };
  var SLOTS = { main: '내 캐릭터', p2: '2인용 백' };
  var REVEAL_MS = 300, SETTLE_MS = 600;

  var root = null, body = null, dialog = null, live = null;
  var tab = 'home', view = 'list', selId = null, nodeId = null, filter = 'all';
  var opened = false, unsub = null, drawing = false, readyAt = 0, timers = [], noticeTimer = 0;
  var lastFocus = null, oldOverflow = '';

  // ---------- 도우미 ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; });
  }
  function list() { return (window.Characters && Characters.list) || []; }
  function char(id) { return (window.Characters && Characters.get(id)) || { id: id, name: id, title: '', rarity: 'N', skins: {} }; }
  function art(id, skin, hidden) { // hidden: 미보유, 모양만 보여 준다
    try { return (hidden && Characters.silhouette ? Characters.silhouette : Characters.portrait)(id, skin || 'base').replace('role="img"', 'aria-hidden="true"'); } // 이름은 항상 옆에 글로 있다
    catch (e) { return ''; }
  }
  function tree(id) { try { return Skills.tree(id) || []; } catch (e) { return []; } }
  function skills(id, own) {
    try { return Skills.resolve({ id: id, skin: own ? own.skin : 'base', nodes: own ? own.nodes : [] }) || []; }
    catch (e) { return []; }
  }
  function skinName(c, skin) { return (c.skins && c.skins[skin] && c.skins[skin].name) || skin; }
  function hasAccount() { return !!window.Account && Account.enabled(); }
  function find(arr, id) { for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i]; return null; }
  function calm() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function coin(n) { return '<span class="lob-coin"><i aria-hidden="true"></i>' + Number(n).toLocaleString('ko-KR') + '</span>'; }
  function rank(r) {
    var s = '';
    for (var i = 0; i < STONES[r]; i++) s += '<i></i>';
    return '<span class="lob-rank r-' + r + '"><b>' + r + '</b><span aria-hidden="true">' + s + '</span></span>';
  }
  // 다시 그린 뒤에도 같은 버튼에 포커스를 돌려주도록 data-k를 고유 키로 쓴다
  function btn(act, val, cls, html, extra) {
    return '<button type="button" class="' + cls + '" data-act="' + act + '" data-v="' + esc(val) + '" data-k="' + esc(act + ':' + val) + '"' + (extra || '') + '>' + html + '</button>';
  }

  // ---------- 화면 ----------
  function render() {
    if (!opened) return;
    var s = Store.get(), a = document.activeElement;
    var key = a && root.contains(a) && !dialog.contains(a) ? a.getAttribute('data-k') : null;
    var hadFocus = a && root.contains(a) && !dialog.contains(a);
    var top = body.scrollTop;
    var ab = root.querySelector('.lob-acc'), ai = ab && Account.info();
    if (ab) { ab.textContent = ai.name ? (ai.state === 'error' ? '⚠ ' : '') + ai.name : '로그인'; ab.setAttribute('aria-label', ai.name ? '계정: ' + ai.name + (ai.state === 'error' ? ', 클라우드 저장 안 됨' : '') : '로그인'); }
    root.querySelector('.lob-purse').innerHTML = coin(s.coins);
    root.querySelector('.lob-purse').setAttribute('aria-label', '보유 코인 ' + s.coins);
    Array.prototype.forEach.call(root.querySelectorAll('.lob-nav button'), function (b) {
      if (b.getAttribute('data-v') === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    body.innerHTML = (Store.isPersistent && !Store.isPersistent() ? '<p class="lob-warn">이 브라우저에 저장할 수 없어요. 창을 닫으면 코인과 캐릭터가 사라져요.</p>' : '') +
      (tab === 'gacha' ? gachaView(s) : tab === 'inventory' ? (view === 'skills' ? skillView(s) : inventoryView(s)) : homeView(s));
    body.scrollTop = top;
    if (hadFocus) {
      var el = key && Array.prototype.filter.call(root.querySelectorAll('[data-k]'), function (e) { return e.getAttribute('data-k') === key && !e.disabled; })[0];
      (el || body).focus({ preventScroll: true });
    }
  }
  function go(t, v) {
    tab = t; view = v || 'list';
    render();
    body.scrollTop = 0;
  }

  function homeView(s) {
    var id = s.equipped.main, own = id && s.owned[id], c = id && char(id);
    var none = !Object.keys(s.owned).length, stage;
    if (own) {
      stage = '<div class="lob-hero">' + art(id, own.skin) + '</div><div class="lob-plate">' + rank(c.rarity) +
        '<h2>' + esc(c.name) + '</h2><p>' + esc(c.title) + '</p><p class="lob-dim">숙련도 레벨 ' + own.level + ', ' + own.wins + '승</p>' +
        btn('detail', id, 'lob-btn', '캐릭터 보기') + '</div>';
    } else {
      var can = s.coins >= Store.COST[1];
      stage = '<div class="lob-hero lob-bare" aria-hidden="true"><i class="lob-stone b"></i><i class="lob-stone w"></i></div><div class="lob-plate"><h2>' +
        (none ? '첫 캐릭터를 뽑아 보세요' : '캐릭터를 장착하세요') + '</h2><p>' +
        (none ? (can ? '무료로 받은 코인 100으로 한 번 뽑을 수 있어요. 뽑은 캐릭터는 오목알이 되고, 대국에서 스킬을 써요.'
          : '대국에서 이기면 코인을 받아요. 코인 100을 모으면 뽑을 수 있어요.')
          : '장착한 캐릭터가 오목알이 되고, 이기면 숙련도와 스킬포인트를 얻어요.') + '</p>' +
        (none ? (can ? btn('draw', 1, 'lob-btn main', '코인 100으로 1회 뽑기') : '') : btn('tab', 'inventory', 'lob-btn main', '인벤토리에서 고르기')) + '</div>';
    }
    var slots = ['main', 'p2'].map(function (slot) {
      var sid = s.equipped[slot], sc = sid && char(sid);
      return btn(sid ? 'detail' : 'tab', sid || 'inventory', 'lob-slot', '<span class="lob-slot-art ' + (slot === 'main' ? 'b' : 'w') + '">' + (sid ? art(sid, s.owned[sid].skin) : '') +
        '</span><span><small>' + SLOTS[slot] + '</small><strong>' + (sid ? esc(sc.name) : '비어 있음') + '</strong></span>');
    }).join('');
    return '<div class="lob-home"><section class="lob-stage" aria-label="장착한 캐릭터">' + stage + '</section><section class="lob-start"><h2>대국 시작</h2><div class="lob-modes">' +
      MODES.map(function (m) {
        return btn('start', m.id, 'lob-mode', '<span class="lob-ico ' + m.stones + '" aria-hidden="true"><i class="lob-stone b"></i><i class="lob-stone w"></i></span><span><strong>' + m.name + '</strong><small>' + m.desc + '</small></span>');
      }).join('') + '</div>' + picker('level', 'AI 난이도', window.AiLevel) + picker('limit', '한 수 시간', window.TurnLimit) + '<div class="lob-slots">' + slots + '</div><p class="lob-dim">이기면 AI전 50, 온라인 80, 2인 20 코인을 받아요. 숙련도 레벨이 오르면 코인 ' + Store.LEVEL_COINS + '을 더 받아요. 온라인 대국 중에 나가면 코인 ' + Store.QUIT_COINS + '과 숙련도 ' + Store.QUIT_XP + '이 깎여요.</p></section></div>';
  }

  function picker(act, title, L) {
    if (!L) return '';
    return '<div class="lob-level"><span id="lob-' + act + '">' + title + '</span><div class="lob-filter" role="group" aria-labelledby="lob-' + act + '">' + L.list.map(function (x) {
      return btn(act, x.id, '', x.name, ' aria-pressed="' + (L.get() === x.id) + '"');
    }).join('') + '</div></div>';
  }

  function gachaView(s) {
    var stars = list().filter(function (c) { return c.rarity === 'SSR'; });
    var need = Store.COST[1] - s.coins, need10 = Store.COST[10] - s.coins;
    var msg = need > 0 ? '1회 뽑기까지 코인 ' + need + '이 더 필요해요. 대국에서 이기면 코인을 받아요.'
      : need10 > 0 ? '10회 뽑기까지 코인 ' + need10 + '이 더 필요해요.' : '';
    return '<div class="lob-gacha"><section class="lob-banner"><div class="lob-trio">' + stars.map(function (c) {
      return '<figure>' + art(c.id) + '<figcaption>' + esc(c.name) + '</figcaption></figure>';
    }).join('') + '</div><div class="lob-pull"><h2>캐릭터 뽑기</h2><p>열두 캐릭터 중 하나가 나와요. 10회 뽑기에는 SR 이상이 반드시 하나 들어 있어요.</p><div class="lob-row">' +
      [1, 10].map(function (n) {
        var short = s.coins < Store.COST[n];
        return btn('draw', n, 'lob-btn big' + (short ? '' : ' main'), n + '회 뽑기 ' + coin(Store.COST[n]), short ? ' aria-disabled="true"' : '');
      }).join('') + '</div>' + (msg ? '<p class="lob-need">' + msg + '</p>' : '') + '</div></section>' +
      '<section class="lob-rates"><h3>등장 확률</h3><table><thead><tr><th scope="col">등급</th><th scope="col">확률</th><th scope="col">캐릭터</th></tr></thead><tbody>' +
      Store.RATES.slice().reverse().map(function (r) {
        var names = list().filter(function (c) { return c.rarity === r[0]; }).map(function (c) { return esc(c.name); });
        return '<tr><th scope="row">' + rank(r[0]) + '</th><td>' + r[1] + '%</td><td>' + names.join(', ') + '</td></tr>';
      }).join('') + '</tbody></table><ul><li>같은 등급 안에서는 모두 같은 확률이에요.</li>' +
      '<li>10회 뽑기에서 아홉 번째까지 SR 이상이 없으면 열 번째는 SR 83.3%, SSR 16.7%로 뽑아요.</li>' +
      '<li>이미 있는 캐릭터가 나오면 그 캐릭터의 스킬포인트 1과 코인 20을 받아요.</li></ul></section></div>';
  }

  function inventoryView(s) {
    var all = list(), count = Object.keys(s.owned).length;
    var shown = all.filter(function (c) { return filter === 'all' || c.rarity === filter; });
    shown = shown.map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) { // 보유 먼저, 높은 등급 먼저
      return (s.owned[b.c.id] ? 1 : 0) - (s.owned[a.c.id] ? 1 : 0) || RARITIES.indexOf(b.c.rarity) - RARITIES.indexOf(a.c.rarity) || a.i - b.i;
    }).map(function (x) { return x.c; });
    var pick = selId || s.equipped.main || (shown[0] && shown[0].id);
    var html = '<div class="lob-inv' + (view === 'detail' ? ' picked' : '') + '"><section class="lob-list"><div class="lob-listhead"><h2>캐릭터 ' + count + '/' + all.length + '</h2><div class="lob-filter" role="group" aria-label="등급 필터">' +
      ['all'].concat(RARITIES).map(function (r) {
        return btn('filter', r, '', r === 'all' ? '전체' : r, ' aria-pressed="' + (filter === r) + '"');
      }).join('') + '</div></div><div class="lob-grid">' + shown.map(function (c) {
        var own = s.owned[c.id], marks = '';
        if (s.equipped.main === c.id) marks += '<span class="lob-mark b">나</span>';
        if (s.equipped.p2 === c.id) marks += '<span class="lob-mark w">2P</span>';
        return btn('detail', c.id, 'lob-card r-' + c.rarity + (own ? '' : ' locked') + (pick === c.id ? ' sel' : ''),
          '<span class="lob-art">' + art(c.id, own ? own.skin : 'base', !own) + '</span><span class="lob-marks">' + marks + '</span><strong>' + esc(c.name) + '</strong>' + rank(c.rarity) +
          '<small>' + (own ? '레벨 ' + own.level + ', SP ' + own.sp : '미보유') + '</small>', pick === c.id ? ' aria-current="true"' : '');
      }).join('') + '</div></section>';
    return html + (pick ? detail(s, pick) : '') + '</div>';
  }

  function detail(s, id) {
    var c = char(id), own = s.owned[id], sk = skills(id, own);
    var h = '<section class="lob-detail" aria-label="' + esc(c.name) + ' 상세">' + btn('back', 'list', 'lob-btn lob-back', '목록으로') +
      '<div class="lob-dhead' + (own ? '' : ' locked') + '"><span class="lob-art">' + art(id, own ? own.skin : 'base', !own) + '</span><div>' + rank(c.rarity) + '<h2>' + esc(c.name) + '</h2><p>' + esc(c.title) + '</p>';
    if (own) {
      var xp = own.xp % 100;
      h += '<div class="lob-xp"><span>숙련도 레벨 ' + own.level + '</span><span>' + xp + '/100</span><div role="progressbar" aria-label="숙련도" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + xp + '"><i style="width:' + xp + '%"></i></div><small>다음 레벨 보상: 코인 ' + Store.LEVEL_COINS + ', SP 1</small></div>' +
        '<dl class="lob-stats"><div><dt>스킬포인트</dt><dd>' + own.sp + '</dd></div><div><dt>승리</dt><dd>' + own.wins + '</dd></div></dl>';
    } else h += '<p class="lob-need">아직 없는 캐릭터예요. 뽑기에서 얻을 수 있어요.</p>' + btn('tab', 'gacha', 'lob-btn', '뽑기로 가기');
    h += '</div></div>';
    if (own) h += '<div class="lob-row">' + ['main', 'p2'].map(function (slot) {
      var on = s.equipped[slot] === id;
      return btn(on ? 'unequip' : 'equip', slot + '/' + id, 'lob-btn' + (!on && slot === 'main' ? ' main' : ''), SLOTS[slot] + (slot === 'main' ? (on ? ' 해제' : '로 장착') : (on ? ' 해제' : '으로 장착')));
    }).join('') + btn('skills', id, 'lob-btn', '스킬') + '</div>';
    h += '<h3>' + (own ? '현재 스킬' : '기본 스킬') + '</h3><ul class="lob-skills">' + sk.map(function (k) {
      return '<li><span aria-hidden="true">' + esc(k.icon) + '</span><div><strong>' + esc(k.name) + '</strong><p>' + esc(k.desc) + '</p><small>판당 ' + esc(k.uses) + '회, ' + (k.endsTurn ? '차례를 써요' : '차례를 쓰지 않아요') + '</small></div></li>';
    }).join('') + '</ul>';
    if (own) h += '<h3>스킨</h3><div class="lob-skins">' + ['base', 'skin1', 'skin2'].map(function (sk) {
      var has = own.skins.indexOf(sk) >= 0, on = own.skin === sk;
      var node = has ? null : tree(id).filter(function (n) { return n.skin === sk; })[0];
      return btn(has ? 'skin' : 'gonode', id + '/' + (has ? sk : node ? node.id : ''), 'lob-skin' + (has ? '' : ' locked'),
        '<span class="lob-art">' + art(id, sk, !has) + '</span><strong>' + esc(skinName(c, sk)) + '</strong><small>' + (on ? '사용 중' : has ? '바꾸기' : node ? '🔒 스킬트리 ‘' + esc(node.name) + '’에서 열려요' : '🔒 잠김') + '</small>',
        has ? ' aria-pressed="' + on + '"' : '');
    }).join('') + '</div>';
    return h + '</section>';
  }

  // 노드 상태: done 해금됨 / ready 가능 / poor SP 부족 / need 선행 필요
  function nodeState(n, own) {
    if (own.nodes.indexOf(n.id) >= 0) return 'done';
    if ((n.req || []).some(function (r) { return own.nodes.indexOf(r) < 0; })) return 'need';
    return own.sp >= n.cost ? 'ready' : 'poor';
  }
  var STATE_TEXT = { done: '해금됨', ready: '해금 가능', poor: 'SP 부족', need: '선행 필요' };
  function badge(st, n) { return st === 'done' ? '✓' : st === 'need' ? '🔒' + n.cost : st === 'poor' ? n.cost + ' 부족' : 'SP ' + n.cost; }

  function skillView(s) {
    var id = selId, own = s.owned[id], c = char(id), t = tree(id);
    if (!own) { view = 'list'; return inventoryView(s); }
    var sel = find(t, nodeId) || t.filter(function (n) { return nodeState(n, own) === 'ready'; })[0] || t[0];
    function px(v) { return 10 + v * 20; }
    function py(v) { return 9 + v * 19.5; } // 아랫줄 이름이 들어갈 자리를 남긴다
    var lines = '';
    t.forEach(function (n) {
      (n.req || []).forEach(function (r) {
        var p = find(t, r);
        if (p) lines += '<line class="' + (own.nodes.indexOf(r) >= 0 ? 'on' : '') + '" x1="' + px(p.x) + '" y1="' + py(p.y) + '" x2="' + px(n.x) + '" y2="' + py(n.y) + '"/>';
      });
    });
    var h = '<div class="lob-tree"><section><div class="lob-treehead">' + btn('back', 'detail', 'lob-btn', '캐릭터로') + '<h2>' + esc(c.name) + ' 스킬트리</h2><span class="lob-sp">남은 SP <b>' + own.sp + '</b></span></div>' +
      '<div class="lob-goban"><svg viewBox="0 0 100 100" aria-hidden="true">' + lines + '</svg>' + t.map(function (n) {
        var st = nodeState(n, own);
        return btn('node', n.id, 'lob-node ' + st + (sel === n ? ' sel' : ''), '<span class="lob-disc" aria-hidden="true">' + esc(n.icon) + '</span><span class="lob-badge" aria-hidden="true">' + badge(st, n) + '</span><span class="lob-nname" aria-hidden="true">' + esc(n.name) + '</span>',
          ' style="left:' + px(n.x) + '%;top:' + py(n.y) + '%" aria-pressed="' + (sel === n) + '" aria-label="' + esc(n.name + ', ' + STATE_TEXT[st] + ', 비용 SP ' + n.cost) + '"');
      }).join('') + '</div><ul class="lob-legend">' + ['done', 'ready', 'poor', 'need'].map(function (st) {
        return '<li class="' + st + '"><i aria-hidden="true">' + (st === 'done' ? '✓' : st === 'need' ? '🔒' : '') + '</i>' + STATE_TEXT[st] + '</li>';
      }).join('') + '</ul></section>';
    if (!sel) return h + '</div>';
    var state = nodeState(sel, own), why = '';
    if (state === 'need') why = '먼저 해금할 노드: ' + sel.req.filter(function (r) { return own.nodes.indexOf(r) < 0; }).map(function (r) { var p = find(t, r); return p ? p.name : r; }).join(', ');
    if (state === 'poor') why = '스킬포인트가 ' + (sel.cost - own.sp) + ' 더 필요해요. 이 캐릭터로 이기거나 뽑기에서 다시 뽑으면 얻어요.';
    h += '<section class="lob-nodeinfo" aria-label="선택한 노드">' + (sel.skin ? '<span class="lob-art">' + art(id, sel.skin) + '</span>' : '<span class="lob-bigicon" aria-hidden="true">' + esc(sel.icon) + '</span>') +
      '<p class="lob-dim">' + TYPES[sel.type] + ', ' + STATE_TEXT[state] + '</p><h2>' + esc(sel.name) + '</h2>' + (sel.skin ? '<p><b>' + esc(skinName(c, sel.skin)) + '</b></p>' : '') + '<p>' + esc(sel.desc) + '</p>';
    if (state !== 'done') h += '<p>비용 <b>SP ' + sel.cost + '</b></p>';
    if (why) h += '<p class="lob-need">' + esc(why) + '</p>';
    if (state === 'done' && sel.skin) h += own.skin === sel.skin ? '<p>지금 쓰고 있는 스킨이에요.</p>' : btn('skin', id + '/' + sel.skin, 'lob-btn main', '이 스킨으로 바꾸기');
    else if (state !== 'done') h += btn('unlock', sel.id, 'lob-btn main', '업그레이드', state === 'ready' ? '' : ' disabled');
    return h + '</section></div>';
  }

  // ---------- 뽑기 연출 ----------
  function draw(n) {
    if (drawing || Date.now() < readyAt) return;
    drawing = true; // 저장은 동기 처리, 결과 창을 닫을 때까지 다음 뽑기를 막는다
    var r = Store.draw(n);
    if (!r.ok) { drawing = false; notice(r.error); return; }
    var refund = 0, fresh = 0;
    r.results.forEach(function (x) { refund += x.refund; if (x.isNew) fresh++; });
    dialog.innerHTML = '<div class="lob-dbox" role="dialog" aria-modal="true" aria-labelledby="lobDrawTitle"><h2 id="lobDrawTitle" tabindex="-1">뽑기 결과</h2><div class="lob-cards' + (n === 1 ? ' one' : '') + '">' +
      r.results.map(function (x, i) {
        var c = char(x.id);
        return '<div class="lob-flip r-' + c.rarity + '" data-i="' + i + '"><div class="lob-inner"><button type="button" class="lob-backface" data-act="reveal" data-v="' + i + '" aria-label="' + (i + 1) + '번째 카드 열기"><i class="lob-stone ' + (i % 2 ? 'w' : 'b') + '"></i></button>' +
          '<div class="lob-front"><span class="lob-art">' + art(x.id) + '</span>' + rank(c.rarity) + '<strong>' + esc(c.name) + '</strong><span class="lob-tag' + (x.isNew ? ' new' : '') + '">' + (x.isNew ? '새 캐릭터' : 'SP +' + x.sp + ', 코인 +' + x.refund) + '</span>' +
          btn('wear', x.id, 'lob-btn', '장착') + '</div></div></div>';
      }).join('') + '</div><p class="lob-sum" role="status"></p><div class="lob-row"><button type="button" class="lob-btn" data-act="skip">건너뛰기</button><button type="button" class="lob-btn main" data-act="done" hidden>확인</button></div></div>';
    dialog.hidden = false;
    dialog.setAttribute('data-sum', '새 캐릭터 ' + fresh + '명' + (refund ? ', 중복 환급 코인 ' + refund : ''));
    syncWear();
    dialog.querySelector('[data-act=skip]').focus({ preventScroll: true });
    if (calm()) { revealAll(); return; }
    r.results.forEach(function (x, i) { timers.push(setTimeout(function () { reveal(i); }, 450 + i * REVEAL_MS)); });
  }
  function reveal(i) {
    var el = dialog.querySelector('.lob-flip[data-i="' + i + '"]');
    if (!el || el.classList.contains('open')) return;
    el.classList.add('open');
    if (!calm()) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (!dialog.querySelector('.lob-flip:not(.open)')) finish();
  }
  function revealAll() {
    clearTimers();
    Array.prototype.forEach.call(dialog.querySelectorAll('.lob-flip'), function (el) { el.classList.add('open'); });
    finish();
  }
  function finish() {
    clearTimers();
    var skip = dialog.querySelector('[data-act=skip]'), ok = dialog.querySelector('[data-act=done]');
    dialog.querySelector('.lob-sum').textContent = dialog.getAttribute('data-sum');
    skip.hidden = true;
    ok.hidden = false;
    ok.disabled = true; // 건너뛰기 연타가 확인까지 눌리지 않게
    dialog.querySelector('h2').focus({ preventScroll: true });
    timers.push(setTimeout(function () { ok.disabled = false; ok.focus({ preventScroll: true }); }, SETTLE_MS));
  }
  function closeDraw() {
    clearTimers();
    dialog.hidden = true;
    dialog.innerHTML = '';
    drawing = false;
    readyAt = Date.now() + SETTLE_MS;
    render();
    body.focus({ preventScroll: true });
  }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function syncWear() {
    var main = Store.get().equipped.main;
    Array.prototype.forEach.call(dialog.querySelectorAll('[data-act=wear]'), function (b) {
      var on = b.getAttribute('data-v') === main;
      b.textContent = on ? '장착 중' : '장착';
      b.setAttribute('aria-pressed', on);
      b.setAttribute('aria-label', char(b.getAttribute('data-v')).name + (on ? ' 장착 중' : ' 장착'));
    });
  }

  function notice(text) {
    live.textContent = text;
    live.classList.add('show');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(function () { live.classList.remove('show'); live.textContent = ''; }, 2600);
  }
  function tell(r, okText) { notice(r.ok ? okText : r.error); }

  // ---------- 입력 ----------
  var ACT = {
    tab: function (v) { if (v === 'inventory') selId = null; go(v); },
    close: function () { close(); },
    account: function () { Account.show(); },
    start: function (v) { close(); if (Lobby.onStart) Lobby.onStart(v); },
    level: function (v) { AiLevel.set(v); render(); },
    limit: function (v) { TurnLimit.set(v); render(); },
    draw: function (v) { draw(Number(v)); },
    reveal: function (v) { reveal(Number(v)); },
    skip: function () { revealAll(); },
    done: function () { closeDraw(); },
    wear: function (v) { tell(Store.equip('main', v), '장착했어요: ' + char(v).name); syncWear(); },
    filter: function (v) { filter = v; render(); },
    detail: function (v) { selId = v; nodeId = null; go('inventory', 'detail'); },
    back: function (v) { go('inventory', v); },
    skills: function (v) { selId = v; nodeId = null; go('inventory', 'skills'); },
    gonode: function (v) { var p = v.split('/'); selId = p[0]; nodeId = p[1]; go('inventory', 'skills'); },
    node: function (v) { nodeId = v; render(); },
    equip: function (v) { var p = v.split('/'); tell(Store.equip(p[0], p[1]), '장착했어요: ' + char(p[1]).name + ' (' + SLOTS[p[0]] + ')'); },
    unequip: function (v) { var p = v.split('/'); tell(Store.equip(p[0], null), SLOTS[p[0]] + ' 장착을 해제했어요.'); },
    skin: function (v) { var p = v.split('/'); tell(Store.setSkin(p[0], p[1]), '스킨을 바꿨어요: ' + skinName(char(p[0]), p[1])); },
    unlock: function (v) { nodeId = v; var n = find(tree(selId), v); tell(Store.unlockNode(selId, v), '해금했어요: ' + (n ? n.name : v)); }
  };
  function onClick(e) {
    var b = e.target.closest('[data-act]');
    if (!b || !root.contains(b) || b.disabled) return;
    ACT[b.getAttribute('data-act')](b.getAttribute('data-v'));
  }
  function onKey(e) {
    e.stopPropagation(); // 뒤에 있는 바둑판 단축키가 반응하지 않게
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return; }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!dialog.hidden) { if (dialog.querySelector('[data-act=done]').hidden) revealAll(); else closeDraw(); }
      else if (tab === 'inventory' && view === 'skills') go('inventory', 'detail');
      else close();
    } else if (e.key === 'Tab') {
      var box = dialog.hidden ? root : dialog;
      var f = Array.prototype.filter.call(box.querySelectorAll('button:not(:disabled)'), function (b) { return b.offsetParent && getComputedStyle(b).visibility !== 'hidden'; });
      if (!f.length) { e.preventDefault(); return; }
      var i = f.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    }
  }

  // ---------- 열기/닫기 ----------
  function build() {
    root = document.createElement('div');
    root.id = 'lobby';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', '오목 로비');
    root.innerHTML = '<header class="lob-head"><h1>五目</h1><nav class="lob-nav" aria-label="로비">' +
      [['home', '홈'], ['gacha', '뽑기'], ['inventory', '인벤토리']].map(function (t) { return btn('tab', t[0], '', t[1]); }).join('') +
      '</nav><span class="lob-purse" role="img"></span>' + (hasAccount() ? btn('account', '', 'lob-btn lob-acc', '') : '') + btn('close', '', 'lob-btn', '바둑판 보기') + '</header><main class="lob-body" tabindex="-1"></main>' +
      '<div class="lob-notice" role="status"></div><div class="lob-draw" hidden></div>';
    body = root.querySelector('.lob-body');
    dialog = root.querySelector('.lob-draw');
    live = root.querySelector('.lob-notice');
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);
  }
  function open(t) {
    if (!root) build();
    if (!opened) {
      opened = true;
      lastFocus = document.activeElement;
      oldOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';
      document.body.appendChild(root);
      unsub = Store.subscribe(render);
    }
    if (drawing) return;
    selId = null; nodeId = null;
    go(t === 'gacha' || t === 'inventory' ? t : 'home');
    body.focus({ preventScroll: true });
  }
  function close() {
    if (!opened) return;
    clearTimers();
    dialog.hidden = true;
    dialog.innerHTML = '';
    drawing = false;
    opened = false;
    unsub();
    root.parentNode.removeChild(root);
    document.documentElement.style.overflow = oldOverflow;
    if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    if (Lobby.onClose) Lobby.onClose();
  }

  return { open: open, close: close, isOpen: function () { return opened; }, refresh: render, onStart: null, onClose: null };
})();
