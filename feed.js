// feed.js -- the Videos feed (Lee 2026-12-12): the Videos section's YouTube
// videos (all 3 channels), one full-screen video at a time like Shorts.
// Swipe up/down; the one on screen plays. Top: Feed on/off switch (off = the
// Videos button opens the normal Videos grid and the app no longer opens on
// the feed), Shorts / Long toggle, magnifying glass that slides a search
// open, Saved, X. Right side: heart, bookmark, sound. Title bottom left.
// No view counts, no comments. Loaded by chat-header.js (Videos button,
// and on app open for students).
(function () {
  if (window.PRAFeed) return;
  const KIND_KEY = 'pra-videos-kind', ON_KEY = 'pra-feed-on';
  const BATCH = 20;
  let root = null, scroller = null, io = null;
  let all = null, list = [], rendered = 0, current = -1;
  let me = { liked: new Set(), saved: [], groupConvoId: null };
  let kind = (() => { try { return localStorage.getItem(KIND_KEY) === 'long' ? 'long' : 'short'; } catch { return 'short'; } })();
  let muted = false, mode = 'feed', autoOpened = false, query = '', snippetIds = null, searchSeq = 0, searchTimer = null;
  let feedIndex = 0;

  const SVG = {
    x: '<svg viewBox="0 0 14 14"><path d="M2 2l10 10M12 2 2 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.3 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3.1 1.6-1.9 3.1-3.1 5.2-3.1 3.5 0 5.4 3.5 4.1 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>',
    save: '<svg viewBox="0 0 24 24"><path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.4-6.5 4.4v-16a1 1 0 0 1 1-1z"/></svg>',
    sound: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path class="w" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round"/><path class="m" d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    savedIc: '<svg viewBox="0 0 24 24"><path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.4-6.5 4.4v-16a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  };

  function css() {
    if (document.getElementById('pra-feed-css')) return;
    const st = document.createElement('style');
    st.id = 'pra-feed-css';
    st.textContent = `
#pra-feed { position: fixed; inset: 0; z-index: 99000; background: #000; color: #fff; font-family: var(--font-primary, sans-serif); display: flex; flex-direction: column; }
#pra-feed .pf-top { position: absolute; top: 0; left: 0; right: 0; z-index: 4; display: flex; align-items: center; gap: 8px; padding: calc(env(safe-area-inset-top, 0px) + 10px) 10px 14px; background: linear-gradient(rgba(0,0,0,.6), rgba(0,0,0,0)); pointer-events: none; overflow: hidden; }
#pra-feed .pf-top > * { pointer-events: auto; }
#pra-feed .pf-sp { flex: 1; pointer-events: none; }
#pra-feed .pf-toggle { display: flex; align-items: center; gap: 6px; font-size: .74rem; color: #e6e9ec; background: rgba(0,0,0,.4); border: 1px solid rgba(255,255,255,.2); border-radius: 999px; padding: 5px 9px 5px 5px; cursor: pointer; user-select: none; flex-shrink: 0; }
#pra-feed .pf-switch { width: 30px; height: 17px; border-radius: 999px; background: #555; position: relative; transition: background .2s; flex-shrink: 0; }
#pra-feed .pf-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 13px; height: 13px; border-radius: 50%; background: #fff; transition: left .2s; }
#pra-feed .pf-toggle.on .pf-switch { background: #009bff; }
#pra-feed .pf-toggle.on .pf-switch::after { left: 15px; }
#pra-feed .pf-kind { display: flex; background: rgba(0,0,0,.4); border: 1px solid rgba(255,255,255,.2); border-radius: 999px; padding: 2px; flex-shrink: 0; }
#pra-feed .pf-kind button { border: 0; background: none; color: #cfd6dc; font: inherit; font-size: .74rem; padding: 5px 11px; border-radius: 999px; cursor: pointer; }
#pra-feed .pf-kind button.on { background: #fff; color: #000; font-weight: 700; }
#pra-feed .pf-btn { height: 34px; min-width: 34px; border-radius: 999px; border: 1px solid rgba(255,255,255,.25); background: rgba(0,0,0,.4); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; font: inherit; flex-shrink: 0; }
#pra-feed .pf-btn svg { width: 16px; height: 16px; }
#pra-feed .pf-x svg { width: 13px; height: 13px; }
#pra-feed .pf-title { font-family: var(--font-secondary, sans-serif); font-size: .9rem; letter-spacing: .06em; text-transform: uppercase; }
/* Search slides open over the top bar, from the magnifying glass. */
#pra-feed .pf-search { position: absolute; top: calc(env(safe-area-inset-top, 0px) + 10px); right: 10px; height: 34px; width: 34px; display: flex; align-items: center; gap: 6px; border-radius: 999px; background: rgba(20,20,24,.92); border: 1px solid rgba(255,255,255,.25); overflow: hidden; transition: width .28s ease, opacity .2s; opacity: 0; pointer-events: none; z-index: 5; }
#pra-feed.searching .pf-search { width: calc(100% - 20px); opacity: 1; pointer-events: auto; }
#pra-feed .pf-search svg { width: 16px; height: 16px; flex-shrink: 0; margin-left: 10px; color: #aeb6bd; }
#pra-feed .pf-search input { flex: 1; min-width: 0; background: none; border: 0; outline: none; color: #fff; font: inherit; font-size: 16px; }
#pra-feed .pf-search input::-webkit-search-cancel-button { display: none; }
#pra-feed .pf-search .pf-sclose { border: 0; background: none; color: #fff; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; }
#pra-feed .pf-search .pf-sclose svg { width: 12px; height: 12px; margin: 0; color: #fff; }
#pra-feed .pf-scroll { flex: 1; overflow-y: auto; scroll-snap-type: y mandatory; overscroll-behavior: contain; scrollbar-width: none; }
#pra-feed .pf-scroll::-webkit-scrollbar { display: none; }
#pra-feed .pf-slide { position: relative; height: 100%; scroll-snap-align: start; scroll-snap-stop: always; display: flex; align-items: center; justify-content: center; overflow: hidden; background: #000; }
#pra-feed .pf-frame { position: relative; background: #000; }
#pra-feed .pf-slide.short .pf-frame { height: 100%; aspect-ratio: 9 / 16; max-width: 100%; }
#pra-feed .pf-slide.long .pf-frame { width: 100%; aspect-ratio: 16 / 9; max-height: 100%; }
#pra-feed .pf-frame img { width: 100%; height: 100%; object-fit: cover; display: block; }
#pra-feed .pf-frame iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
/* On phones YouTube draws its own Shorts buttons, like count and channel
   over the edges of a Short. The player is made bigger than the frame so
   those edges sit outside it (the video zooms in a little). */
#pra-feed .pf-slide.short .pf-frame { overflow: hidden; }
@media (max-width: 700px) and (pointer: coarse) { #pra-feed .pf-slide.short .pf-frame iframe { inset: -16%; width: 132%; height: 132%; } }
/* Shorts: taps land here (pause / double-tap heart) instead of on YouTube. */
#pra-feed .pf-tap { position: absolute; inset: 0; z-index: 1; }
#pra-feed .pf-rail { position: absolute; right: 8px; bottom: calc(env(safe-area-inset-bottom, 0px) + 96px); display: flex; flex-direction: column; gap: 16px; align-items: center; z-index: 2; }
#pra-feed .pf-act { background: none; border: none; color: #fff; display: flex; flex-direction: column; align-items: center; gap: 3px; cursor: pointer; font: inherit; font-size: .7rem; padding: 0; text-shadow: 0 1px 3px rgba(0,0,0,.7); }
#pra-feed .pf-act .ic { width: 46px; height: 46px; border-radius: 50%; background: rgba(0,0,0,.35); display: flex; align-items: center; justify-content: center; }
#pra-feed .pf-act svg { width: 26px; height: 26px; fill: none; stroke: #fff; stroke-width: 1.7; stroke-linejoin: round; filter: drop-shadow(0 1px 2px rgba(0,0,0,.6)); }
#pra-feed .pf-act.liked svg { fill: #ff3b5c; stroke: #ff3b5c; }
#pra-feed .pf-act.saved svg { fill: #009bff; stroke: #009bff; }
#pra-feed .pf-act.snd svg { stroke: none; }
#pra-feed .pf-act.snd .m { display: none; }
#pra-feed.muted .pf-act.snd .m { display: inline; }
#pra-feed.muted .pf-act.snd .w { display: none; }
#pra-feed .pf-info { position: absolute; left: 0; right: 0; bottom: 0; padding: 50px 74px calc(env(safe-area-inset-bottom, 0px) + 22px) 14px; background: linear-gradient(transparent, rgba(0,0,0,.75)); z-index: 2; pointer-events: none; }
#pra-feed .pf-info .t { font-size: .95rem; font-weight: 600; line-height: 1.35; text-shadow: 0 1px 3px rgba(0,0,0,.8); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
#pra-feed .pf-info .b { font-size: .72rem; color: #cfd6dc; margin-top: 4px; }
@media (min-width: 700px) { #pra-feed .pf-slide.short .pf-info { padding-right: 14px; } }
#pra-feed .pf-slide.long .pf-info { padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 22px); }
#pra-feed .pf-pause { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; pointer-events: none; z-index: 1; }
#pra-feed .pf-slide.paused .pf-pause { display: flex; }
#pra-feed .pf-pause span { width: 70px; height: 70px; border-radius: 50%; background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; }
#pra-feed .pf-pause svg { width: 26px; height: 30px; margin-left: 5px; }
#pra-feed .pf-burst { position: absolute; left: 50%; top: 50%; width: 110px; height: 110px; margin: -55px 0 0 -55px; z-index: 3; pointer-events: none; animation: pfBurst .8s ease-out forwards; }
#pra-feed .pf-burst svg { width: 100%; height: 100%; fill: #ff3b5c; }
@keyframes pfBurst { 0% { transform: scale(.4); opacity: 0; } 25% { transform: scale(1.1); opacity: 1; } 70% { transform: scale(1); opacity: 1; } 100% { transform: scale(1.2); opacity: 0; } }
#pra-feed .pf-empty { margin: auto; padding: 90px 30px 30px; text-align: center; color: #9aa3ab; font-size: .9rem; line-height: 1.5; }
#pra-feed .pf-grid-wrap { flex: 1; overflow-y: auto; padding: calc(env(safe-area-inset-top, 0px) + 62px) 6px 20px; }
#pra-feed .pf-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
@media (min-width: 700px) { #pra-feed .pf-grid { grid-template-columns: repeat(4, 1fr); } }
@media (min-width: 1100px) { #pra-feed .pf-grid { grid-template-columns: repeat(6, 1fr); } }
#pra-feed .pf-tile { position: relative; aspect-ratio: 9 / 14; background: #15151a; border-radius: 6px; overflow: hidden; cursor: pointer; border: none; padding: 0; color: #fff; text-align: left; }
#pra-feed .pf-tile img { width: 100%; height: 100%; object-fit: cover; display: block; }
#pra-feed .pf-tile .pf-tn { position: absolute; left: 0; right: 0; bottom: 0; padding: 18px 6px 5px; font-size: .66rem; line-height: 1.25; background: linear-gradient(transparent, rgba(0,0,0,.85)); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
`;
    document.head.appendChild(st);
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Shorts' own vertical cover frame (falls back to the regular thumbnail).
  const shortThumb = (v) => `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/oar2.jpg`;
  const thumbHtml = (v) => v.kind === 'short'
    ? `<img loading="lazy" src="${shortThumb(v)}" onload="if(this.naturalWidth<=120&&this.dataset.fb!=='1'){this.dataset.fb='1';this.src='${esc(v.thumb)}'}" onerror="this.onerror=null;this.dataset.fb='1';this.src='${esc(v.thumb)}'" alt="">`
    : `<img loading="lazy" src="${esc(v.thumb)}" alt="">`;

  async function api(url, body) {
    const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' } : { credentials: 'same-origin', cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || 'HTTP ' + r.status); e.status = r.status; throw e; }
    return d;
  }

  function isOn() { try { return localStorage.getItem(ON_KEY) !== '0'; } catch { return true; } }
  function setOn(on) { try { localStorage.setItem(ON_KEY, on ? '1' : '0'); } catch {} }

  // ── YouTube player (one at a time, on the slide on screen) ─────────────
  function ytCmd(func, args) {
    const f = scroller?.querySelector('.pf-slide.cur iframe');
    try { f?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: args || [] }), '*'); } catch {}
  }
  function embedUrl(v) {
    const id = encodeURIComponent(v.id);
    const short = v.kind === 'short';
    return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1&mute=${muted ? 1 : 0}` +
      (short ? `&controls=0&loop=1&playlist=${id}` : '&controls=1') + '&origin=' + encodeURIComponent(location.origin);
  }
  function playSlide(i) {
    if (!scroller || i === current) return;
    const prev = scroller.querySelector('.pf-slide.cur');
    if (prev) { prev.classList.remove('cur', 'paused'); prev.querySelector('iframe')?.remove(); }
    const slide = scroller.querySelector(`.pf-slide[data-i="${i}"]`);
    const v = activeList()[i];
    if (!slide || !v) return;
    current = i;
    slide.classList.add('cur');
    slide.querySelector('.pf-frame').insertAdjacentHTML('beforeend',
      `<iframe src="${embedUrl(v)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`);
    if (mode === 'feed') feedIndex = i;
    if (rendered < activeList().length && i >= rendered - 5) renderMore();
  }
  function stopPlayer() {
    scroller?.querySelectorAll('iframe').forEach(f => f.remove());
    scroller?.querySelector('.pf-slide.cur')?.classList.remove('cur');
    current = -1;
  }

  // ── Lists ───────────────────────────────────────────────────────────────
  let savedPlayList = [];
  const activeList = () => mode === 'savedPlay' ? savedPlayList : list;
  const words = () => query.toLowerCase().split(/\s+/).filter(Boolean);
  const titleHit = (v, w) => w.every(x => v.title.toLowerCase().includes(x));
  function filter() {
    const w = words();
    list = (all || []).filter(v => v.kind === kind && (!w.length || titleHit(v, w) || (snippetIds && snippetIds.has(v.id))));
    list.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
    if (w.length) list.sort((a, b) => (titleHit(b, w) ? 1 : 0) - (titleHit(a, w) ? 1 : 0));
  }

  // ── Shell ───────────────────────────────────────────────────────────────
  function topHtml() {
    if (mode !== 'feed') {
      return `<div class="pf-top"><div class="pf-title">Saved</div><span class="pf-sp"></span><button class="pf-btn pf-x" aria-label="Close">${SVG.x}</button></div>`;
    }
    return `<div class="pf-top">
      <div class="pf-toggle ${isOn() ? 'on' : ''}" role="switch" aria-checked="${isOn()}" title="Feed on / off"><span class="pf-switch"></span><span>Feed</span></div>
      <div class="pf-kind"><button data-k="short" class="${kind === 'short' ? 'on' : ''}">Shorts</button><button data-k="long" class="${kind === 'long' ? 'on' : ''}">Long</button></div>
      <span class="pf-sp"></span>
      <button class="pf-btn pf-sbtn" aria-label="Search">${SVG.search}</button>
      <button class="pf-btn pf-saved-btn" aria-label="Saved" title="Saved">${SVG.savedIc}</button>
      <button class="pf-btn pf-x" aria-label="Close">${SVG.x}</button>
    </div>
    <div class="pf-search">${SVG.search}<input type="search" placeholder="Search titles + what's said" enterkeyhint="search" autocomplete="off" value="${esc(query)}"><button class="pf-sclose" aria-label="Close search">${SVG.x}</button></div>`;
  }
  function wireTop() {
    root.querySelector('.pf-x').onclick = onX;
    const t = root.querySelector('.pf-toggle');
    if (t) t.onclick = () => {
      // Off: back to the normal Videos page, and the Videos button opens it from now on.
      setOn(false);
      api('/api/chat/me/feed-on-open', { on: false }).catch(() => {});
      close();
      if (location.pathname !== '/chat-app/moves-dictionary.html') location.href = '/chat-app/moves-dictionary.html';
      else window.dispatchEvent(new Event('pra-feed-toggled'));
    };
    root.querySelectorAll('.pf-kind button').forEach(b => b.onclick = () => {
      if (b.dataset.k === kind) return;
      kind = b.dataset.k;
      try { localStorage.setItem(KIND_KEY, kind); } catch {}
      root.querySelectorAll('.pf-kind button').forEach(x => x.classList.toggle('on', x.dataset.k === kind));
      feedIndex = 0; filter(); mountSlides(0);
    });
    const sb = root.querySelector('.pf-sbtn');
    if (sb) {
      const input = root.querySelector('.pf-search input');
      sb.onclick = () => { root.classList.add('searching'); setTimeout(() => input.focus(), 60); };
      root.querySelector('.pf-sclose').onclick = () => {
        root.classList.remove('searching');
        input.blur();
        if (query) { query = ''; input.value = ''; snippetIds = null; feedIndex = 0; filter(); mountSlides(0); }
      };
      input.oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => runSearch(input.value), 300); };
      input.onkeydown = (e) => { if (e.key === 'Enter') input.blur(); };
    }
    const s = root.querySelector('.pf-saved-btn');
    if (s) s.onclick = showSaved;
  }
  async function runSearch(q) {
    query = q.trim();
    const seq = ++searchSeq;
    snippetIds = null;
    feedIndex = 0; filter(); mountSlides(0);
    if (query.length < 2) return;
    try {
      const d = await api('/api/moves-dictionary/search?q=' + encodeURIComponent(query));
      if (seq !== searchSeq || !root || mode !== 'feed') return;
      snippetIds = new Set((d.matches || []).map(m => m.id));
      filter(); mountSlides(0);
    } catch {}
  }

  function slideHtml(v, i) {
    // Title bottom left: on the video itself for Shorts, under it for long ones.
    const info = `<div class="pf-info"><div class="t">${esc(v.title)}</div>${v.brandName ? `<div class="b">${esc(v.brandName)}</div>` : ''}</div>`;
    return `<div class="pf-slide ${v.kind === 'short' ? 'short' : 'long'}" data-i="${i}">
      <div class="pf-frame">${thumbHtml(v)}${v.kind === 'short' ? '<div class="pf-tap"></div>' + info : ''}</div>
      <div class="pf-pause"><span><svg viewBox="0 0 10 12"><path d="M0 0l10 6-10 6z" fill="#fff"/></svg></span></div>
      <div class="pf-rail">
        <button class="pf-act heart ${me.liked.has(v.id) ? 'liked' : ''}" aria-label="Heart"><span class="ic">${SVG.heart}</span></button>
        <button class="pf-act bm ${isSaved(v.id) ? 'saved' : ''}" aria-label="Save"><span class="ic">${SVG.save}</span></button>
        <button class="pf-act snd" aria-label="Sound"><span class="ic">${SVG.sound}</span></button>
      </div>
      ${v.kind === 'short' ? '' : info}
    </div>`;
  }
  const isSaved = (id) => me.saved.includes(id);

  function mountSlides(startIndex) {
    if (io) { io.disconnect(); io = null; }
    current = -1; rendered = 0;
    let body = root.querySelector('.pf-scroll, .pf-grid-wrap');
    if (!body || !body.classList.contains('pf-scroll')) {
      body?.remove();
      body = document.createElement('div'); body.className = 'pf-scroll';
      root.appendChild(body);
    }
    scroller = body;
    const L = activeList();
    if (!L.length) {
      scroller.innerHTML = `<div class="pf-empty">${query ? 'No videos match.' : 'No videos yet.'}</div>`;
      return;
    }
    scroller.innerHTML = '';
    io = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) playSlide(Number(en.target.dataset.i));
    }, { root: scroller, threshold: 0.6 });
    renderMore(Math.max(BATCH, startIndex + 3));
    scroller.scrollTop = 0;
    if (startIndex > 0) requestAnimationFrame(() => { scroller.scrollTop = startIndex * scroller.clientHeight; });
    if (startIndex === 0) playSlide(0);
  }
  function renderMore(n) {
    const L = activeList();
    const next = L.slice(rendered, rendered + (n || BATCH));
    if (!next.length) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = next.map((v, k) => slideHtml(v, rendered + k)).join('');
    rendered += next.length;
    [...tmp.children].forEach(el => { scroller.appendChild(el); io.observe(el); });
  }

  function onSlideClick(e) {
    const slide = e.target.closest('.pf-slide');
    if (!slide) return;
    const v = activeList()[Number(slide.dataset.i)];
    if (!v) return;
    if (e.target.closest('.heart')) return toggleHeart(slide, v);
    if (e.target.closest('.bm')) return toggleSave(slide, v);
    if (e.target.closest('.snd')) {
      muted = !muted; root.classList.toggle('muted', muted);
      ytCmd(muted ? 'mute' : 'unMute');
      return;
    }
    if (!e.target.closest('.pf-tap')) return;
    // Shorts: single tap = pause/play, double tap = heart.
    const now = Date.now();
    if (slide._lastTap && now - slide._lastTap < 300) {
      clearTimeout(slide._tapTimer); slide._lastTap = 0;
      burst(slide);
      if (!me.liked.has(v.id)) toggleHeart(slide, v);
      return;
    }
    slide._lastTap = now;
    slide._tapTimer = setTimeout(() => {
      if (!slide.classList.contains('cur')) return playSlide(Number(slide.dataset.i));
      const paused = slide.classList.toggle('paused');
      ytCmd(paused ? 'pauseVideo' : 'playVideo');
    }, 260);
  }
  function burst(slide) {
    const b = document.createElement('div'); b.className = 'pf-burst'; b.innerHTML = SVG.heart;
    slide.appendChild(b); setTimeout(() => b.remove(), 850);
  }
  function toggleHeart(slide, v) {
    const on = !me.liked.has(v.id);
    on ? me.liked.add(v.id) : me.liked.delete(v.id);
    slide.querySelector('.heart').classList.toggle('liked', on);
    api('/api/chat/moves/vfeed/heart', { id: v.id, on }).catch(() => {});
  }
  function toggleSave(slide, v) {
    const on = !isSaved(v.id);
    me.saved = me.saved.filter(x => x !== v.id);
    if (on) me.saved.unshift(v.id);
    slide.querySelector('.bm').classList.toggle('saved', on);
    api('/api/chat/moves/vfeed/save', { id: v.id, on }).catch(() => {});
  }

  // ── Views ───────────────────────────────────────────────────────────────
  function showFeed() {
    mode = 'feed';
    root.innerHTML = topHtml();
    root.classList.remove('searching');
    if (query) root.classList.add('searching');
    wireTop();
    mountSlides(feedIndex);
  }
  function showSaved() {
    stopPlayer();
    if (io) { io.disconnect(); io = null; }
    mode = 'saved';
    root.classList.remove('searching');
    root.innerHTML = topHtml() + '<div class="pf-grid-wrap"></div>';
    wireTop();
    scroller = null;
    const byId = new Map((all || []).map(v => [v.id, v]));
    const items = me.saved.map(id => byId.get(id)).filter(Boolean);
    const wrap = root.querySelector('.pf-grid-wrap');
    if (!items.length) { wrap.innerHTML = '<div class="pf-empty">Nothing saved yet. Tap the bookmark on a video to save it here.</div>'; return; }
    wrap.innerHTML = `<div class="pf-grid">${items.map((v, i) => `<button class="pf-tile" data-i="${i}">${thumbHtml(v)}<span class="pf-tn">${esc(v.title)}</span></button>`).join('')}</div>`;
    wrap.querySelectorAll('.pf-tile').forEach(t => t.onclick = () => {
      mode = 'savedPlay'; savedPlayList = items;
      root.innerHTML = topHtml(); wireTop();
      mountSlides(Number(t.dataset.i));
    });
  }
  function onX() {
    if (mode === 'savedPlay') return showSaved();
    if (mode === 'saved') return showFeed();
    // Opened by itself when the app opened: out to their own group chat.
    // Otherwise back to the page they were on (the feed sits over it).
    const toGroup = autoOpened && me.groupConvoId;
    close();
    if (toGroup) {
      if (location.pathname === '/chat-app/chat.html' && typeof window.openConvo === 'function') {
        window.openConvo(me.groupConvoId);
      } else location.href = '/chat-app/chat.html?convo=' + encodeURIComponent(me.groupConvoId);
    }
  }

  async function loadData() {
    const [vids, mine] = await Promise.all([
      all ? Promise.resolve(null) : api('/api/moves-dictionary/youtube'),
      api('/api/chat/moves/vfeed/me'),
    ]);
    if (vids) all = vids.videos || [];
    me = { liked: new Set(mine.liked || []), saved: mine.saved || [], groupConvoId: mine.groupConvoId || null };
    setOn(mine.feedOnOpen !== false);
    return mine;
  }

  async function open({ auto = false } = {}) {
    if (root) return;
    css();
    document.querySelectorAll('video').forEach(v => { try { v.pause(); } catch {} });
    document.querySelectorAll('iframe[src*="youtube"]').forEach(f => { if (!f.closest('#pra-feed')) f.src = 'about:blank'; });
    autoOpened = auto;
    if (!auto) me.groupConvoId = null;
    muted = !!auto; // opened by itself: no sound until they tap the speaker
    mode = 'feed'; query = ''; snippetIds = null; feedIndex = 0;
    root = document.createElement('div');
    root.id = 'pra-feed';
    root.classList.toggle('muted', muted);
    root.innerHTML = topHtml() + '<div class="pf-scroll"><div class="pf-empty">Loading…</div></div>';
    document.body.appendChild(root);
    document.documentElement.style.overflow = 'hidden';
    root.addEventListener('click', (e) => { if (e.target.closest('.pf-slide')) onSlideClick(e); });
    wireTop();
    if (window.PRABack) PRABack.push('pra-feed', () => close(true));
    try { await loadData(); } catch (e) {
      if (!root) return;
      root.querySelector('.pf-scroll').innerHTML = `<div class="pf-empty">${e.status === 403 ? "Videos aren't part of your plan." : "Couldn't load the videos. Check your connection and try again."}</div>`;
      return;
    }
    if (!root) return;
    filter();
    showFeed();
  }
  function close(fromBack) {
    if (!root) return;
    stopPlayer();
    if (io) { io.disconnect(); io = null; }
    root.remove(); root = null; scroller = null;
    document.documentElement.style.overflow = '';
    if (!fromBack && window.PRABack) PRABack.closed('pra-feed');
  }

  // Once per app open, for students who finished Quick Start (or don't have
  // it), when the feed is on.
  async function autoOpen() {
    let fresh = false;
    try { fresh = !sessionStorage.getItem('praFeed.open'); sessionStorage.setItem('praFeed.open', '1'); } catch {}
    if (!fresh) return;
    const qs = window.PRA_QS_PROMISE ? await window.PRA_QS_PROMISE.catch(() => null) : null;
    if (qs && qs.enabled && !qs.completed) return;
    let mine;
    try { mine = await api('/api/chat/moves/vfeed/me'); } catch { return; }
    setOn(mine.feedOnOpen !== false);
    if (mine.feedOnOpen === false) return;
    me.groupConvoId = mine.groupConvoId || null;
    open({ auto: true });
  }

  window.PRAFeed = { open, close, autoOpen, isOn, setOn, isOpen: () => !!root };
})();
