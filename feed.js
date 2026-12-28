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
  // Their Shorts/Longs/Both pick and sound on/off are saved (this phone right
  // away, and their account so other devices follow). Defaults: Both, muted
  // (Lee 2026-12-15: every video starts muted; new key so everyone starts there).
  const KIND_KEY = 'pra-feed-kind', SOUND_KEY = 'pra-feed-sound2', ON_KEY = 'pra-feed-on';
  // Speed pill top left (YouTube plays .25x-2x), remembered on this phone.
  const FRATES = [0.25, 0.5, 1, 1.5, 2], FSPEED_KEY = 'pra-feed-speed';
  let feedRate = (() => { try { const r = Number(localStorage.getItem(FSPEED_KEY)); return FRATES.includes(r) ? r : 1; } catch { return 1; } })();
  const rateLabel = (r) => `${r}x`.replace(/^0\./, '.');
  const setRate = (p, r) => { try { if (p && p.getPlaybackRate && p.getPlaybackRate() !== r) p.setPlaybackRate(r); } catch {} };
  const KINDS = ['short', 'long', 'both'];
  const BATCH = 20;
  let root = null, scroller = null, io = null;
  let all = null, list = [], rendered = 0, current = -1;
  let me = { liked: new Set(), saved: [], groupConvoId: null };
  let mePending = null;
  let kind = (() => { try { const k = localStorage.getItem(KIND_KEY); return KINDS.includes(k) ? k : 'both'; } catch { return 'both'; } })();
  let soundPref = (() => { try { return localStorage.getItem(SOUND_KEY) === '1'; } catch { return false; } })();
  function savePrefs() {
    try { localStorage.setItem(KIND_KEY, kind); localStorage.setItem(SOUND_KEY, soundPref ? '1' : '0'); } catch {}
    fetch('/api/chat/me/feed-prefs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ kind, sound2: soundPref }) }).catch(() => {});
  }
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
#pra-feed .pf-kind button { border: 0; background: none; color: #cfd6dc; font: inherit; font-size: .74rem; padding: 5px 9px; border-radius: 999px; cursor: pointer; }
#pra-feed .pf-kind button.on { background: #fff; color: #000; font-weight: 700; }
#pra-feed .pf-btn { height: 34px; min-width: 34px; border-radius: 999px; border: 1px solid rgba(255,255,255,.25); background: rgba(0,0,0,.4); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; font: inherit; flex-shrink: 0; }
#pra-feed .pf-btn svg { width: 16px; height: 16px; }
@media (max-width: 420px) { #pra-feed .pf-top { gap: 5px; padding-left: 8px; padding-right: 8px; } #pra-feed .pf-btn { height: 32px; min-width: 32px; } #pra-feed .pf-kind button { padding: 5px 8px; } }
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
#pra-feed .pf-slide.short .pf-frame { height: 100%; aspect-ratio: var(--ar, 9 / 16); max-width: 100%; }
#pra-feed .pf-slide.long .pf-frame { width: 100%; aspect-ratio: var(--ar, 16 / 9); max-height: 100%; }
#pra-feed .pf-frame img { width: 100%; height: 100%; object-fit: cover; display: block; }
#pra-feed .pf-frame iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; opacity: 0; }
#pra-feed .pf-slide.live .pf-frame iframe { opacity: 1; }
/* On phones YouTube draws its own Shorts buttons, like count and channel
   over the edges of a Short. The player is made bigger than the frame so
   those edges sit outside it (the video zooms in a little). */
#pra-feed .pf-frame { overflow: hidden; }
/* YouTube's own title / "More videos" / logo sit along the top and bottom
   edges when it starts or pauses: those edges are pushed outside the frame. */
#pra-feed .pf-frame iframe { top: -90px; left: 0; width: 100%; height: calc(100% + 180px); }
/* Phones: Shorts also get YouTube's like/share column down the right side. */
@media (max-width: 700px) and (pointer: coarse) { #pra-feed .pf-slide.short.yt-short .pf-frame iframe { left: -60px; width: calc(100% + 120px); } }
/* Shorts: taps land here (pause / double-tap heart) instead of on YouTube. */
#pra-feed .pf-tap { position: absolute; inset: 0; z-index: 1; }
/* The chat player's bar (chat.html .vc): thin white track, blue fill, small glowing knob. */
#pra-feed .pf-vc { position: absolute; left: 10px; right: 10px; bottom: 6px; z-index: 3; transition: opacity .3s; }
#pra-feed .pf-slide:not(.cur) .pf-vc { display: none; }
#pra-feed .pf-vc.vc-hidden { opacity: 0; }
#pra-feed .vc-track { position: relative; height: 30px; cursor: pointer; touch-action: none; }
#pra-feed .vc-track::before { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 4px; margin-top: -2px; border-radius: 2px; background: rgba(255,255,255,.35); box-shadow: 0 0 3px rgba(0,0,0,.5); }
#pra-feed .vc-fill { position: absolute; left: 0; top: 50%; height: 4px; margin-top: -2px; width: 0; border-radius: 2px; background: #009bff; }
#pra-feed .vc-knob { position: absolute; top: 50%; left: 0; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 50%; background: #fff; box-shadow: 0 0 6px 1px rgba(255,255,255,.75); }
#pra-feed .pf-tip { display: none; position: absolute; bottom: 26px; transform: translateX(-50%); background: rgba(0,0,0,.75); color: #fff; font-size: .72rem; padding: 2px 6px; border-radius: 6px; white-space: nowrap; pointer-events: none; }
#pra-feed .pf-flash { position: absolute; left: 50%; top: 50%; width: 64px; height: 64px; margin: -32px 0 0 -32px; border-radius: 50%; background: rgba(0,0,0,.45); box-shadow: 0 0 18px rgba(0,155,255,.6); display: flex; align-items: center; justify-content: center; z-index: 3; pointer-events: none; animation: pfFlash .65s ease-out forwards; }
#pra-feed .pf-flash svg { width: 22px; height: 26px; }
/* "Tap X to go to your chat" tip -- Quick Start's look (white card, pink glowing arrow, blue ring). */
#pra-feed .pf-xring { position: absolute; z-index: 6; pointer-events: none; border: 2px solid #009bff; border-radius: 999px; box-shadow: 0 0 0 4px rgba(0,155,255,.18), 0 0 18px rgba(0,155,255,.7); animation: pfRing 1.2s ease-in-out infinite; }
@keyframes pfRing { 50% { box-shadow: 0 0 0 9px rgba(0,155,255,.06), 0 0 28px rgba(0,155,255,.95); } }
#pra-feed .pf-xarrow { position: absolute; z-index: 6; width: 26px; height: 48px; pointer-events: none; }
#pra-feed .pf-xarrow svg { width: 100%; height: 100%; overflow: visible; filter: drop-shadow(0 0 6px rgb(255,43,214)) drop-shadow(0 0 2px rgb(255,43,214)); animation: pfBounce .8s ease-in-out infinite; }
@keyframes pfBounce { 50% { transform: translateY(-9px); } }
#pra-feed .pf-xtip { position: absolute; z-index: 6; width: min(290px, calc(100vw - 24px)); background: #fff; color: #0b0b10; border-radius: 14px; box-shadow: 0 0 0 1px rgba(0,0,0,.06), 0 0 40px 10px rgba(0,0,0,.7); padding: 12px 14px 14px; font-family: var(--font-primary, sans-serif); }
#pra-feed .pf-xtip .k { font-size: .94rem; font-weight: 900; color: #0077cc; line-height: 1.25; }
#pra-feed .pf-xtip .t { font-size: .86rem; color: #374151; line-height: 1.45; margin-top: 4px; }
#pra-feed .pf-xtip .f { display: flex; justify-content: flex-end; margin-top: 12px; }
#pra-feed .pf-xtip button { border: none; border-radius: 9px; padding: 9px 18px; font-weight: 800; font-size: .82rem; cursor: pointer; font-family: inherit; background: #009bff; color: #fff; }
@keyframes pfFlash { 0% { transform: scale(.7); opacity: 0; } 25% { transform: scale(1); opacity: 1; } 100% { transform: scale(1.15); opacity: 0; } }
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
#pra-feed .pf-info { position: absolute; left: 0; right: 0; bottom: 0; padding: 50px 74px calc(env(safe-area-inset-bottom, 0px) + 40px) 14px; background: linear-gradient(transparent, rgba(0,0,0,.75)); z-index: 2; pointer-events: none; }
#pra-feed .pf-info .t { font-size: .95rem; font-weight: 600; line-height: 1.35; text-shadow: 0 1px 3px rgba(0,0,0,.8); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
#pra-feed .pf-info .b { font-size: .72rem; color: #cfd6dc; margin-top: 4px; }
@media (min-width: 700px) { #pra-feed .pf-slide.short .pf-info { padding-right: 14px; } }
#pra-feed .pf-slide.long .pf-info { padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 22px); }
#pra-feed .pf-slide.short .pf-vc { bottom: calc(env(safe-area-inset-bottom, 0px) + 6px); }
#pra-feed .pf-speed { position: absolute; left: 10px; top: calc(env(safe-area-inset-top, 0px) + 62px); z-index: 3; height: 30px; min-width: 40px; padding: 0 10px; border-radius: 999px; border: none; background: rgba(0,0,0,.55); color: #fff; font: 700 12px/30px system-ui, sans-serif; cursor: pointer; transition: opacity .3s; }
#pra-feed .pf-slide:not(.cur) .pf-speed { display: none; }
#pra-feed .pf-slide.ui-off .pf-speed { opacity: 0; pointer-events: none; }
#pra-feed .pf-smenu { position: absolute; z-index: 7; display: flex; flex-direction: column; background: rgba(10,12,16,.96); border: 1px solid rgba(255,255,255,.2); border-radius: 10px; padding: 4px; }
#pra-feed .pf-smenu button { background: none; border: 0; color: #fff; font: 600 14px/1.2 system-ui, sans-serif; padding: 8px 18px; text-align: left; border-radius: 6px; cursor: pointer; }
#pra-feed .pf-smenu button.on { background: #009bff; }
#pra-feed .pf-skip, #pra-feed .pf-2x { position: absolute; z-index: 4; padding: 6px 12px; border-radius: 999px; background: rgba(0,0,0,.55); color: #fff; font: 800 13px/1.2 system-ui, sans-serif; pointer-events: none; white-space: nowrap; }
#pra-feed .pf-skip { top: 50%; transform: translate(-50%, -50%); filter: drop-shadow(0 0 6px rgba(0,155,255,.7)); animation: pfSkip .7s ease-out forwards; }
#pra-feed .pf-skip.l { left: 20%; } #pra-feed .pf-skip.r { left: 80%; }
@keyframes pfSkip { 0% { opacity: 0; } 20% { opacity: 1; } 100% { opacity: 0; } }
#pra-feed .pf-2x { left: 50%; top: calc(env(safe-area-inset-top, 0px) + 66px); transform: translateX(-50%); }
#pra-feed .pf-pause { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; pointer-events: none; z-index: 1; }
#pra-feed .pf-slide.paused.cur .pf-pause { display: flex; }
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

  // ── Player (one at a time, on the slide on screen) ──────────────────
  // The video comes from YouTube (IFrame API, its own controls off), but
  // everything you touch is ours, like the chat's video player: tap to
  // pause/play, double-tap to heart, the blue scrub bar with the glowing
  // knob that fades out while it plays.
  let player = null, tick = null, ytReady = null, hideTimer = null;
  function loadYT() {
    if (window.YT && window.YT.Player) return Promise.resolve();
    if (!ytReady) ytReady = new Promise((res) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { try { prev && prev(); } catch {} res(); };
      const sc = document.createElement('script');
      sc.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(sc);
    });
    return ytReady;
  }
  const curSlide = () => scroller?.querySelector('.pf-slide.cur');
  function destroyPlayer() {
    clearInterval(tick); tick = null; clearTimeout(hideTimer);
    if (player) { try { player.destroy(); } catch {} player = null; }
    scroller?.querySelectorAll('.pf-frame iframe').forEach(f => { if (!ahead || !ahead.slide.contains(f)) f.remove(); });
  }
  const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  function drawBar(slide, frac) {
    const f = Math.max(0, Math.min(1, frac || 0)) * 100 + '%';
    const fill = slide.querySelector('.vc-fill'), knob = slide.querySelector('.vc-knob');
    if (fill) fill.style.width = f;
    if (knob) knob.style.left = f;
  }
  function showBar(slide, autoHide) {
    const bar = slide.querySelector('.pf-vc');
    if (!bar) return;
    bar.classList.remove('vc-hidden'); slide.classList.remove('ui-off');
    clearTimeout(hideTimer);
    if (autoHide) hideTimer = setTimeout(() => { if (!slide.classList.contains('paused') && !slide._dragging && !root?.querySelector('.pf-smenu')) { bar.classList.add('vc-hidden'); slide.classList.add('ui-off'); } }, 2000);
  }
  // The next video's player is made ahead of time (loaded, not playing), so
  // a swipe starts it instantly. Players stay invisible until they're really
  // playing, so YouTube's loading screen never shows -- the thumbnail does.
  let ahead = null; // { i, p, slide }
  function makePlayer(slide, v, autoplay) {
    const host = document.createElement('div');
    slide.querySelector('.pf-frame').insertBefore(host, slide.querySelector('.pf-tap'));
    const short = v.kind === 'short';
    const p = new YT.Player(host, {
      videoId: v.id,
      host: 'https://www.youtube-nocookie.com',
      playerVars: { autoplay: autoplay ? 1 : 0, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, modestbranding: 1, playsinline: 1, rel: 0, cc_load_policy: 0, mute: (muted || !autoplay) ? 1 : 0, origin: location.origin },
      events: {
        onReady: () => {
          p._ready = true;
          if (player === p) startPlayback(p, slide);
          // Made ahead: start it silently so YouTube buffers it, then hold it at 0.
          else if (!autoplay) { try { p.mute(); p.playVideo(); } catch {} }
        },
        onStateChange: (e) => {
          if (player !== p) {
            if (!autoplay && e.data === 1 && !p._held) { p._held = true; try { p.pauseVideo(); p.seekTo(0, true); } catch {} }
            return;
          }
          if (e.data === 1) { if (!slide._2x) setRate(p, feedRate); slide.classList.remove('paused'); slide.classList.add('live'); showBar(slide, true); preloadNext(); }
          else if (e.data === 2) { slide.classList.add('paused'); showBar(slide, false); }
          else if (e.data === 0) {
            if (short) { try { p.seekTo(0, true); p.playVideo(); } catch {} }
            else nextSlide();
          }
        },
      },
    });
    return p;
  }
  function startPlayback(p, slide) {
    try { muted ? p.mute() : p.unMute(); p.playVideo(); } catch {}
    setRate(p, feedRate);
    clearInterval(tick);
    tick = setInterval(() => {
      if (player !== p || slide._dragging) return;
      try { const d = p.getDuration(); if (d) drawBar(slide, p.getCurrentTime() / d); } catch {}
    }, 200);
    // Sound blocked without a tap: play silently instead (their setting stays on).
    setTimeout(() => {
      if (player !== p || muted) return;
      try { if (p.getPlayerState() !== 1 && !slide.classList.contains('paused')) { muted = true; root.classList.add('muted'); p.mute(); p.playVideo(); } } catch {}
    }, 1500);
  }
  function dropAhead() {
    if (!ahead) return;
    try { ahead.p.destroy(); } catch {}
    ahead.slide.querySelectorAll('.pf-frame iframe').forEach(f => f.remove());
    ahead = null;
  }
  function preloadNext() {
    const i = current + 1, L = activeList();
    if (!scroller || !L[i] || (ahead && ahead.i === i) || !(window.YT && YT.Player)) return;
    dropAhead();
    const slide = scroller.querySelector(`.pf-slide[data-i="${i}"]`);
    if (!slide) return;
    ahead = { i, slide, p: makePlayer(slide, L[i], false) };
  }
  async function playSlide(i) {
    if (!scroller || i === current) return;
    const prev = curSlide();
    if (prev) prev.classList.remove('cur', 'paused', 'live');
    destroyPlayer();
    const slide = scroller.querySelector(`.pf-slide[data-i="${i}"]`);
    const v = activeList()[i];
    if (!slide || !v) return;
    current = i;
    slide.classList.add('cur');
    drawBar(slide, 0);
    if (mode === 'feed') feedIndex = i;
    if (rendered < activeList().length && i >= rendered - 5) renderMore();
    if (ahead && ahead.i === i && ahead.slide === slide) {
      const p = ahead.p; ahead = null;
      player = p;
      if (p._ready) { startPlayback(p, slide); try { if (p.getPlayerState() === 1) { slide.classList.add('live'); showBar(slide, true); preloadNext(); } } catch {} }
      return;
    }
    dropAhead();
    try { await loadYT(); } catch { return; }
    if (!root || current !== i || !slide.isConnected) return;
    player = makePlayer(slide, v, true);
  }
  function nextSlide() {
    if (!scroller || current + 1 >= activeList().length) return;
    scroller.scrollTo({ top: (current + 1) * scroller.clientHeight, behavior: 'smooth' });
  }
  function stopPlayer() {
    dropAhead();
    destroyPlayer();
    curSlide()?.classList.remove('cur', 'paused');
    current = -1;
  }
  function togglePlay(slide) {
    if (!player) return;
    const pausing = !slide.classList.contains('paused');
    slide.classList.toggle('paused', pausing);
    try { pausing ? player.pauseVideo() : player.playVideo(); } catch {}
    flash(slide, pausing);
    showBar(slide, !pausing);
  }
  function flash(slide, paused) {
    const f = document.createElement('div');
    f.className = 'pf-flash';
    f.innerHTML = paused ? '<svg viewBox="0 0 12 14"><rect x="1" y="1" width="3.5" height="12" rx="1" fill="#fff"/><rect x="7.5" y="1" width="3.5" height="12" rx="1" fill="#fff"/></svg>' : '<svg viewBox="0 0 12 14"><path d="M2 1l9 6-9 6z" fill="#fff"/></svg>';
    slide.querySelector('.pf-frame').appendChild(f);
    setTimeout(() => f.remove(), 650);
  }
  // Scrub bar: drag (or tap) anywhere on it; the time shows over the knob.
  function wireScrub() {
    scroller.addEventListener('pointerdown', (e) => {
      const track = e.target.closest('.vc-track');
      if (!track) return;
      const slide = track.closest('.pf-slide');
      if (!slide.classList.contains('cur') || !player) return;
      e.preventDefault();
      track.setPointerCapture?.(e.pointerId);
      slide._dragging = true;
      showBar(slide, false);
      const tip = track.querySelector('.pf-tip');
      let dur = 0; try { dur = player.getDuration() || 0; } catch {}
      let frac = 0;
      const at = (ev) => {
        const r = track.getBoundingClientRect();
        frac = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
        drawBar(slide, frac);
        tip.textContent = fmt(frac * dur);
        tip.style.display = 'block';
        const half = tip.offsetWidth / 2;
        tip.style.left = Math.max(half, Math.min(r.width - half, frac * r.width)) + 'px';
      };
      at(e);
      const move = (ev) => at(ev);
      const up = () => {
        track.removeEventListener('pointermove', move);
        track.removeEventListener('pointerup', up);
        track.removeEventListener('pointercancel', up);
        tip.style.display = 'none';
        slide._dragging = false;
        try { player.seekTo(frac * dur, true); } catch {}
        showBar(slide, !slide.classList.contains('paused'));
      };
      track.addEventListener('pointermove', move);
      track.addEventListener('pointerup', up);
      track.addEventListener('pointercancel', up);
    });
  }

  // ── Lists ───────────────────────────────────────────────────────────────
  let savedPlayList = [];
  const activeList = () => mode === 'savedPlay' ? savedPlayList : list;
  const words = () => query.toLowerCase().split(/\s+/).filter(Boolean);
  const titleHit = (v, w) => w.every(x => v.title.toLowerCase().includes(x));
  function filter() {
    const w = words();
    list = (all || []).filter(v => (kind === 'both' || v.kind === kind) && (!w.length || titleHit(v, w) || (snippetIds && snippetIds.has(v.id))));
    list.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
    if (w.length) list.sort((a, b) => (titleHit(b, w) ? 1 : 0) - (titleHit(a, w) ? 1 : 0));
  }

  // ── Shell ───────────────────────────────────────────────────────────────
  function topHtml() {
    if (mode !== 'feed') {
      return `<div class="pf-top"><div class="pf-title">Saved</div><span class="pf-sp"></span><button class="pf-btn pf-x" aria-label="Close">${SVG.x}</button></div>`;
    }
    return `<div class="pf-top">
      <div class="pf-toggle ${isOn() ? 'on' : ''}" role="switch" aria-checked="${isOn()}" title="Feed on / off"><span class="pf-switch"></span><span>On</span></div>
      <div class="pf-kind"><button data-k="short" class="${kind === 'short' ? 'on' : ''}">Shorts</button><button data-k="long" class="${kind === 'long' ? 'on' : ''}">Longs</button><button data-k="both" class="${kind === 'both' ? 'on' : ''}">Both</button></div>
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
      savePrefs();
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
    return `<div class="pf-slide ${vert(v) ? 'short' : 'long'}${v.kind === 'short' ? ' yt-short' : ''}" data-i="${i}"${v.ar ? ` style="--ar:${v.ar}"` : ''}>
      <div class="pf-frame">${thumbHtml(v)}<div class="pf-tap"></div>${vert(v) ? info : ''}<div class="pf-vc"><div class="vc-track"><div class="vc-fill"></div><div class="vc-knob"></div><div class="pf-tip"></div></div></div></div>
      <button type="button" class="pf-speed" aria-label="Playback speed">${rateLabel(feedRate)}</button>
      <div class="pf-pause"><span><svg viewBox="0 0 10 12"><path d="M0 0l10 6-10 6z" fill="#fff"/></svg></span></div>
      <div class="pf-rail">
        <button class="pf-act heart ${me.liked.has(v.id) ? 'liked' : ''}" aria-label="Heart"><span class="ic">${SVG.heart}</span></button>
        <button class="pf-act bm ${isSaved(v.id) ? 'saved' : ''}" aria-label="Save"><span class="ic">${SVG.save}</span></button>
        <button class="pf-act snd" aria-label="Sound"><span class="ic">${SVG.sound}</span></button>
      </div>
      ${vert(v) ? '' : info}
    </div>`;
  }
  const isSaved = (id) => me.saved.includes(id);
  // Vertical uploads (every Short, and long videos shot upright) fill the screen like Shorts.
  const vert = (v) => v.kind === 'short' || (v.ar && v.ar < 1);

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
    if (!scroller._scrub) { scroller._scrub = true; wireScrub(); }
    if (!scroller._swipe) { scroller._swipe = true; wireSwipe(); }
    if (!scroller._hold) { scroller._hold = true; wireHold(); }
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
      soundPref = !muted; savePrefs();
      try { muted ? player?.mute() : player?.unMute(); } catch {}
      return;
    }
    if (e.target.closest('.pf-speed')) return speedMenu(e.target.closest('.pf-speed'));
    if (!e.target.closest('.pf-tap')) return;
    if (slide._held) { slide._held = false; return; } // the click that ends a 2x hold
    // Single tap = pause/play. Double tap: left / right side = 5s back /
    // forward (keep tapping to keep going), middle = heart.
    const now = Date.now();
    const r = slide.getBoundingClientRect(), fx = (e.clientX - r.left) / (r.width || 1);
    const side = fx < 0.34 ? 'left' : fx > 0.66 ? 'right' : 'mid';
    if (slide._lastTap && now - slide._lastTap < 300 && slide._lastSide === side) {
      clearTimeout(slide._tapTimer);
      if (side === 'mid') {
        slide._lastTap = 0;
        burst(slide);
        if (!me.liked.has(v.id)) toggleHeart(slide, v);
        return;
      }
      slide._lastTap = now;
      return skipBy(slide, side === 'right' ? 5 : -5);
    }
    slide._lastTap = now; slide._lastSide = side;
    slide._tapTimer = setTimeout(() => {
      if (!slide.classList.contains('cur')) return playSlide(Number(slide.dataset.i));
      togglePlay(slide);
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
  // First times the feed opens by itself: point at the X so they know it
  // takes them to their chat. Gone for good once they tap X or "Got it".
  const XTIP_KEY = 'pra-feed-xtip';
  function hideXTip(forGood) {
    root?.querySelectorAll('.pf-xring, .pf-xarrow, .pf-xtip').forEach(el => el.remove());
    if (forGood) { try { localStorage.setItem(XTIP_KEY, '1'); } catch {} }
  }
  function showXTip() {
    try { if (localStorage.getItem(XTIP_KEY) === '1') return; } catch {}
    const x = root?.querySelector('.pf-x');
    if (!x || mode !== 'feed' || root.querySelector('.pf-xtip')) return;
    const r = x.getBoundingClientRect(), W = root.clientWidth;
    const ring = document.createElement('div'); ring.className = 'pf-xring';
    ring.style.cssText = `left:${r.left - 5}px;top:${r.top - 5}px;width:${r.width + 10}px;height:${r.height + 10}px`;
    const arrow = document.createElement('div'); arrow.className = 'pf-xarrow';
    arrow.innerHTML = '<svg viewBox="0 0 26 48"><path d="M13 1 L24 15 L2 15 Z" fill="rgb(255,43,214)"/><rect x="11" y="14" width="4" height="33" rx="2" fill="rgb(255,43,214)"/></svg>';
    arrow.style.cssText = `left:${r.left + r.width / 2 - 13}px;top:${r.bottom + 12}px`;
    const tip = document.createElement('div'); tip.className = 'pf-xtip';
    tip.innerHTML = `<div class="k">Done watching?</div><div class="t">Tap the <b>X</b> to close the videos and go to ${window.PRA_HOME ? 'your training' : me.groupConvoId ? 'your chat group' : 'your chats'}.</div><div class="f"><button type="button">Got it</button></div>`;
    root.append(ring, arrow, tip);
    const tw = tip.offsetWidth;
    tip.style.left = Math.max(12, Math.min(W - tw - 12, r.right - tw + 6)) + 'px';
    tip.style.top = (r.bottom + 66) + 'px';
    tip.querySelector('button').onclick = (e) => { e.stopPropagation(); hideXTip(true); };
  }

  // Speed menu under the pill.
  function speedMenu(btn) {
    const open = root.querySelector('.pf-smenu');
    if (open) { open.remove(); return; }
    const m = document.createElement('div');
    m.className = 'pf-smenu';
    m.innerHTML = FRATES.map(r => `<button type="button" data-r="${r}" class="${r === feedRate ? 'on' : ''}">${rateLabel(r)}</button>`).join('');
    root.appendChild(m);
    const br = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
    m.style.left = (br.left - rr.left) + 'px'; m.style.top = (br.bottom - rr.top + 6) + 'px';
    m.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('button[data-r]');
      if (b) {
        feedRate = Number(b.dataset.r);
        try { localStorage.setItem(FSPEED_KEY, String(feedRate)); } catch {}
        setRate(player, feedRate);
        root.querySelectorAll('.pf-speed').forEach(x => { x.textContent = rateLabel(feedRate); });
      }
      m.remove();
      const sl = curSlide(); if (sl) showBar(sl, !sl.classList.contains('paused'));
    });
    const sl = curSlide(); if (sl) showBar(sl, false);
  }
  function skipBy(slide, secs) {
    if (!player || !slide.classList.contains('cur')) return;
    try {
      const d = player.getDuration() || 0, t = Math.min(Math.max(0, (player.getCurrentTime() || 0) + secs), Math.max(0, d - 0.5));
      player.seekTo(t, true);
      if (d) drawBar(slide, t / d);
    } catch {}
    slide.querySelectorAll('.pf-skip').forEach(x => x.remove());
    const b = document.createElement('div');
    b.className = 'pf-skip ' + (secs > 0 ? 'r' : 'l');
    b.innerHTML = secs > 0 ? '5s &#9654;&#9654;' : '&#9664;&#9664; 5s';
    slide.querySelector('.pf-frame').appendChild(b);
    setTimeout(() => b.remove(), 750);
    showBar(slide, !slide.classList.contains('paused'));
  }
  // Hold the right side = 2x while held (sound stays as it was); hold the
  // left third = rewind at 2x (Lee, 2026-12-17). Once a hold is on, moving
  // the finger doesn't end it or scroll the feed.
  function wireHold() {
    let h = null;
    scroller.addEventListener('pointerdown', (e) => {
      const tap = e.target.closest('.pf-tap');
      if (!tap || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const slide = tap.closest('.pf-slide');
      if (!slide.classList.contains('cur') || !player) return;
      const r = slide.getBoundingClientRect();
      const f = (e.clientX - r.left) / (r.width || 1);
      const rew = f < 0.34;
      if (!rew && f <= 0.5) return;
      h = { id: e.pointerId, x: e.clientX, y: e.clientY, slide, on: false, rew };
      h.timer = setTimeout(() => {
        if (!h || player == null) return;
        h.on = true; slide._2x = true;
        h.wasPaused = slide.classList.contains('paused');
        const b = document.createElement('div'); b.className = 'pf-2x';
        if (rew) {
          b.innerHTML = '&#9664;&#9664; 2x';
          try { player.pauseVideo(); } catch {}
          let t = 0; try { t = player.getCurrentTime() || 0; } catch {}
          h.rewTimer = setInterval(() => {
            t = Math.max(0, t - 0.2);
            try { player.seekTo(t, true); const d = player.getDuration() || 0; if (d) drawBar(slide, t / d); } catch {}
            if (t <= 0 && h) clearInterval(h.rewTimer);
          }, 100);
        } else {
          b.innerHTML = '2x &#9654;&#9654;';
          try { player.setPlaybackRate(2); if (h.wasPaused) player.playVideo(); } catch {}
        }
        slide.querySelector('.pf-frame').appendChild(b); h.badge = b;
        showBar(slide, false);
        try { navigator.vibrate && navigator.vibrate(10); } catch {}
      }, 420);
    });
    const stop = (e) => {
      if (!h || e.pointerId !== h.id) return;
      if (e.type === 'pointermove' && (h.on || Math.hypot(e.clientX - h.x, e.clientY - h.y) < 10)) return;
      clearTimeout(h.timer);
      const x = h; h = null;
      if (!x.on) return;
      x.slide._2x = false;
      if (x.rew) {
        clearInterval(x.rewTimer);
        try { if (!x.wasPaused) player.playVideo(); } catch {}
      } else {
        setRate(player, feedRate);
        try { if (x.wasPaused) player.pauseVideo(); } catch {}
      }
      x.badge?.remove();
      x.slide._held = true; setTimeout(() => { x.slide._held = false; }, 450);
      showBar(x.slide, !x.slide.classList.contains('paused'));
    };
    scroller.addEventListener('pointermove', stop);
    scroller.addEventListener('pointerup', stop);
    scroller.addEventListener('pointercancel', stop);
    scroller.addEventListener('touchmove', (e) => { if (h && h.on) e.preventDefault(); }, { passive: false });
    scroller.addEventListener('contextmenu', (e) => { if (e.target.closest('.pf-tap')) e.preventDefault(); });
  }

  // A sideways swipe on the video scrubs it (Lee, 2026-12-17; it used to
  // leave the feed for the chat group): the whole width = the whole clip,
  // starting from where it was. Pauses while scrubbing, resumes after.
  function wireSwipe() {
    let sx = 0, sy = 0, on = false, lock = 0, sc = null;
    scroller.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      on = e.touches.length === 1 && !!e.target.closest('.pf-tap') && !!player;
      sx = t.clientX; sy = t.clientY; lock = 0; sc = null;
    }, { passive: true });
    scroller.addEventListener('touchmove', (e) => {
      if (!on || !root) return;
      const slide = curSlide();
      if (!slide || slide._2x) { on = false; return; } // a 2x / rewind hold owns the finger
      const t = e.touches[0], mx = t.clientX - sx, my = t.clientY - sy;
      if (!lock) {
        if (Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.5) lock = 1;
        else if (Math.abs(my) > 12) { lock = -1; }
      }
      if (lock !== 1) return;
      if (e.cancelable) e.preventDefault();
      if (!sc) {
        let t0 = 0, dur = 0; try { t0 = player.getCurrentTime() || 0; dur = player.getDuration() || 0; } catch {}
        if (!dur) { on = false; return; }
        sc = { slide, t0, dur, wasPaused: slide.classList.contains('paused'), t: t0, last: 0 };
        try { player.pauseVideo(); } catch {}
        slide._dragging = true;
        showBar(slide, false);
      }
      const w = slide.getBoundingClientRect().width || 1;
      sc.t = Math.max(0, Math.min(sc.dur - 0.3, sc.t0 + mx / w * sc.dur));
      drawBar(slide, sc.t / sc.dur);
      const tip = slide.querySelector('.pf-tip'), track = slide.querySelector('.vc-track');
      if (tip && track) {
        tip.textContent = fmt(sc.t) + ' / ' + fmt(sc.dur); tip.style.display = 'block';
        const r = track.getBoundingClientRect(), half = tip.offsetWidth / 2;
        tip.style.left = Math.max(half, Math.min(r.width - half, sc.t / sc.dur * r.width)) + 'px';
      }
      const now = Date.now();
      if (now - sc.last > 120) { sc.last = now; try { player.seekTo(sc.t, true); } catch {} }
    }, { passive: false });
    const end = () => {
      if (!on) return;
      on = false;
      if (!sc) return;
      const x = sc; sc = null;
      try { player.seekTo(x.t, true); if (!x.wasPaused) player.playVideo(); } catch {}
      const tip = x.slide.querySelector('.pf-tip'); if (tip) tip.style.display = 'none';
      x.slide._dragging = false;
      x.slide._held = true; setTimeout(() => { x.slide._held = false; }, 450);
      showBar(x.slide, !x.wasPaused);
    };
    scroller.addEventListener('touchend', end, { passive: true });
    scroller.addEventListener('touchcancel', end, { passive: true });
  }
  function slideOut(dir) {
    const r = root; if (!r) return;
    stopPlayer();
    r.style.transition = 'transform .26s cubic-bezier(.3,.6,.3,1)';
    r.style.transform = `translateX(${dir * 105}vw)`;
    toGroup(r);
  }
  async function toGroup(sliding) {
    hideXTip(true);
    if (!me.groupConvoId && mePending) { try { me.groupConvoId = (await mePending).groupConvoId || null; } catch {} }
    const inChat = location.pathname === '/chat-app/chat.html' && typeof window.openConvo === 'function';
    // The group opens behind the feed while it slides off.
    if (me.groupConvoId && inChat) window.openConvo(me.groupConvoId);
    if (sliding) await new Promise(res => setTimeout(res, 270));
    if (root === sliding || !sliding) close();
    if (me.groupConvoId && !inChat) location.href = '/chat-app/chat.html?convo=' + encodeURIComponent(me.groupConvoId);
  }

  async function onX() {
    hideXTip(true);
    if (mode === 'savedPlay') return showSaved();
    if (mode === 'saved') return showFeed();
    // Opened by itself when the app opened: out to their own group chat.
    // Otherwise back to the page they were on (the feed sits over it).
    const auto = autoOpened;
    close();
    // Low-ticket buyers: to their protocol (usually already right under the feed).
    if (auto && window.PRA_HOME) {
      if (location.pathname !== window.PRA_HOME.split('?')[0]) location.href = window.PRA_HOME;
      return;
    }
    // X tapped before their account info arrived: wait for it (it has the group).
    if (auto && !me.groupConvoId && mePending) { try { me.groupConvoId = (await mePending).groupConvoId || null; } catch {} }
    const toGroup = auto && me.groupConvoId;
    if (toGroup) {
      if (location.pathname === '/chat-app/chat.html' && typeof window.openConvo === 'function') {
        window.openConvo(me.groupConvoId);
      } else location.href = '/chat-app/chat.html?convo=' + encodeURIComponent(me.groupConvoId);
    }
  }

  // The video list: last copy saved on this phone shows at once; a fresh
  // copy is fetched in the background (feed-list, the trimmed version).
  const LIST_KEY = 'pra-feed-list';
  const decodeList = (d) => (d.v || []).map(a => ({ id: a[0], kind: a[1] === 's' ? 'short' : 'long', title: a[2], brandName: a[3], ar: a[4] || null, publishedAt: a[5], thumb: `https://i.ytimg.com/vi/${a[0]}/mqdefault.jpg` }));
  try { const c = localStorage.getItem(LIST_KEY); if (c) all = decodeList(JSON.parse(c)); } catch {}
  let listPromise = null, listAt = 0;
  function fetchList() {
    // The app can stay open for days: ask again when the feed is opened later.
    if (listPromise && Date.now() - listAt > 60000) listPromise = null;
    if (!listPromise) listAt = Date.now();
    if (!listPromise) listPromise = fetch('/api/moves-dictionary/feed-list', { credentials: 'same-origin' })
      .then(r => r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status)))
      .then(t => { const fresh = decodeList(JSON.parse(t)); try { localStorage.setItem(LIST_KEY, t); } catch {} return fresh; })
      .catch(e => { listPromise = null; throw e; });
    return listPromise;
  }
  function applyMe(mine) {
    me = { liked: new Set(mine.liked || []), saved: mine.saved || [], groupConvoId: mine.groupConvoId || null };
    setOn(mine.feedOnOpen !== false);
    if (typeof mine.feedSound2 === 'boolean' && mine.feedSound2 !== soundPref) {
      soundPref = mine.feedSound2; try { localStorage.setItem(SOUND_KEY, soundPref ? '1' : '0'); } catch {}
      muted = pending || !soundPref; root?.classList.toggle('muted', muted);
      try { muted ? player?.mute() : player?.unMute(); } catch {}
    }
    if (!root) return;
    // Their account's saved Shorts/Longs/Both (set on another device) wins.
    if (KINDS.includes(mine.feedKind) && mine.feedKind !== kind) {
      kind = mine.feedKind; try { localStorage.setItem(KIND_KEY, kind); } catch {}
      root.querySelectorAll('.pf-kind button').forEach(x => x.classList.toggle('on', x.dataset.k === kind));
      if (mode === 'feed') { feedIndex = 0; filter(); mountSlides(0); }
      return;
    }
    root.querySelectorAll('.pf-slide').forEach(sl => {
      const v = activeList()[Number(sl.dataset.i)];
      if (!v) return;
      sl.querySelector('.heart')?.classList.toggle('liked', me.liked.has(v.id));
      sl.querySelector('.bm')?.classList.toggle('saved', isSaved(v.id));
    });
  }

  // pending: built behind the app-open black cover (silent) while the app
  // still decides whether the feed shows -- so the first video is already
  // loading/playing when the cover comes off. reveal() takes the cover down.
  let pending = false;
  async function open({ auto = false, hidden = false } = {}) {
    if (root) return;
    pending = hidden;
    css();
    document.querySelectorAll('video').forEach(v => { try { v.pause(); } catch {} });
    document.querySelectorAll('iframe[src*="youtube"]').forEach(f => { if (!f.closest('#pra-feed')) f.src = 'about:blank'; });
    autoOpened = auto;
    if (!auto) me.groupConvoId = null;
    muted = pending || !soundPref; // their saved sound setting (silent while behind the cover)
    mode = 'feed'; query = ''; snippetIds = null; feedIndex = 0;
    root = document.createElement('div');
    root.id = 'pra-feed';
    root.classList.toggle('muted', muted);
    root.innerHTML = topHtml() + '<div class="pf-scroll"><div class="pf-empty">Loading…</div></div>';
    document.body.appendChild(root);
    if (!pending) window.PRAFeedCoverDone && window.PRAFeedCoverDone();
    document.documentElement.style.overflow = 'hidden';
    root.addEventListener('click', (e) => { if (e.target.closest('.pf-slide')) onSlideClick(e); });
    wireTop();
    if (window.PRABack) PRABack.push('pra-feed', () => close(true));
    const fail = (e) => { if (root) { stopPlayer(); root.querySelector('.pf-scroll, .pf-grid-wrap').innerHTML = `<div class="pf-empty">${e && e.status === 403 ? "Videos aren't part of your plan." : "Couldn't load the videos. Check your connection and try again."}</div>`; } };
    const mePromise = mePending = api('/api/chat/moves/vfeed/me');
    const openedAt = Date.now(), opened = root;
    if (all && all.length) fetchList().then(fresh => {
      all = fresh;
      // A video published since this phone's saved copy goes on top right
      // away, unless they're already watching (then it's there next time).
      if (root !== opened || mode !== 'feed' || query || feedIndex !== 0 || !list.length || (!pending && Date.now() - openedAt > 5000)) return;
      const was = list[0].id, before = list;
      filter();
      if (list.length && list[0].id !== was) { stopPlayer(); mountSlides(0); } else list = before;
    }).catch(() => {});
    else { try { all = await fetchList(); } catch (e) { return fail(e); } }
    if (!root) return;
    filter();
    showFeed();
    if (auto && !pending) setTimeout(() => { if (root && autoOpened) showXTip(); }, 1500);
    mePromise.then((mine) => {
      if (!root) return;
      // Opened by itself, but they'd switched it off on another device.
      if (auto && mine.feedOnOpen === false) { setOn(false); return close(); }
      applyMe(mine);
    }).catch((e) => { if (e.status === 403) fail(e); });
  }
  function reveal() {
    window.PRAFeedCoverDone && window.PRAFeedCoverDone();
    if (!pending || !root) { pending = false; return; }
    pending = false;
    setTimeout(() => { if (root && autoOpened) showXTip(); }, 1500);
    if (soundPref) {
      muted = false; root.classList.remove('muted');
      const p = player;
      try { p && p.unMute(); } catch {}
      // Sound not allowed without a tap here: keep playing silently.
      setTimeout(() => { try { if (player === p && p && p.getPlayerState() !== 1 && !curSlide()?.classList.contains('paused')) { muted = true; root?.classList.add('muted'); p.mute(); p.playVideo(); } } catch {} }, 800);
    }
  }
  function close(fromBack) {
    if (!root) return;
    pending = false;
    stopPlayer();
    if (io) { io.disconnect(); io = null; }
    root.remove(); root = null; scroller = null;
    document.documentElement.style.overflow = '';
    if (!fromBack && window.PRABack) PRABack.closed('pra-feed');
  }

  // Once per app open, for students who finished Quick Start (or don't have
  // it), when the feed is on.
  async function autoOpen() {
    const done = () => { window.PRAFeedCoverDone && window.PRAFeedCoverDone(); };
    let fresh = false;
    try { fresh = !sessionStorage.getItem('praFeed.open'); sessionStorage.setItem('praFeed.open', '1'); } catch {}
    if (!fresh || !isOn() || window.PRA_FEED_BYPASS) return done();
    // Build it behind the black cover now, so the first video loads while
    // the checks below finish; shown (reveal) or quietly closed after.
    const cover = !!document.getElementById('pra-feed-cover');
    if (cover) open({ auto: true, hidden: true });
    const skip = () => { if (cover && root) close(); done(); };
    // In the app, give a tapped notification a moment to arrive first (it
    // comes in right after launch) -- it skips the feed.
    if (window.Capacitor?.isNativePlatform?.()) { const wait = 700 - performance.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait)); }
    const qs = window.PRA_QS_PROMISE ? await window.PRA_QS_PROMISE.catch(() => null) : null;
    if (qs && qs.enabled && !qs.completed) return skip();
    if (window.PRA_FEED_BYPASS || (cover && !root)) return skip();
    // Remembered so the next app open can cover the chat right away (no flash).
    try { localStorage.setItem('pra-feed-auto', '1'); } catch {}
    if (cover) reveal(); else open({ auto: true });
  }

  // Warm up as soon as this file loads: the list and YouTube's player code.
  for (const h of ['https://www.youtube-nocookie.com', 'https://www.youtube.com', 'https://i.ytimg.com', 'https://www.google.com']) {
    const l = document.createElement('link'); l.rel = 'preconnect'; l.href = h; l.crossOrigin = ''; document.head.appendChild(l);
  }
  fetchList().catch(() => {});
  loadYT().catch(() => {});

  window.PRAFeed = { open, close, autoOpen, isOn, setOn, isOpen: () => !!root };
})();
