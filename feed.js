// feed.js -- the Feed (Lee 2026-12-12): every student's public moves, one
// full-screen video at a time like YouTube Shorts. Swipe up/down, tap to
// pause, double-tap or the heart to heart it, bookmark to save it, Saved
// shows a grid of what you bookmarked. No comments. X top right exits.
// Top left: "Open on start" -- whether the feed opens by itself when the
// app opens (only once Quick Start is done). Loaded by chat-header.js,
// which also adds the Feed word to the top bar (after Videos).
(function () {
  if (window.PRAFeed) return;
  const PAGE = 8;
  let root = null, scroller = null, io = null;
  let items = [], next = null, loading = false, feedOnOpen = true;
  let muted = false, mode = 'feed';           // 'feed' | 'saved' | 'savedPlay'
  let savedItems = [];

  const SVG = {
    x: '<svg viewBox="0 0 14 14"><path d="M2 2l10 10M12 2 2 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.3 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3.1 1.6-1.9 3.1-3.1 5.2-3.1 3.5 0 5.4 3.5 4.1 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>',
    save: '<svg viewBox="0 0 24 24"><path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.4-6.5 4.4v-16a1 1 0 0 1 1-1z"/></svg>',
    sound: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path class="w" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round"/><path class="m" d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    grid: '<svg viewBox="0 0 24 24"><path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.4-6.5 4.4v-16a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  };

  function css() {
    if (document.getElementById('pra-feed-css')) return;
    const st = document.createElement('style');
    st.id = 'pra-feed-css';
    st.textContent = `
#pra-feed { position: fixed; inset: 0; z-index: 9800; background: #000; color: #fff; font-family: var(--font-primary, sans-serif); display: flex; flex-direction: column; }
#pra-feed .pf-top { position: absolute; top: 0; left: 0; right: 0; z-index: 3; display: flex; align-items: center; gap: 10px; padding: calc(env(safe-area-inset-top, 0px) + 10px) 12px 10px; background: linear-gradient(rgba(0,0,0,.55), rgba(0,0,0,0)); pointer-events: none; }
#pra-feed .pf-top > * { pointer-events: auto; }
#pra-feed .pf-toggle { display: flex; align-items: center; gap: 8px; font-size: .74rem; color: #e6e9ec; background: rgba(0,0,0,.35); border: 1px solid rgba(255,255,255,.18); border-radius: 999px; padding: 5px 10px 5px 6px; cursor: pointer; user-select: none; }
#pra-feed .pf-switch { width: 30px; height: 17px; border-radius: 999px; background: #444; position: relative; transition: background .2s; flex-shrink: 0; }
#pra-feed .pf-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 13px; height: 13px; border-radius: 50%; background: #fff; transition: left .2s; }
#pra-feed .pf-toggle.on .pf-switch { background: #009bff; }
#pra-feed .pf-toggle.on .pf-switch::after { left: 15px; }
#pra-feed .pf-title { flex: 1; text-align: center; font-family: var(--font-secondary, sans-serif); font-size: .9rem; letter-spacing: .06em; text-transform: uppercase; }
#pra-feed .pf-btn { height: 34px; min-width: 34px; border-radius: 999px; border: 1px solid rgba(255,255,255,.25); background: rgba(0,0,0,.4); color: #fff; display: flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; padding: 0 10px; font: inherit; font-size: .76rem; }
#pra-feed .pf-btn svg { width: 15px; height: 15px; }
#pra-feed .pf-x { width: 36px; padding: 0; }
#pra-feed .pf-x svg { width: 13px; height: 13px; }
#pra-feed .pf-scroll { flex: 1; overflow-y: auto; scroll-snap-type: y mandatory; overscroll-behavior: contain; scrollbar-width: none; }
#pra-feed .pf-scroll::-webkit-scrollbar { display: none; }
#pra-feed .pf-slide { position: relative; height: 100%; scroll-snap-align: start; scroll-snap-stop: always; display: flex; align-items: center; justify-content: center; overflow: hidden; background: #000; }
#pra-feed .pf-slide video { width: 100%; height: 100%; object-fit: contain; background: #000; }
#pra-feed .pf-rail { position: absolute; right: 10px; bottom: calc(env(safe-area-inset-bottom, 0px) + 90px); display: flex; flex-direction: column; gap: 18px; align-items: center; z-index: 2; }
#pra-feed .pf-act { background: none; border: none; color: #fff; display: flex; flex-direction: column; align-items: center; gap: 3px; cursor: pointer; font: inherit; font-size: .72rem; padding: 0; text-shadow: 0 1px 3px rgba(0,0,0,.7); }
#pra-feed .pf-act .ic { width: 46px; height: 46px; border-radius: 50%; background: rgba(0,0,0,.35); display: flex; align-items: center; justify-content: center; }
#pra-feed .pf-act svg { width: 26px; height: 26px; fill: none; stroke: #fff; stroke-width: 1.7; stroke-linejoin: round; filter: drop-shadow(0 1px 2px rgba(0,0,0,.6)); }
#pra-feed .pf-act.liked svg { fill: #ff3b5c; stroke: #ff3b5c; }
#pra-feed .pf-act.saved svg { fill: #009bff; stroke: #009bff; }
#pra-feed .pf-act.snd svg { stroke: none; }
#pra-feed .pf-act.snd .m { display: none; }
#pra-feed.muted .pf-act.snd .m { display: inline; }
#pra-feed.muted .pf-act.snd .w { display: none; }
#pra-feed .pf-who { position: absolute; left: 12px; right: 76px; bottom: calc(env(safe-area-inset-bottom, 0px) + 22px); display: flex; align-items: center; gap: 10px; z-index: 2; text-shadow: 0 1px 3px rgba(0,0,0,.8); }
#pra-feed .pf-av { width: 38px; height: 38px; border-radius: 50%; object-fit: cover; border: 1.5px solid #fff; background: #222; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: .85rem; }
#pra-feed .pf-name { font-weight: 700; font-size: .95rem; }
#pra-feed .pf-date { font-size: .72rem; color: #cfd6dc; }
#pra-feed .pf-pause { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; pointer-events: none; z-index: 1; }
#pra-feed .pf-slide.paused .pf-pause { display: flex; }
#pra-feed .pf-pause span { width: 70px; height: 70px; border-radius: 50%; background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; }
#pra-feed .pf-pause svg { width: 26px; height: 30px; margin-left: 5px; }
#pra-feed .pf-burst { position: absolute; left: 50%; top: 50%; width: 110px; height: 110px; margin: -55px 0 0 -55px; z-index: 2; pointer-events: none; animation: pfBurst .8s ease-out forwards; }
#pra-feed .pf-burst svg { width: 100%; height: 100%; fill: #ff3b5c; }
@keyframes pfBurst { 0% { transform: scale(.4); opacity: 0; } 25% { transform: scale(1.1); opacity: 1; } 70% { transform: scale(1); opacity: 1; } 100% { transform: scale(1.2); opacity: 0; } }
#pra-feed .pf-empty { margin: auto; padding: 30px; text-align: center; color: #9aa3ab; font-size: .9rem; line-height: 1.5; }
#pra-feed .pf-grid-wrap { flex: 1; overflow-y: auto; padding: calc(env(safe-area-inset-top, 0px) + 62px) 6px 20px; }
#pra-feed .pf-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
@media (min-width: 700px) { #pra-feed .pf-grid { grid-template-columns: repeat(4, 1fr); } }
@media (min-width: 1100px) { #pra-feed .pf-grid { grid-template-columns: repeat(6, 1fr); } }
#pra-feed .pf-tile { position: relative; aspect-ratio: 9 / 14; background: #15151a; border-radius: 6px; overflow: hidden; cursor: pointer; border: none; padding: 0; }
#pra-feed .pf-tile img, #pra-feed .pf-tile video { width: 100%; height: 100%; object-fit: cover; display: block; }
#pra-feed .pf-tile .pf-tn { position: absolute; left: 6px; bottom: 5px; font-size: .68rem; color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,.9); }
`;
    document.head.appendChild(st);
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const media = (id) => '/api/chat/media/' + encodeURIComponent(id);
  const vidSrc = (it) => media(it.driveFileId) + (it.posterFileId ? '?p=' + encodeURIComponent(it.posterFileId) : '');
  const dateStr = (iso) => { try { return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); } catch { return ''; } };
  const nameOf = (o) => o ? `${o.first || ''}${o.last ? ' ' + o.last : ''}`.trim() : '';

  async function api(url, body) {
    const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' } : { credentials: 'same-origin', cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || 'HTTP ' + r.status); e.status = r.status; throw e; }
    return d;
  }

  // ── Shell ───────────────────────────────────────────────────────────────
  function topBar(title, { toggle, savedBtn }) {
    return `<div class="pf-top">
      ${toggle ? `<div class="pf-toggle ${feedOnOpen ? 'on' : ''}" role="switch" aria-checked="${feedOnOpen}" title="Open the Feed when the app opens"><span class="pf-switch"></span><span>Open on start</span></div>` : '<span style="width:34px"></span>'}
      <div class="pf-title">${title}</div>
      ${savedBtn ? `<button class="pf-btn pf-saved-btn" title="Saved">${SVG.grid}<span>Saved</span></button>` : ''}
      <button class="pf-btn pf-x" aria-label="Close">${SVG.x}</button>
    </div>`;
  }

  function wireTop() {
    root.querySelector('.pf-x').onclick = () => {
      if (mode === 'savedPlay') return showSaved();
      if (mode === 'saved') return showFeed(true);
      close();
    };
    const t = root.querySelector('.pf-toggle');
    if (t) t.onclick = async () => {
      feedOnOpen = !feedOnOpen;
      t.classList.toggle('on', feedOnOpen); t.setAttribute('aria-checked', String(feedOnOpen));
      try { await api('/api/chat/me/feed-on-open', { on: feedOnOpen }); } catch {}
    };
    const s = root.querySelector('.pf-saved-btn');
    if (s) s.onclick = () => showSaved();
  }

  function slideHtml(it, i) {
    const o = it.owner || {};
    const av = o.profilePictureFileId ? `<img class="pf-av" src="${media(o.profilePictureFileId)}" alt=""/>` : `<span class="pf-av">${esc((o.first || '?').charAt(0))}</span>`;
    return `<div class="pf-slide paused" data-i="${i}">
      <video playsinline loop preload="none" ${it.posterFileId ? `poster="${media(it.posterFileId)}"` : ''} data-src="${vidSrc(it)}"></video>
      <div class="pf-pause"><span><svg viewBox="0 0 10 12"><path d="M0 0l10 6-10 6z" fill="#fff"/></svg></span></div>
      <div class="pf-rail">
        <button class="pf-act heart ${it.likedByMe ? 'liked' : ''}" aria-label="Heart"><span class="ic">${SVG.heart}</span><span class="n">${it.likes || ''}</span></button>
        <button class="pf-act bm ${it.saved ? 'saved' : ''}" aria-label="Save"><span class="ic">${SVG.save}</span><span>${it.saved ? 'Saved' : 'Save'}</span></button>
        <button class="pf-act snd" aria-label="Sound"><span class="ic">${SVG.sound}</span></button>
      </div>
      <div class="pf-who">${av}<div><div class="pf-name">${esc(nameOf(o))}</div><div class="pf-date">${esc(dateStr(it.createdAt))}</div></div></div>
    </div>`;
  }

  function mountScroller(list, startIndex, title, opts) {
    if (io) { io.disconnect(); io = null; }
    root.innerHTML = topBar(title, opts) + `<div class="pf-scroll"></div>`;
    root.classList.toggle('muted', muted);
    wireTop();
    scroller = root.querySelector('.pf-scroll');
    if (!list.length) {
      scroller.innerHTML = `<div class="pf-empty">${mode === 'feed' ? 'No videos yet. Send your training videos in your chat and they show up here.' : 'Nothing saved yet.'}</div>`;
      return;
    }
    scroller.innerHTML = list.map(slideHtml).join('');
    io = new IntersectionObserver(onVisible, { root: scroller, threshold: 0.6 });
    scroller.querySelectorAll('.pf-slide').forEach(el => io.observe(el));
    wireSlides(list);
    if (startIndex > 0) requestAnimationFrame(() => { scroller.scrollTop = startIndex * scroller.clientHeight; });
    if (mode === 'feed') scroller.addEventListener('scroll', maybeLoadMore, { passive: true });
  }

  function appendSlides(newItems, from) {
    const tmp = document.createElement('div');
    tmp.innerHTML = newItems.map((it, k) => slideHtml(it, from + k)).join('');
    [...tmp.children].forEach(el => { scroller.appendChild(el); io.observe(el); });
  }

  // Only the slide on screen plays; the ones next to it get their source so
  // a swipe starts instantly; the rest stay unloaded.
  function onVisible(entries) {
    for (const e of entries) {
      const slide = e.target, v = slide.querySelector('video');
      if (e.isIntersecting) {
        const i = Number(slide.dataset.i);
        scroller.querySelectorAll('.pf-slide').forEach(s => {
          const d = Math.abs(Number(s.dataset.i) - i), sv = s.querySelector('video');
          if (d <= 1 && !sv.src) { sv.src = sv.dataset.src; sv.preload = 'auto'; }
          if (d > 2 && sv.src) { sv.pause(); sv.removeAttribute('src'); sv.load(); }
        });
        play(slide);
      } else if (!v.paused) { v.pause(); slide.classList.add('paused'); }
    }
  }
  function play(slide) {
    const v = slide.querySelector('video');
    if (!v.src) v.src = v.dataset.src;
    v.muted = muted;
    const p = v.play();
    slide.classList.remove('paused');
    if (p && p.catch) p.catch(() => {
      // Sound blocked without a tap: play silently instead.
      if (!v.muted) { muted = true; root.classList.add('muted'); v.muted = true; v.play().then(() => slide.classList.remove('paused')).catch(() => slide.classList.add('paused')); }
      else slide.classList.add('paused');
    });
  }

  function wireSlides(list) {
    scroller.addEventListener('click', (e) => {
      const slide = e.target.closest('.pf-slide');
      if (!slide) return;
      const it = list[Number(slide.dataset.i)];
      if (e.target.closest('.heart')) return toggleHeart(slide, it);
      if (e.target.closest('.bm')) return toggleSave(slide, it);
      if (e.target.closest('.snd')) {
        muted = !muted; root.classList.toggle('muted', muted);
        scroller.querySelectorAll('video').forEach(v => { v.muted = muted; });
        return;
      }
      if (e.target.closest('.pf-rail, .pf-who')) return;
      // Single tap = pause/play, double tap = heart.
      const now = Date.now();
      if (slide._lastTap && now - slide._lastTap < 300) {
        clearTimeout(slide._tapTimer); slide._lastTap = 0;
        burst(slide);
        if (!it.likedByMe) toggleHeart(slide, it);
        return;
      }
      slide._lastTap = now;
      slide._tapTimer = setTimeout(() => {
        const v = slide.querySelector('video');
        if (v.paused) play(slide);
        else { v.pause(); slide.classList.add('paused'); }
      }, 260);
    });
  }
  function burst(slide) {
    const b = document.createElement('div'); b.className = 'pf-burst'; b.innerHTML = SVG.heart;
    slide.appendChild(b); setTimeout(() => b.remove(), 850);
  }
  async function toggleHeart(slide, it) {
    const like = !it.likedByMe;
    it.likedByMe = like; it.likes = Math.max(0, (it.likes || 0) + (like ? 1 : -1));
    const btn = slide.querySelector('.heart');
    btn.classList.toggle('liked', like); btn.querySelector('.n').textContent = it.likes || '';
    try { const d = await api(`/api/chat/moves/${encodeURIComponent(it.id)}/like`, { like }); it.likes = d.likes; it.likedByMe = d.likedByMe; btn.querySelector('.n').textContent = d.likes || ''; } catch {}
  }
  async function toggleSave(slide, it) {
    const save = !it.saved;
    it.saved = save;
    const btn = slide.querySelector('.bm');
    btn.classList.toggle('saved', save); btn.lastElementChild.textContent = save ? 'Saved' : 'Save';
    try { await api(`/api/chat/moves/${encodeURIComponent(it.id)}/save`, { save }); } catch {}
    const same = items.find(x => x.id === it.id); if (same) same.saved = save;
  }

  async function loadMore() {
    if (loading || (items.length && !next)) return;
    loading = true;
    try {
      const d = await api('/api/chat/moves/feed?limit=' + PAGE + (next ? '&before=' + encodeURIComponent(next) : ''));
      feedOnOpen = d.feedOnOpen !== false;
      const from = items.length;
      items = items.concat(d.items || []);
      next = d.next || null;
      if (mode === 'feed' && scroller && from && d.items?.length) appendSlides(d.items, from);
      return d;
    } finally { loading = false; }
  }
  function maybeLoadMore() {
    if (mode !== 'feed' || !next || loading) return;
    if (scroller.scrollTop + scroller.clientHeight * 3 >= scroller.scrollHeight) loadMore().catch(() => {});
  }

  // ── Views ───────────────────────────────────────────────────────────────
  function showFeed(keepPlace) {
    const at = keepPlace && root._feedIndex ? root._feedIndex : 0;
    mode = 'feed';
    mountScroller(items, at, 'Feed', { toggle: true, savedBtn: true });
  }
  async function showSaved() {
    if (mode === 'feed' && scroller) root._feedIndex = Math.round(scroller.scrollTop / (scroller.clientHeight || 1));
    stopAll();
    mode = 'saved';
    if (io) { io.disconnect(); io = null; }
    root.innerHTML = topBar('Saved', {}) + `<div class="pf-grid-wrap"><div class="pf-empty">Loading…</div></div>`;
    wireTop();
    try { savedItems = (await api('/api/chat/moves/saved')).items || []; } catch { savedItems = []; }
    if (mode !== 'saved') return;
    const wrap = root.querySelector('.pf-grid-wrap');
    if (!savedItems.length) { wrap.innerHTML = '<div class="pf-empty">Nothing saved yet. Tap the bookmark on a video to save it here.</div>'; return; }
    wrap.innerHTML = `<div class="pf-grid">${savedItems.map((it, i) => `<button class="pf-tile" data-i="${i}">${it.posterFileId ? `<img src="${media(it.posterFileId)}" alt="" loading="lazy"/>` : `<video src="${vidSrc(it)}#t=0.5" muted playsinline preload="metadata"></video>`}<span class="pf-tn">${esc(it.owner?.first || '')}</span></button>`).join('')}</div>`;
    wrap.querySelectorAll('.pf-tile').forEach(t => t.onclick = () => { mode = 'savedPlay'; mountScroller(savedItems, Number(t.dataset.i), 'Saved', {}); });
  }

  function stopAll() { root?.querySelectorAll('video').forEach(v => { try { v.pause(); } catch {} }); }

  async function open({ auto = false } = {}) {
    if (root) return;
    css();
    // Anything already playing on the page stops.
    document.querySelectorAll('video').forEach(v => { try { v.pause(); } catch {} });
    muted = !!auto; // opened by itself on app start: no sound until a tap
    root = document.createElement('div');
    root.id = 'pra-feed';
    root.innerHTML = topBar('Feed', { toggle: true, savedBtn: true }) + '<div class="pf-scroll"><div class="pf-empty">Loading…</div></div>';
    document.body.appendChild(root);
    document.documentElement.style.overflow = 'hidden';
    wireTop();
    items = []; next = null; mode = 'feed';
    try { await loadMore(); } catch (e) {
      if (!root) return;
      root.querySelector('.pf-scroll').innerHTML = `<div class="pf-empty">${e.status === 403 ? "The Feed isn't part of your plan." : "Couldn't load the Feed. Check your connection and try again."}</div>`;
      return;
    }
    if (root) showFeed(false);
  }
  function close() {
    if (!root) return;
    stopAll();
    if (io) { io.disconnect(); io = null; }
    root.remove(); root = null; scroller = null;
    document.documentElement.style.overflow = '';
  }

  // Opens by itself once per app open, for students who finished Quick
  // Start (or don't have it), unless they switched "Open on start" off.
  async function autoOpen() {
    let fresh = false;
    try { fresh = !sessionStorage.getItem('praFeed.open'); sessionStorage.setItem('praFeed.open', '1'); } catch {}
    if (!fresh) return;
    const qs = window.PRA_QS_PROMISE ? await window.PRA_QS_PROMISE.catch(() => null) : null;
    if (qs && qs.enabled && !qs.completed) return;
    let d;
    try { d = await api('/api/chat/moves/feed?limit=1'); } catch { return; }
    if (d.feedOnOpen === false || !(d.items || []).length) return;
    open({ auto: true });
  }

  window.PRAFeed = { open, close, autoOpen, isOpen: () => !!root };
})();
