/* 同频 前端 */
let ME = null;
let pollTimer = null;

/* 部署环境适配：GitHub Pages 等静态托管通过 ?api= 或 backend.json 找后端 */
const HASHMODE = location.hostname.endsWith('.github.io') || new URLSearchParams(location.search).has('hash');
let API_BASE = (function () {
  const q = new URLSearchParams(location.search).get('api');
  if (q) return q.replace(/\/$/, '');
  return '';
})();
async function loadConfig() {
  if (API_BASE || !HASHMODE) return;
  try {
    const r = await fetch('backend.json?t=' + Date.now(), { cache: 'no-store' });
    const j = await r.json();
    if (j && j.api) { API_BASE = String(j.api).replace(/\/$/, ''); return; }
  } catch (e) {}
  API_BASE = 'https://cst-spam-raid-upc.trycloudflare.com';
}
function asset(u) { return u ? (String(u).charAt(0) === '/' ? API_BASE + u : String(u)) : ''; }
function pubUrl(p) { return HASHMODE ? location.origin + location.pathname + '#' + p : location.origin + p; }
function link(p) { return HASHMODE ? '#' + p : p; }
function getToken() { try { return localStorage.getItem('tp_token') || ''; } catch (e) { return ''; } }
function setToken(t) { try { t ? localStorage.setItem('tp_token', t) : localStorage.removeItem('tp_token'); } catch (e) {} }

const app = () => document.getElementById('app');
const nav = () => document.getElementById('nav-links');

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200);
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function money(n) { return '¥' + (Math.round(Number(n) * 100) / 100).toFixed(2); }

/* WGS84 <-> GCJ-02（腾讯/高德底图用 GCJ 坐标） */
const _PI = 3.141592653589793, _A = 6378245.0, _EE = 0.00669342162296594323;
const _sin = deg => Math.sin(deg * _PI / 180);
function _outOfChina(lat, lng) { return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271; }
function _tLat(x, y) {
  let r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  r += (20 * _sin(6 * x) + 20 * _sin(2 * x)) * 2 / 3;
  r += (20 * _sin(y) + 40 * _sin(y / 3)) * 2 / 3;
  r += (160 * _sin(y / 12) + 320 * _sin(y / 30)) * 2 / 3;
  return r;
}
function _tLng(x, y) {
  let r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  r += (20 * _sin(6 * x) + 20 * _sin(2 * x)) * 2 / 3;
  r += (20 * _sin(x) + 40 * _sin(x / 3)) * 2 / 3;
  r += (150 * _sin(x / 12) + 300 * _sin(x / 30)) * 2 / 3;
  return r;
}
function _delta(lat, lng) {
  const x = lng - 105, y = lat - 35;
  let dLat = _tLat(x, y), dLng = _tLng(x, y);
  const radLat = lat * _PI / 180;
  let magic = Math.sin(radLat); magic = 1 - _EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180) / ((_A * (1 - _EE)) / (magic * sqrtMagic) * _PI);
  dLng = (dLng * 180) / (_A / sqrtMagic * Math.cos(radLat) * _PI);
  return [dLat, dLng];
}
function wgs2gcj(lat, lng) { if (_outOfChina(lat, lng)) return [lat, lng]; const d = _delta(lat, lng); return [lat + d[0], lng + d[1]]; }
function gcj2wgs(lat, lng) { if (_outOfChina(lat, lng)) return [lat, lng]; const d = _delta(lat, lng); return [lat - d[0], lng - d[1]]; }
function baseLayer(m) {
  let errs = 0, swapped = false;
  const t = L.tileLayer('https://rt{s}.map.gtimg.com/tile?z={z}&x={x}&y={y}&styleid=1000&version=1', {
    subdomains: ['0', '1', '2', '3'], maxZoom: 18, tms: true, attribution: '腾讯地图'
  });
  t.on('tileerror', () => {
    errs++;
    if (errs >= 3 && !swapped) {
      swapped = true;
      m.removeLayer(t);
      const a = L.tileLayer('https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}', {
        subdomains: ['1', '2', '3', '4'], maxZoom: 18, attribution: '高德地图'
      });
      a.addTo(m);
      const el = m.getContainer().parentElement;
      if (el && !el.querySelector('.map-warn')) el.insertAdjacentHTML('afterbegin', '<p class="muted map-warn" style="margin:0 0 8px">已自动切换到备用底图。</p>');
    }
  });
  t.addTo(m);
  return t;
}

async function api(path, method = 'GET', body) {
  try {
    const headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    const tk = getToken();
    if (tk) headers['Authorization'] = 'Bearer ' + tk;
    const r = await fetch(API_BASE + path, {
      method, headers,
      body: body ? JSON.stringify(body) : undefined, credentials: 'include'
    });
    const j = await r.json();
    if (!j.ok) toast(j.error?.message || '操作失败');
    return j;
  } catch (e) { toast('网络异常，请重试'); return { ok: false }; }
}

async function apiSilent(path) {
  try {
    const headers = {};
    const tk = getToken();
    if (tk) headers['Authorization'] = 'Bearer ' + tk;
    const r = await fetch(API_BASE + path, { headers, credentials: 'include' });
    return await r.json();
  } catch (e) { return { ok: false }; }
}

function renderNav() {
  if (!ME) { nav().innerHTML = '<a class="btn-sm" href="' + link('/') + '">首页</a>'; return; }
  nav().innerHTML = '<a class="btn-sm" href="' + link('/') + '">首页</a><a class="btn-sm" href="' + link('/settings') + '">设置中心</a>';
}

function curPath() {
  if (HASHMODE) { const h = location.hash.replace(/^#/, ''); return h || '/'; }
  return location.pathname;
}
function go(p) {
  if (HASHMODE) { location.hash = '#' + p; return; }
  history.pushState({}, '', p); route();
}
if (HASHMODE) window.addEventListener('hashchange', route);
window.addEventListener('popstate', route);

/* 顶栏进度条 + 进场动画 + 导航高亮 */
let barMinUntil = 0;
function startBar() {
  const b = document.getElementById('routebar');
  if (!b) return;
  barMinUntil = Date.now() + 320;
  b.classList.add('on');
}
function stopBar() {
  const b = document.getElementById('routebar');
  if (!b) return;
  const wait = Math.max(0, barMinUntil - Date.now());
  setTimeout(() => b.classList.remove('on'), wait + 120);
}
function highlightNav(p) {
  document.querySelectorAll('#nav-links a').forEach(a => {
    const href = a.getAttribute('href') || '';
    const target = href.replace(/^.*#/, '') || '/';
    const active = target === '/' ? (p === '/' || p === '') : p.startsWith(target);
    a.classList.toggle('on', active);
  });
}
function animateIn(nodes) {
  const arr = [...nodes].filter(n => n.nodeType === 1 && !n.classList.contains('tab-pill'));
  arr.forEach((n, i) => {
    n.classList.add('enter');
    if (i) n.style.animationDelay = Math.min(i, 5) * 55 + 'ms';
  });
}
(function watchApp() {
  const el = app();
  if (!el || !window.MutationObserver) return;
  new MutationObserver(muts => {
    muts.forEach(m => {
      if (m.type !== 'childList') return;
      animateIn(m.addedNodes);
    });
  }).observe(el, { childList: true });
})();

function route() {
  if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
  const p = curPath();
  highlightNav(p);
  startBar();
  try {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) {}
  const done = () => stopBar();
  let pr;
  try {
    pr = dispatch(p);
  } catch (e) {
    console.error(e);
    app().innerHTML = '<div class="panel">页面出错了，<a href="' + link('/') + '">回首页</a></div>';
  }
  Promise.resolve(pr).then(done, done);
}

function dispatch(p) {
  if (p === '/' || p === '') return ME ? viewHome() : viewAuth();
  if (p === '/game') return viewGame();
  if (p === '/settings') return viewSettings();
  if (p === '/shop') return viewShop();
  if (p === '/activity') return viewActivity();
  if (p === '/ledger') return viewLedger();
  if (p.startsWith('/shop/')) return viewPublicShop(p.slice(6));
  if (p.startsWith('/a/')) {
    const parts = p.slice(3).split('/');
    return viewPublicActivity(parts[0], parts[1] === 'checkin');
  }
  app().innerHTML = '<div class="panel">页面不存在，<a href="' + link('/') + '">回首页</a></div>';
}

/* ---------- 登录 ---------- */
function viewAuth() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('tp_remember') || 'null'); } catch (e) { saved = null; }
  const hasSaved = !!(saved && saved.u);
  app().innerHTML = `
  <div class="auth panel">
    <div class="auth-head">
      <span class="logo">同</span>
      <div>
        <h1>同频</h1>
        <p class="muted">宿舍小圈子的多合一站点：卧底游戏、探店、活动、账本</p>
      </div>
    </div>
    <div class="tabs" id="tabs"><span class="tab-pill"></span>
      <div class="tab on" id="t-login">登录</div>
      <div class="tab" id="t-reg">注册</div>
    </div>
    <label>用户名</label><input id="u" placeholder="3-20 位字母数字下划线" autocomplete="username">
    <div id="nick-wrap" class="nick-wrap"><label>昵称</label><input id="nick" placeholder="别人看到的名字"></div>
    <label>密码</label><input id="p" type="password" placeholder="至少 6 位" autocomplete="current-password">
    <label class="check" style="margin-top:14px">
      <input type="checkbox" id="remember">
      <span>记住账号密码，下次自动填好</span>
    </label>
    <div class="row" style="margin-top:16px">
      <button class="btn block" id="go">登录</button>
    </div>
    <p class="muted" id="remember-hint" style="font-size:12px;margin:10px 0 0">
      ${hasSaved ? '已记住 ' + esc(saved.u) + '，<a href="#" id="forget">清除</a>' : '密码只保存在这台设备的浏览器里，公用电脑不建议勾选。'}
    </p>
  </div>`;
  let mode = 'login';
  const uEl = document.getElementById('u'), pEl = document.getElementById('p'), rem = document.getElementById('remember');
  if (hasSaved) { uEl.value = saved.u; pEl.value = saved.p || ''; rem.checked = true; }

  const t1 = document.getElementById('t-login'), t2 = document.getElementById('t-reg'), tabsEl = document.getElementById('tabs');
  const setTab = i => {
    tabsEl.style.setProperty('--x', i);
    mode = i ? 'reg' : 'login';
    t1.classList.toggle('on', !i); t2.classList.toggle('on', !!i);
    document.getElementById('nick-wrap').classList.toggle('open', !!i);
    document.getElementById('go').textContent = i ? '注册并进入' : '登录';
  };
  t1.onclick = () => setTab(0);
  t2.onclick = () => setTab(1);

  const forget = document.getElementById('forget');
  if (forget) forget.onclick = (e) => {
    e.preventDefault();
    localStorage.removeItem('tp_remember');
    uEl.value = ''; pEl.value = ''; rem.checked = false;
    document.getElementById('remember-hint').innerHTML = '已清除记忆的账号。';
  };

  document.getElementById('go').onclick = async () => {
    const username = uEl.value.trim();
    const password = pEl.value;
    if (!username || !password) return toast('请填写用户名和密码');
    const path = mode === 'login' ? '/api/login' : '/api/register';
    const body = mode === 'login' ? { username, password } : { username, password, nickname: document.getElementById('nick').value.trim() || username };
    const r = await api(path, 'POST', body);
    if (r.ok) {
      if (rem.checked) localStorage.setItem('tp_remember', JSON.stringify({ u: username, p: password }));
      else localStorage.removeItem('tp_remember');
      setToken(r.data.token || '');
      ME = r.data; renderNav(); toast('欢迎回来'); go('/');
    }
  };
  document.getElementById('u').addEventListener('keydown', e => { if (e.key === 'Enter') pEl.focus(); });
  document.getElementById('p').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('go').click(); });
}

/* ---------- 首页 ---------- */
function viewHome() {
  const cards = [
    { i: '🎭', t: '谁是卧底', d: '建房发房间码，同学进来开一局', p: '/game', c: 'card-a', k: 'game', s: '4-10 人' },
    { i: '📍', t: '探店打卡', d: '记下吃过的店，地图上看足迹', p: '/shop', c: 'card-b', k: 'shop', s: '…' },
    { i: '📣', t: '活动报名', d: '发活动，扫码报名和签到', p: '/activity', c: 'card-c', k: 'activity', s: '…' },
    { i: '💰', t: '共享账本', d: '宿舍 AA，自动算清谁欠谁', p: '/ledger', c: 'card-d', k: 'ledger', s: '…' }
  ];
  app().innerHTML = `
    <div class="hero">
      <div class="avatar">
        ${ME.avatar ? `<img src="${esc(asset(ME.avatar))}" alt="">` : esc((ME.nickname || '?')[0])}
      </div>
      <div>
        <p class="eyebrow">WELCOME BACK</p>
        <h1>你好，${esc(ME.nickname)}</h1>
      </div>
    </div>
    <p class="muted">挑一个开始，所有记录都在你自己的服务器上。</p>
    <div class="grid">
      ${cards.map(c => `<a class="card ${c.c}" href="${link(c.p)}">
        <span class="card-stat" id="st-${c.k}">${c.s}</span>
        <div class="ico">${c.i}</div><h3>${c.t}</h3><small>${c.d}</small>
        <span class="card-cta">进入<i>→</i></span></a>`).join('')}
    </div>`;

  (async () => {
    try {
      const [sk, sl, sa] = await Promise.all([apiSilent('/api/checkins'), apiSilent('/api/ledgers'), apiSilent('/api/activities')]);
      const put = (k, n, unit) => { const el = document.getElementById('st-' + k); if (el && n) el.textContent = n + ' ' + unit; };
      if (sk.ok) put('shop', (sk.data || []).length, '家');
      if (sl.ok) put('ledger', (sl.data || []).length, '本');
      if (sa.ok) put('activity', (sa.data || []).length, '场');
    } catch (e) {}
  })();
}

/* ---------- 谁是卧底 ---------- */
async function viewGame() {
  if (!ME) return viewAuth();
  const p = curPath();
  const code = new URLSearchParams(p.includes('?') ? p.slice(p.indexOf('?') + 1) : location.search).get('code');
  if (code) return renderRoom(code);
  app().innerHTML = `
    <h1>谁是卧底</h1>
    <p class="muted">4-10 人一局，房主开局后按顺序描述，再一起投票。</p>
    <div class="two">
      <div class="panel">
        <h3>创建房间</h3>
        <p class="muted" style="margin-bottom:14px">创建后把 6 位房间码发给同学。</p>
        <button class="btn" id="create">建房</button>
      </div>
      <div class="panel">
        <h3>加入房间</h3>
        <label>房间码</label>
        <div class="row"><input id="code" placeholder="如 A3F7K9" style="flex:1;text-transform:uppercase;letter-spacing:.12em"><button class="btn ghost" id="join" style="flex:none">加入</button></div>
      </div>
    </div>`;
  document.getElementById('create').onclick = async () => {
    const r = await api('/api/game/rooms', 'POST', {});
    if (r.ok) go('/game?code=' + r.data.code);
  };
  document.getElementById('join').onclick = async () => {
    const c = document.getElementById('code').value.trim().toUpperCase();
    if (!c) return toast('请输入房间码');
    const r = await api('/api/game/join', 'POST', { code: c });
    if (r.ok) go('/game?code=' + c);
  };
}

async function renderRoom(code) {
  const r = await api('/api/game/rooms/' + code);
  if (!r.ok) {
    app().innerHTML = `<div class="panel"><h3>房间 ${esc(code)}</h3><p class="muted">房间不存在或已解散。</p><button class="btn ghost" onclick="go('/game')">返回</button></div>`;
    return;
  }
  const d = r.data;
  const me = d.players.find(p => p.user_id === d.me);
  const cur = d.players.find(p => p.ord === d.turn);
  const alive = d.players.filter(p => p.alive);
  const canDescribe = d.phase === 'speaking' && cur && cur.user_id === d.me;
  const canVote = d.phase === 'voting' && me && me.alive;
  const isHost = d.host_id === d.me;

  let banner = '';
  if (d.winner) banner = `<div class="turn">游戏结束：<b>${d.winner === 'spy' ? '卧底获胜' : '平民获胜'}</b>。平民词「${esc(d.wc)}」，卧底词「${esc(d.ws)}」。</div>`;
  else if (d.phase === 'waiting') banner = `<div class="turn">等房间里满 4 人再开局，把房间码 <b>${esc(code)}</b> 发群里。</div>`;
  else if (d.phase === 'speaking') banner = `<div class="turn">第 ${d.round_no} 轮发言，轮到 <b>${esc(cur ? cur.nickname : '')}</b>${canDescribe ? '（你）' : ''}。</div>`;
  else banner = `<div class="turn">投票阶段，选出你认为是卧底的人。</div>`;

  app().innerHTML = `
    <h1>房间 ${esc(code)}</h1>
    ${banner}
    ${me && d.phase !== 'waiting' ? `<div class="panel"><h3>你的身份</h3><p>${d.winner ? '已公开' : (me.spy === 1 ? '你是<b>卧底</b>' : '你是<b>平民</b>')}，你的词是「<b>${esc(me.word || '')}</b>」</p></div>` : ''}
    <div class="room">
      <div class="panel">
        <h3>玩家（${d.players.length}）</h3>
        <div class="list">
          ${d.players.map(p => `<div class="item"><div><b>${esc(p.nickname)}</b>${p.user_id === d.me ? '（你）' : ''}
            ${p.alive ? '' : '<span class="chip out">已出局</span>'}
            ${!p.alive || d.winner ? `<span class="chip">${p.spy === 1 ? '卧底' : '平民'}</span>` : ''}
            ${p.desc ? `<div class="meta">“${esc(p.desc)}”</div>` : ''}</div>
            <div class="meta">#${p.ord}</div></div>`).join('')}
        </div>
        ${d.phase === 'waiting' && isHost ? '<button class="btn" id="start">开局</button>' : ''}
        ${isHost ? '<button class="btn ghost sm" id="dissolve" style="margin-left:8px">解散房间</button>' : ''}
      </div>
      <div class="panel">
        ${canDescribe ? `<h3>轮到你描述</h3><p class="muted">一句话，别把词说太明白。</p>
          <textarea id="desc" placeholder="比如：夏天必备，冰的最好喝"></textarea>
          <button class="btn" id="send" style="margin-top:10px">提交描述</button>` : ''}
        ${canVote ? `<h3>投票</h3><p class="muted">选了不能改，所有人投完自动结算。</p>
          <div class="list">${alive.filter(p => p.user_id !== d.me).map(p => `<div class="item"><b>${esc(p.nickname)}</b><button class="btn ghost sm" data-vote="${p.user_id}">投他</button></div>`).join('')}</div>` : ''}
        ${!canDescribe && !canVote && !d.winner ? `<h3>等待中</h3><p class="muted">页面每 2 秒自动刷新，等其他人操作。</p>` : ''}
        ${d.winner ? `<button class="btn" onclick="go('/game')">再来一局</button>` : ''}
      </div>
    </div>`;

  const s = document.getElementById('start');
  if (s) s.onclick = async () => { const x = await api(`/api/game/rooms/${code}/start`, 'POST', {}); if (x.ok) toast('开局了'); renderRoom(code); };
  const dz = document.getElementById('dissolve');
  if (dz) dz.onclick = async () => { if (!confirm('确定解散房间？')) return; const x = await api(`/api/game/rooms/${code}/dissolve`, 'POST', {}); if (x.ok) go('/game'); };
  const send = document.getElementById('send');
  if (send) send.onclick = async () => {
    const text = document.getElementById('desc').value.trim();
    if (!text) return toast('先写一句描述');
    const x = await api(`/api/game/rooms/${code}/describe`, 'POST', { text });
    if (x.ok) renderRoom(code);
  };
  document.querySelectorAll('[data-vote]').forEach(b => b.onclick = async () => {
    const x = await api(`/api/game/rooms/${code}/vote`, 'POST', { target: Number(b.dataset.vote) });
    if (x.ok) { toast('已投票'); renderRoom(code); }
  });
  if (!d.winner && d.phase !== 'waiting') pollTimer = setTimeout(() => renderRoom(code), 2500);
}

/* ---------- 设置中心 ---------- */
async function viewSettings() {
  if (!ME) return viewAuth();
  const [r, pr] = await Promise.all([api('/api/me'), api('/api/profile')]);
  const d = pr.data || { bio: '', color: '#2f9e79', slug: null, views: 0 };
  const slug = (r.data && r.data.slug) || d.slug;
  const ava = (r.data && r.data.avatar) || ME.avatar || null;
  app().innerHTML = `
    <a class="back" href="${link('/')}"><span>←</span> 返回首页</a>
    <h1>设置中心</h1>
    <p class="muted">账号资料、密码和分享链接都在这里改。</p>

    <div class="panel">
      <h3>账号资料</h3>
      <label>头像</label>
      <div class="row" style="align-items:center;gap:16px">
        <span class="avatar-box">
          <span id="ava-prev" class="avatar lg">${ava ? `<img src="${esc(asset(ava))}" alt="">` : esc((ME.nickname || '?')[0])}</span>
          <span class="cam">📷</span>
        </span>
        <div style="flex:1;min-width:160px">
          <button class="btn ghost sm" id="pick-ava">选择照片</button>
          <p class="muted" style="font-size:12px;margin:8px 0 0">从本地选 jpg / png，自动居中裁成方形。</p>
        </div>
        <input type="file" id="ava-file" accept="image/*" style="display:none">
      </div>
      <label style="margin-top:16px">用户名（登录用，不可修改）</label>
      <input value="${esc(ME.username)}" disabled>
      <label>昵称</label>
      <input id="nick" value="${esc(ME.nickname)}" maxlength="20" placeholder="2-20 个字">
      <label>一句话简介</label>
      <input id="bio" value="${esc(d.bio)}" maxlength="200" placeholder="比如：计科大三，爱骑车和探店">
      <div class="row" style="margin-top:16px"><button class="btn" id="save-acc">保存资料</button></div>
    </div>

    <div class="two">
      <div class="panel">
        <h3>修改密码</h3>
        <label>当前密码</label><input id="oldp" type="password" autocomplete="current-password">
        <label>新密码</label><input id="newp" type="password" autocomplete="new-password" placeholder="至少 6 位">
        <label>确认新密码</label><input id="newp2" type="password" autocomplete="new-password">
        <div class="row" style="margin-top:16px"><button class="btn ghost" id="save-pwd">更新密码</button></div>
        <p class="muted" style="font-size:12px;margin:8px 0 0">改完不用重新登录，当前会话保持有效。</p>
      </div>
      <div class="stack">
        <div class="panel">
          <h3>我的探店分享链接</h3>
          <p class="link">${slug ? esc(pubUrl('/shop/' + slug)) : '暂无，先注册后自动生成'}</p>
          <p class="muted" style="font-size:12px;margin:10px 0">别人打开这个链接就能看到你的探店足迹，不用登录。</p>
          ${slug ? `<button class="btn ghost sm" id="copy-share">复制链接</button>` : ''}
        </div>
        <div class="panel">
          <h3>退出登录</h3>
          <p class="muted" style="font-size:12px">退出后需要重新登录；勾选过“记住账号密码”的话，登录页会自动填好。</p>
          <button class="btn ghost" id="logout">退出登录</button>
        </div>
      </div>
    </div>`;

  const fileEl = document.getElementById('ava-file');
  document.getElementById('pick-ava').onclick = () => fileEl.click();
  fileEl.onchange = () => {
    const f = fileEl.files && fileEl.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const S = 256, cv = document.createElement('canvas');
        cv.width = cv.height = S;
        const ctx = cv.getContext('2d');
        const side = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
        const data = cv.toDataURL('image/jpeg', 0.86);
        if (data.length > 900000) return toast('图片太大，换一张小一点的');
        const x = await api('/api/account/avatar', 'POST', { data });
        if (x.ok) {
          ME.avatar = x.data.avatar;
          document.getElementById('ava-prev').innerHTML = `<img src="${esc(asset(x.data.avatar))}" alt="" style="width:100%;height:100%;object-fit:cover;display:block">`;
          toast('头像已更新');
        }
      };
      img.onerror = () => toast('这张图片读不出来，换一张试试');
      img.src = rd.result;
    };
    rd.readAsDataURL(f);
  };

  document.getElementById('save-acc').onclick = async () => {
    const nick = document.getElementById('nick').value.trim();
    if (nick.length < 2) return toast('昵称至少 2 个字');
    const x = await api('/api/account', 'PUT', {
      nickname: nick, bio: document.getElementById('bio').value.trim(), color: d.color
    });
    if (x.ok) { ME.nickname = nick; renderNav(); toast('资料已保存'); }
  };

  document.getElementById('save-pwd').onclick = async () => {
    const o = document.getElementById('oldp').value, n = document.getElementById('newp').value, n2 = document.getElementById('newp2').value;
    if (!o) return toast('请填当前密码');
    if (n.length < 6) return toast('新密码至少 6 位');
    if (n !== n2) return toast('两次输入的新密码不一致');
    const x = await api('/api/account/password', 'POST', { old_password: o, new_password: n });
    if (x.ok) {
      document.getElementById('oldp').value = ''; document.getElementById('newp').value = ''; document.getElementById('newp2').value = '';
      toast('密码已更新');
    }
  };

  const cp = document.getElementById('copy-share');
  if (cp) cp.onclick = () => navigator.clipboard.writeText(pubUrl('/shop/' + slug)).then(() => toast('已复制'));

  document.getElementById('logout').onclick = async () => {
    await api('/api/logout', 'POST'); setToken(''); ME = null; location.href = link('/');
  };
}

/* ---------- 探店打卡 ---------- */
async function viewShop() {
  if (!ME) return viewAuth();
  const [r, pr] = await Promise.all([api('/api/checkins'), api('/api/profile')]);
  const items = r.data || [];
  const slug = (pr.data || {}).slug;
  app().innerHTML = `
    <h1>探店打卡</h1>
    <p class="muted">记下店名、评分和坐标，地图上就是你的足迹。</p>
    <div class="row" style="margin:10px 0 16px">
      <div class="switch"><button class="on" id="tab-list">列表</button><button id="tab-map">地图</button></div>
      <span class="spacer" style="flex:1"></span>
      <button class="btn ghost sm" id="share">${slug ? '我的分享页' : '分享页'}</button>
    </div>
    <div class="panel">
      <h3>新增一条</h3>
      <div class="row"><input id="name" placeholder="店名" style="flex:2"><input id="addr" placeholder="地址（可只写商圈）" style="flex:3"></div>
      <div class="row" style="margin-top:8px">
        <select id="rating" style="flex:1"><option value="5">5 星</option><option value="4">4 星</option><option value="3">3 星</option><option value="2">2 星</option><option value="1">1 星</option></select>
        <input id="tags" placeholder="标签：平价，夜宵" style="flex:2">
      </div>
      <label>笔记</label><textarea id="note" placeholder="点了什么，值不值"></textarea>
      <div class="row"><input id="lat" placeholder="纬度（可点地图选点）" style="flex:1"><input id="lng" placeholder="经度" style="flex:1"></div>
      <div id="pickmap" style="height:220px;border-radius:12px;border:1px solid var(--line);margin-top:10px"></div>
      <p class="muted" style="font-size:12px">在地图上点一下，会自动填入坐标。</p>
      <button class="btn" id="add">保存打卡</button>
    </div>
    <div id="shop-body"></div>`;

  let map = null, pick = null;
  function renderList() {
    document.getElementById('shop-body').innerHTML = `
      <div class="panel"><h3>共 ${items.length} 家</h3>
      ${items.length ? items.map(it => `<div class="item"><div>
        <b>${esc(it.name)}</b> <span class="chip">${'★'.repeat(it.rating || 0)}</span>
        <div class="meta">${esc(it.address || '')} ${it.tags ? '· ' + esc(it.tags) : ''}</div>
        ${it.note ? `<div class="meta">${esc(it.note)}</div>` : ''}
        </div><button class="btn danger sm" data-del="${it.id}">删除</button></div>`).join('') : '<div class="empty">还没有打卡，先记第一家。</div>'}
      </div>`;
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm('删除这条打卡？')) return;
      const x = await api('/api/checkins/' + b.dataset.del, 'DELETE');
      if (x.ok) { toast('已删除'); viewShop(); }
    });
  }
  function renderMap() {
    const pts = items.filter(i => i.lat && i.lng);
    document.getElementById('shop-body').innerHTML = `<div class="panel"><div id="map"></div>
      <p class="muted" style="font-size:12px;margin-top:8px">${items.length - pts.length > 0 ? (items.length - pts.length) + ' 条没有坐标，只在列表里显示。' : '地图上共 ' + pts.length + ' 个打卡点。'}</p></div>`;
    try {
      const g = pts.map(p => wgs2gcj(p.lat, p.lng));
      const m = L.map('map').setView(g.length ? g[0] : [22.54, 114.06], g.length ? 13 : 11);
      baseLayer(m);
      pts.forEach((p, i) => { const [la, ln] = g[i]; L.marker([la, ln]).addTo(m).bindPopup(`<b>${esc(p.name)}</b><br>${'★'.repeat(p.rating || 0)}<br>${esc(p.note || '')}`); });
      if (g.length > 1) m.fitBounds(g, { padding: [30, 30] });
    } catch (e) { document.getElementById('shop-body').innerHTML = '<div class="panel">地图加载失败，已回到列表。<br><button class="btn ghost sm" onclick="viewShop()">刷新列表</button></div>'; }
  }
  renderList();
  document.getElementById('tab-list').onclick = () => { document.getElementById('tab-list').classList.add('on'); document.getElementById('tab-map').classList.remove('on'); renderList(); };
  document.getElementById('tab-map').onclick = () => { document.getElementById('tab-map').classList.add('on'); document.getElementById('tab-list').classList.remove('on'); renderMap(); };
  document.getElementById('share').onclick = () => { if (!slug) return toast('分享地址还没生成，刷新一下再试'); go('/shop/' + slug); };

  document.getElementById('add').onclick = async () => {
    const name = document.getElementById('name').value.trim();
    if (!name) return toast('请填店名');
    const body = {
      name, address: document.getElementById('addr').value.trim(),
      rating: Number(document.getElementById('rating').value),
      tags: document.getElementById('tags').value.trim(), note: document.getElementById('note').value.trim(),
      lat: document.getElementById('lat').value.trim(), lng: document.getElementById('lng').value.trim()
    };
    const x = await api('/api/checkins', 'POST', body);
    if (x.ok) { toast('已保存'); viewShop(); }
  };

  try {
    pick = L.map('pickmap').setView(wgs2gcj(22.5405, 114.0553), 13);
    baseLayer(pick);
    pick.on('click', e => {
      const [la, ln] = gcj2wgs(e.latlng.lat, e.latlng.lng);
      document.getElementById('lat').value = la.toFixed(6);
      document.getElementById('lng').value = ln.toFixed(6);
      if (pick._mk) pick.removeLayer(pick._mk);
      pick._mk = L.marker(e.latlng).addTo(pick);
    });
  } catch (e) { /* 地图不可用不影响表单 */ }
}

async function viewPublicShop(code) {
  const r = await api('/api/public/shop/' + code);
  if (!r.ok) { app().innerHTML = '<div class="panel">分享页不存在。</div>'; return; }
  const items = r.data.items;
  app().innerHTML = `
    <h1>${esc(r.data.owner)} 的探店足迹</h1>
    <p class="muted">共 ${items.length} 家，由「同频」生成。</p>
    <div class="panel"><div id="map"></div></div>
    <div class="panel">${items.length ? items.map(it => `<div class="item"><div><b>${esc(it.name)}</b> <span class="chip">${'★'.repeat(it.rating || 0)}</span>
      <div class="meta">${esc(it.address || '')}</div>${it.note ? `<div class="meta">${esc(it.note)}</div>` : ''}</div></div>`).join('') : '<div class="empty">还没有公开的打卡。</div>'}</div>`;
  try {
    const pts = items.filter(i => i.lat && i.lng);
    const g = pts.map(p => wgs2gcj(p.lat, p.lng));
    const m = L.map('map').setView(g.length ? g[0] : [22.54, 114.06], g.length ? 13 : 11);
    baseLayer(m);
    pts.forEach((p, i) => { const [la, ln] = g[i]; L.marker([la, ln]).addTo(m).bindPopup(`<b>${esc(p.name)}</b>`); });
    if (g.length > 1) m.fitBounds(g, { padding: [30, 30] });
  } catch (e) {}
}

/* ---------- 活动 ---------- */
async function viewActivity() {
  if (!ME) return viewAuth();
  const r = await api('/api/activities');
  const list = r.data || [];
  app().innerHTML = `
    <h1>活动报名签到</h1>
    <p class="muted">报名链接和签到二维码都自动生成，发群里就行。</p>
    <div class="two">
      <div class="panel">
        <h3>发起活动</h3>
        <label>活动名称</label>
        <input id="title" placeholder="如 周五桌游夜">
        <div class="row">
          <div style="flex:1;min-width:120px"><label>时间</label><input id="time" placeholder="11-28 19:30"></div>
          <div style="flex:1;min-width:120px"><label>人数上限</label><input id="cap" type="number" placeholder="0 表示不限"></div>
        </div>
        <label>地点</label>
        <input id="place" placeholder="宿舍楼下活动室">
        <label>说明</label><textarea id="body" placeholder="带什么、几点集合"></textarea>
        <button class="btn" id="create" style="margin-top:12px">创建活动</button>
      </div>
      <div class="panel"><h3>我发起的</h3>${list.length ? list.map(a => `
        <div class="item"><div><b>${esc(a.title)}</b> ${a.open ? '<span class="chip">报名中</span>' : '<span class="chip off">已关闭</span>'}
          <div class="meta">${esc(a.time || '')} · ${esc(a.place || '')} · 已报名 ${a.signed}${a.capacity ? '/' + a.capacity : ''}</div></div>
          <button class="btn ghost sm" data-open="${a.id}">管理</button></div>`).join('') : '<div class="empty">还没有活动。</div>'}
      </div>
    </div>
    <div id="detail"></div>`;
  document.getElementById('create').onclick = async () => {
    const title = document.getElementById('title').value.trim();
    if (!title) return toast('请填写活动名称');
    const x = await api('/api/activities', 'POST', {
      title, time: document.getElementById('time').value.trim(), place: document.getElementById('place').value.trim(),
      capacity: Number(document.getElementById('cap').value || 0), body: document.getElementById('body').value.trim()
    });
    if (x.ok) { toast('活动已创建'); viewActivity(); }
  };
  document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => showActivityDetail(Number(b.dataset.open)));
}

async function showActivityDetail(id) {
  const r = await api('/api/activities/' + id);
  if (!r.ok) return;
  const a = r.data.activity, ss = r.data.signups;
  const base = location.origin;
  const signUrl = pubUrl(`/a/${a.code}`);
  const checkUrl = pubUrl(`/a/${a.code}/checkin`);
  app().querySelector('#detail').innerHTML = `
    <div class="panel">
      <h3>${esc(a.title)}</h3>
      <p class="muted">${esc(a.time || '')} · ${esc(a.place || '')}</p>
      <p>${esc(a.body || '')}</p>
      <div class="room">
        <div><label>报名链接</label><p class="link">${signUrl}</p><img class="qr" src="${esc(asset('/api/qr?t=' + encodeURIComponent(signUrl)))}" alt="报名二维码">
          <button class="btn ghost sm" onclick="navigator.clipboard.writeText('${signUrl}').then(()=>toast('已复制'))">复制报名链接</button></div>
        <div><label>签到链接</label><p class="link">${checkUrl}</p><img class="qr" src="${esc(asset('/api/qr?t=' + encodeURIComponent(checkUrl)))}" alt="签到二维码">
          <button class="btn ghost sm" onclick="navigator.clipboard.writeText('${checkUrl}').then(()=>toast('已复制'))">复制签到链接</button></div>
      </div>
      <h3 style="margin-top:18px">名单（${ss.length} 人，已签到 ${ss.filter(s => s.checked).length}）</h3>
      <table><tr><th>昵称</th><th>报名时间</th><th>签到</th></tr>
        ${ss.map(s => `<tr><td>${esc(s.nickname)}</td><td>${esc(s.created_at)}</td><td>${s.checked ? '✅' : `<button class="btn ghost sm" data-ck="${s.user_id}">签到</button>`}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">还没有人报名</td></tr>'}
      </table>
      <div class="row" style="margin-top:14px">
        <button class="btn ${a.open ? 'ghost' : 'btn'}" id="toggle">${a.open ? '关闭报名' : '重新开放报名'}</button>
      </div>
    </div>`;
  document.querySelectorAll('[data-ck]').forEach(b => b.onclick = async () => {
    const x = await api(`/api/activities/${id}/checkin`, 'POST', { user_id: Number(b.dataset.ck) });
    if (x.ok) { toast('已签到'); showActivityDetail(id); }
  });
  document.getElementById('toggle').onclick = async () => {
    const x = await api(`/api/activities/${id}/${a.open ? 'close' : 'open'}`, 'POST', {});
    if (x.ok) { toast(a.open ? '已关闭报名' : '已开放报名'); viewActivity(); setTimeout(() => showActivityDetail(id), 100); }
  };
}

async function viewPublicActivity(code, checkin) {
  const r = await api('/api/public/activity/' + code);
  if (!r.ok) { app().innerHTML = '<div class="panel">活动不存在。</div>'; return; }
  const a = r.data.activity;
  app().innerHTML = `
    <h1>${esc(a.title)}</h1>
    <p class="muted">${esc(a.time || '')} · ${esc(a.place || '')}${a.capacity ? ' · 限 ' + a.capacity + ' 人' : ''}</p>
    <div class="panel">
      <p>${esc(a.body || '')}</p>
      <p class="muted">已报名 ${r.data.signed} 人，已签到 ${r.data.checked} 人</p>
      ${ME ? (checkin ? `<button class="btn" id="ck">我到了，签到</button>` : `<button class="btn" id="sign">我要报名</button>`)
        : `<p class="muted">先登录再操作。</p><button class="btn" onclick="go('/')">去登录</button>`}
    </div>`;
  const sid = document.getElementById('sign');
  if (sid) sid.onclick = async () => {
    const x = await api(`/api/activities/${a.id}/signup`, 'POST', {});
    if (x.ok) { toast('报名成功'); viewPublicActivity(code, checkin); }
  };
  const ck = document.getElementById('ck');
  if (ck) ck.onclick = async () => {
    const x = await api(`/api/activities/${a.id}/checkin`, 'POST', {});
    if (x.ok) { toast('签到成功'); viewPublicActivity(code, true); }
  };
}

/* ---------- 账本 ---------- */
async function viewLedger() {
  if (!ME) return viewAuth();
  const r = await api('/api/ledgers');
  const list = r.data || [];
  app().innerHTML = `
    <h1>共享账本</h1>
    <p class="muted">宿舍、家庭 AA，月底自动算清谁该给谁多少。</p>
    <div class="two">
      <div class="panel">
        <h3>新建账本</h3>
        <label>账本名</label>
        <input id="lname" placeholder="如 404 宿舍">
        <div class="row" style="margin-top:12px">
          <select id="lkind" style="flex:1"><option>宿舍</option><option>家庭</option><option>其他</option></select>
          <button class="btn" id="lcreate" style="flex:none">创建</button>
        </div>
      </div>
      <div class="panel">
        <h3>加入别人的账本</h3>
        <label>邀请码</label>
        <div class="row"><input id="lcode" placeholder="输入邀请码" style="flex:1;text-transform:uppercase;letter-spacing:.1em"><button class="btn ghost" id="ljoin" style="flex:none">加入</button></div>
      </div>
    </div>
    <div class="panel"><h3>我的账本</h3>
      ${list.length ? list.map(l => `<div class="item"><div><b>${esc(l.name)}</b> <span class="chip">${esc(l.kind)}</span>
        <div class="meta">${l.members} 人 · 累计 ${money(l.total)} · 邀请码 ${esc(l.code)}</div></div>
        <div class="row"><button class="btn ghost sm" data-lopen="${l.id}">打开</button>${l.owner_id === ME.id ? `<button class="btn danger sm" data-ldel="${l.id}">删除</button>` : ''}</div></div>`).join('') : '<div class="empty">还没有账本，先建一个。</div>'}
    </div>
    <div id="ldetail"></div>`;
  document.getElementById('lcreate').onclick = async () => {
    const name = document.getElementById('lname').value.trim();
    if (!name) return toast('请填写账本名');
    const x = await api('/api/ledgers', 'POST', { name, kind: document.getElementById('lkind').value });
    if (x.ok) { toast('已创建，邀请码 ' + x.data.code); viewLedger(); }
  };
  document.getElementById('ljoin').onclick = async () => {
    const code = document.getElementById('lcode').value.trim().toUpperCase();
    if (!code) return toast('请输入邀请码');
    const x = await api('/api/ledgers/join', 'POST', { code });
    if (x.ok) { toast('已加入'); viewLedger(); }
  };
  document.querySelectorAll('[data-lopen]').forEach(b => b.onclick = () => showLedger(Number(b.dataset.lopen)));
  document.querySelectorAll('[data-ldel]').forEach(b => b.onclick = async () => {
    if (!confirm('删除账本会连同所有账单一起删除，确定？')) return;
    const x = await api('/api/ledgers/' + b.dataset.ldel, 'DELETE');
    if (x.ok) { toast('已删除'); viewLedger(); }
  });
}

async function showLedger(id) {
  const r = await api('/api/ledgers/' + id);
  if (!r.ok) return;
  const { ledger, members, bills, me } = r.data;
  const month = new Date().toISOString().slice(0, 7);
  app().querySelector('#ldetail').innerHTML = `
    <div class="panel">
      <div class="row" style="justify-content:space-between"><h3 style="margin:0">${esc(ledger.name)}</h3>
        <span class="chip">邀请码 ${esc(ledger.code)}</span></div>
      <p class="muted" style="margin-top:6px">成员：${members.map(m => esc(m.nickname)).join('、')}</p>
      <h3 style="margin-top:16px">记一笔</h3>
      <div class="row"><input id="amount" type="number" placeholder="金额" style="flex:1">
        <input id="note2" placeholder="说明，如 火锅 AA" style="flex:2">
        <select id="cat" style="flex:1"><option>餐饮</option><option>日用</option><option>房租</option><option>出行</option><option>娱乐</option><option>其他</option></select></div>
      <label>谁付的钱</label>
      <select id="payer">${members.map(m => `<option value="${m.user_id}" ${m.user_id === me ? 'selected' : ''}>${esc(m.nickname)}</option>`).join('')}</select>
      <label>参与分摊（勾选并填份额）</label>
      <div id="splits">${members.map(m => `<div class="row" style="margin-bottom:6px"><label style="flex:1;margin:0"><input type="checkbox" class="ck" data-uid="${m.user_id}" checked style="width:auto;margin-right:8px">${esc(m.nickname)}</label><input type="number" class="sh" data-uid="${m.user_id}" value="1" step="0.1" style="width:100px"></div>`).join('')}</div>
      <button class="btn" id="addbill" style="margin-top:10px">入账</button>
    </div>
    <div class="panel">
      <div class="row"><h3 style="margin:0">本月统计</h3><input id="ym" value="${month}" style="width:130px"><button class="btn ghost sm" id="calc">计算</button></div>
      <div id="stats"></div>
    </div>
    <div class="panel"><h3>账单</h3>
      ${bills.length ? bills.map(b => `<div class="item"><div><b>${money(b.amount)}</b> ${esc(b.note || '')} <span class="chip">${esc(b.category)}</span>
        <div class="meta">${esc(b.payer)} 付 · ${esc(b.created_at)}${b.settled ? ' · 已结清' : ''}</div></div></div>`).join('') : '<div class="empty">还没有账单。</div>'}
    </div>`;
  document.getElementById('addbill').onclick = async () => {
    const amount = Number(document.getElementById('amount').value);
    if (!amount || amount <= 0) return toast('金额需大于 0');
    const split = [...document.querySelectorAll('.ck')].filter(c => c.checked).map(c => {
      const uid = Number(c.dataset.uid);
      const sh = Number(document.querySelector(`.sh[data-uid="${uid}"]`).value || 1);
      return { user_id: uid, share: sh > 0 ? sh : 1 };
    });
    if (!split.length) return toast('至少选一个分摊成员');
    const x = await api(`/api/ledgers/${id}/bills`, 'POST', {
      amount, note: document.getElementById('note2').value.trim(), category: document.getElementById('cat').value,
      payer_id: Number(document.getElementById('payer').value), split
    });
    if (x.ok) { toast('已入账'); showLedger(id); }
  };
  async function calc() {
    const m = document.getElementById('ym').value || month;
    const x = await api(`/api/ledgers/${id}/stats`, 'POST', { month: m });
    if (!x.ok) return;
    const d = x.data;
    const cats = Object.entries(d.categories);
    document.getElementById('stats').innerHTML = `
      <div class="stat" style="margin-top:12px">
        <div><b>${money(d.total)}</b><small>本月共 ${d.count} 笔</small></div>
        ${Object.values(d.names).map((n, i) => { const uid = Object.keys(d.names)[i]; return `<div><b>${money(d.net[uid])}</b><small>${esc(n)} 净收支</small></div>`; }).join('')}
      </div>
      <h3 style="margin-top:16px">分类占比</h3>
      ${cats.length ? cats.map(([k, v]) => `<div style="margin-bottom:8px"><div class="row" style="justify-content:space-between"><span>${esc(k)}</span><span>${money(v)}</span></div>
        <div class="bar"><i style="width:${(v / (d.total || 1) * 100).toFixed(1)}%"></i></div></div>`).join('') : '<p class="muted">本月还没有支出。</p>'}
      <h3 style="margin-top:16px">结清方案</h3>
      ${d.transfers.length ? d.transfers.map(t => `<div class="item"><div>${esc(t.from_name)} → ${esc(t.to_name)}</div><b>${money(t.amount)}</b></div>`).join('') : '<p class="muted">本月已经平了，不用转账。</p>'}
      ${d.transfers.length ? `<button class="btn ghost sm" id="settle" style="margin-top:10px">标记本月已结清</button>` : ''}`;
    const s = document.getElementById('settle');
    if (s) s.onclick = async () => { const y = await api(`/api/ledgers/${id}/settle`, 'POST', { month: m }); if (y.ok) { toast('已标记结清'); showLedger(id); } };
  }
  document.getElementById('calc').onclick = calc;
  calc();
}

/* ---------- 启动 ---------- */
(async function boot() {
  await loadConfig();
  const r = await api('/api/me');
  ME = (r.ok && r.data) ? r.data : null;
  if (!ME) setToken('');
  renderNav();
  route();
})();
