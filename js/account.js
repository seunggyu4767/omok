// 계정: 아이디+비밀번호 로그인, 저장 데이터를 공개 저장소(mantledb.sh)에 암호화해서 보관.
// 비밀번호는 어디에도 보내거나 저장하지 않는다. 비밀번호로 만든 값이 저장 위치와 암호 열쇠가 된다.
var Account = (function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var KEY = 'omok.account', API = 'https://mantledb.sh/v2/', ROUNDS = 300000;
  var sess = null;     // { uid: 저장 위치, name, key: 암호 열쇠, rev: 마지막으로 맞춘 클라우드 버전, synced: 그때의 내용 }
  var stored = false;  // 로그인이 이 기기에 저장돼 있는지
  var choice = null;   // 이 기기와 클라우드 저장이 다를 때 { sess, cloud }
  var state = 'off', busy = false, timer = 0, queue = Promise.resolve();
  var box = null, tabNew = false, lastFocus = null, msg = '';

  function enabled() { return !!(root.crypto && root.crypto.subtle && root.fetch); }
  function canon(v) { // 키 순서와 무관한 비교용
    if (Array.isArray(v)) return '[' + v.map(canon).join() + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join() + '}';
    return JSON.stringify(v);
  }
  function mine() { return canon(Store.get()); }
  function isFresh() { var s = Store.get(); return s.coins === 100 && !Object.keys(s.owned).length; }
  function remember() {
    try { if (sess) root.localStorage.setItem(KEY, JSON.stringify(sess)); else root.localStorage.removeItem(KEY); stored = !!sess; } catch (e) { stored = false; /* 저장이 막히면 이번 접속 동안만 로그인 */ }
  }
  function follow() { // 다른 탭에서 로그아웃하거나 계정을 바꿨으면 따라간다. 아직 같은 계정이면 true
    if (!sess || !stored) return !!sess;
    var now = recall();
    if (now && now.uid === sess.uid) return true;
    clearTimeout(timer); timer = 0; choice = null; sess = now; stored = !!now; set(now ? 'ok' : 'out');
    return false;
  }
  function recall() {
    try {
      var s = JSON.parse(root.localStorage.getItem(KEY));
      return s && typeof s.uid === 'string' && typeof s.key === 'string' ? s : null;
    } catch (e) { return null; }
  }

  // ---------- 통신 ----------
  function fail(code, text) { var e = new Error(text || code); e.code = code; e.text = text; return e; }
  function call(path, body, keep) { // 없으면 null
    return root.fetch(API + path, body ? { method: 'POST', keepalive: !!keep, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' })
      .catch(function () { throw fail('NETWORK', '인터넷에 연결할 수 없어요. 연결을 확인하고 다시 해 주세요.'); })
      .then(function (r) {
        if (r.status === 404 && !body) return null;
        if (r.status === 429) throw fail('LIMIT', '요청이 너무 많았어요. 잠시 뒤에 다시 해 주세요.');
        if (!r.ok) throw fail('HTTP_' + r.status, '저장 서버가 응답하지 않아요. 잠시 뒤에 다시 해 주세요.');
        return r.json();
      });
  }
  function bytes(t) { return new TextEncoder().encode(t); }
  function b64(buf) { var o = ''; new Uint8Array(buf).forEach(function (c) { o += String.fromCharCode(c); }); return btoa(o); }
  function unb64(t) { return Uint8Array.from(atob(t), function (c) { return c.charCodeAt(0); }); }
  function hex(buf) { return Array.from(new Uint8Array(buf), function (c) { return (c < 16 ? '0' : '') + c.toString(16); }).join(''); }
  function derive(id, pw) {
    var S = root.crypto.subtle;
    return S.importKey('raw', bytes(pw), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return S.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes('omok-account:' + id), iterations: ROUNDS }, k, 512);
    }).then(function (b) { return { uid: 'omok-' + hex(b.slice(0, 24)), name: id, key: b64(b.slice(32)), rev: null, synced: '' }; });
  }
  function aes(s, use) { return root.crypto.subtle.importKey('raw', unb64(s.key), 'AES-GCM', false, [use]); }
  function idPath(id) { return root.crypto.subtle.digest('SHA-256', bytes('omok-id:' + id)).then(function (b) { return 'omok-id-' + hex(b).slice(0, 40) + '/taken'; }); }
  function pull(s) {
    return call(s.uid + '/save').then(function (d) {
      if (!d) return null;
      return aes(s, 'decrypt').then(function (k) { return root.crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(d.iv) }, k, unb64(d.data)); })
        .then(function (b) { return { rev: d.rev, save: Store.clean(JSON.parse(new TextDecoder().decode(b))) }; })
        .catch(function () { throw fail('BROKEN', '계정 저장을 읽을 수 없어요.'); });
    });
  }
  function push(s) { // 마지막으로 본 버전일 때만 덮어쓴다. 다른 기기의 진행을 지우지 않게
    var data = Store.get(), text = JSON.stringify(data), iv = root.crypto.getRandomValues(new Uint8Array(12)), rev = hex(root.crypto.getRandomValues(new Uint8Array(8)));
    return call(s.uid + '/save').then(function (d) {
      if ((d ? d.rev : null) !== s.rev) throw fail('CONFLICT');
      return aes(s, 'encrypt');
    }).then(function (k) { return root.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, bytes(text)); })
      .then(function (b) { return call(s.uid + '/save', { rev: rev, iv: b64(iv), data: b64(b) }, true); })
      .then(function () { s.rev = rev; s.synced = canon(JSON.parse(text)); });
  }

  // ---------- 동기화 ----------
  function set(st, m) { state = st; msg = m || ''; if (box) paint(); if (Account.onChange) Account.onChange(); }
  function adopt(s, cloud) { s.rev = cloud.rev; s.synced = canon(cloud.save); sess = s; remember(); Store.replace(cloud.save); }
  function once(fn) { queue = queue.then(fn, fn); return queue; } // 요청이 겹치지 않게 한 줄로
  function settle(s, first) { // 기기와 클라우드를 맞춘다
    return pull(s).then(function (cloud) {
      if (!first && !follow()) return;
      if (!cloud) { s.rev = null; return push(s).then(function () { sess = s; remember(); set('ok'); }); }
      var here = mine(), there = canon(cloud.save);
      if (here === there || (first ? isFresh() : here === s.synced)) { adopt(s, cloud); set('ok'); return; }
      if (!first && cloud.rev === s.rev) return push(s).then(function () { remember(); set('ok'); });
      choice = { sess: s, cloud: cloud }; set('choose'); show();
    });
  }
  function trouble(e) { set('error', e.text || '클라우드에 저장하지 못했어요.'); }
  function flush() {
    clearTimeout(timer); timer = 0;
    return once(function () {
      if (!follow() || choice) return;
      var now = recall(); if (now && now.uid === sess.uid) { sess.rev = now.rev; sess.synced = now.synced; } // 다른 탭이 먼저 올렸을 수 있다
      if (mine() === sess.synced) { if (state !== 'ok') set('ok'); return; }
      return push(sess).then(function () { if (follow()) { remember(); set('ok'); } }, function (e) { if (e.code === 'CONFLICT') return settle(sess).catch(trouble); trouble(e); });
    });
  }
  function checkId(id, pw, pw2) {
    if (!/^[a-z0-9_]{4,16}$/.test(id)) return '아이디는 영어 소문자, 숫자, _로 4~16자예요.';
    if (pw.length < 8) return '비밀번호는 8자 이상이어야 해요.';
    if (pw2 !== undefined && pw !== pw2) return '비밀번호 두 개가 서로 달라요.';
    return '';
  }
  function signUp(id, pw) {
    return idPath(id).then(function (path) {
      return call(path).then(function (used) {
        if (used) throw fail('EXISTS', '이미 있는 아이디예요. 로그인해 보세요.');
        return derive(id, pw);
      }).then(function (s) { return once(function () { return settle(s, true); }); })
        .then(function () { return call(path, { v: 1 }).catch(function () { /* 중복 표시만 빠질 뿐 계정은 쓸 수 있다 */ }); });
    });
  }
  function signIn(id, pw) {
    return derive(id, pw).then(function (s) {
      return call(s.uid + '/save').then(function (d) {
        if (!d) throw fail('WRONG', '아이디나 비밀번호가 맞지 않아요.');
        return once(function () { return settle(s, true); });
      });
    });
  }
  function pick(useCloud) {
    var c = choice; if (!c) return Promise.resolve();
    choice = null;
    if (useCloud) { adopt(c.sess, c.cloud); set('ok'); return Promise.resolve(); }
    c.sess.rev = c.cloud.rev;
    return once(function () { return push(c.sess).then(function () { sess = c.sess; remember(); set('ok'); }); }).catch(function (e) {
      if (e.code === 'CONFLICT') return settle(c.sess, !sess);
      choice = c; throw e;
    });
  }
  function signOut() { // 못 올린 진행이 있으면 로그아웃하지 않는다
    return flush().then(function () {
      if (!sess) return;
      if (choice || mine() !== sess.synced) throw fail('UNSAVED', '아직 클라우드에 저장하지 못한 진행이 있어요. 인터넷 연결을 확인하고 다시 해 주세요.');
      sess = null; remember(); Store.replace(null); set('out');
    });
  }

  // ---------- 창 ----------
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function brief(s) { return '코인 ' + s.coins.toLocaleString('ko-KR') + ', 캐릭터 ' + Object.keys(s.owned).length + '명'; }
  function paint() {
    var h, keep = box.querySelector('[name=id]'), id = keep ? keep.value : '';
    if (choice) {
      h = '<h2 tabindex="-1">어떤 저장으로 이어 할까요?</h2><p>이 기기와 계정의 진행이 서로 달라요. 고르지 않은 쪽은 사라져요.</p>' +
        '<button type="button" class="lob-btn main" data-a="cloud">계정 저장<small>' + esc(brief(choice.cloud.save)) + '</small></button>' +
        '<button type="button" class="lob-btn" data-a="local">이 기기 저장<small>' + esc(brief(Store.get())) + '</small></button>';
    } else if (sess) {
      h = '<h2 tabindex="-1">' + esc(sess.name) + '</h2><p>' + (state === 'error' ? '아직 클라우드에 저장하지 못했어요.' : '코인과 캐릭터가 계정에 자동으로 저장돼요.') + '</p>' +
        (state === 'error' ? '<button type="button" class="lob-btn main" data-a="retry">다시 저장</button>' : '') + '<button type="button" class="lob-btn" data-a="out">로그아웃</button>';
    } else {
      h = '<h2 tabindex="-1">' + (tabNew ? '계정 만들기' : '로그인') + '</h2><p>코인과 캐릭터를 계정에 저장하고 다른 기기에서 이어 해요.</p>' +
        '<form><label>아이디<input name="id" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="16" value="' + esc(id) + '"></label>' +
        '<label>비밀번호<input name="pw" type="password" autocomplete="' + (tabNew ? 'new' : 'current') + '-password" maxlength="128"></label>' +
        (tabNew ? '<label>비밀번호 확인<input name="pw2" type="password" autocomplete="new-password" maxlength="128"></label><p class="acc-tip">비밀번호를 잊으면 찾을 수 없으니 꼭 적어 두세요. 무료 저장소라 언젠가 저장이 사라질 수 있어요.</p>' : '') +
        '<button class="lob-btn main">' + (tabNew ? '계정 만들기' : '로그인') + '</button></form><button type="button" class="acc-link" data-a="swap">' + (tabNew ? '이미 계정이 있어요' : '새 계정 만들기') + '</button>';
    }
    box.firstChild.innerHTML = h + '<p class="acc-msg" role="alert">' + esc(msg) + '</p><button type="button" class="acc-link" data-a="close">닫기</button>';
    lock();
  }
  function lock() { Array.prototype.forEach.call(box.querySelectorAll('button,input'), function (b) { b.disabled = busy && b.getAttribute('data-a') !== 'close'; }); }
  function say(t) { msg = t; if (box) box.querySelector('.acc-msg').textContent = t; }
  function run(fn, done) {
    if (busy) return;
    busy = true; say('잠시만요…'); lock();
    fn().then(function () { busy = false; msg = ''; if (box) { if (done && !choice) hide(); else paint(); } }, function (e) { busy = false; if (box) { lock(); say(e.text || '문제가 생겼어요. 다시 해 주세요.'); } });
  }
  function show() {
    if (typeof document === 'undefined' || !enabled()) return;
    if (!box) {
      lastFocus = document.activeElement;
      box = document.createElement('div'); box.id = 'account'; box.innerHTML = '<div class="acc-card" role="dialog" aria-modal="true" aria-label="계정"></div>';
      box.addEventListener('click', function (e) {
        var b = e.target.closest('[data-a]'), a = b && b.getAttribute('data-a');
        if (a === 'close') hide();
        else if (a === 'swap') { tabNew = !tabNew; msg = ''; paint(); box.querySelector('[name=id]').focus(); }
        else if (a === 'cloud' || a === 'local') run(function () { return pick(a === 'cloud'); }, true);
        else if (a === 'retry') run(flush);
        else if (a === 'out') run(signOut, true);
      });
      box.addEventListener('submit', function (e) {
        e.preventDefault();
        var f = e.target, id = f.elements.id.value.trim().toLowerCase(), pw = f.elements.pw.value;
        var bad = checkId(id, pw, tabNew ? f.elements.pw2.value : undefined);
        if (bad) { say(bad); return; }
        run(function () { return tabNew ? signUp(id, pw) : signIn(id, pw); }, true);
      });
      box.addEventListener('keydown', function (e) {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); hide(); }
        if (e.key === 'Tab') {
          var f = box.querySelectorAll('button:not(:disabled),input:not(:disabled)'), i = Array.prototype.indexOf.call(f, document.activeElement);
          if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
        }
      });
      document.body.appendChild(box);
    }
    paint();
    (box.querySelector('input') || box.querySelector('h2')).focus();
  }
  function hide() {
    if (!box) return;
    if (choice && !sess) { choice = null; state = 'out'; } // 고르지 않고 닫으면 로그인 취소
    box.remove(); box = null; msg = '';
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
    if (Account.onChange) Account.onChange();
  }

  function start() {
    if (!enabled()) return Promise.resolve();
    sess = recall(); stored = !!sess; state = sess ? 'ok' : 'out';
    Store.subscribe(function () { if (sess && !choice && mine() !== sess.synced) { clearTimeout(timer); timer = setTimeout(flush, 1200); } });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && timer) flush(); });
      root.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) follow(); });
      root.addEventListener('online', function () { if (sess) flush(); });
    }
    return sess ? once(function () { return settle(sess).catch(trouble); }) : Promise.resolve();
  }
  return {
    enabled: enabled, start: start, show: show, signUp: signUp, signIn: signIn, signOut: signOut, flush: flush, pick: pick, checkId: checkId, onChange: null,
    info: function () { return { state: state, name: sess ? sess.name : null, choosing: !!choice }; }
  };
})();
if (typeof module !== 'undefined') module.exports = Account;
