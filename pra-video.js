// pra-video.js -- the app's player on YouTube videos, for the website (Lee,
// 2026-12-18). Same idea as the Videos feed: YouTube plays the video with its
// own controls off and its title / logo cropped out, everything you touch is
// ours and looks like pra-player.js: the video's own thumbnail, tap to play
// with sound, slim bar, sound + speed + full screen buttons.
//   PRAVideo.mount(el, youtubeId, { play, auto }) -> { play, pause, destroy }
//   auto = the protocol pages (program-view.js): plays by itself on screen,
//   always silent until the viewer taps the video itself, loops, stops off
//   screen and the moment its tab or the app goes to the background (Lee,
//   2026-12-18: one kept playing out loud from a tab he wasn't on).
// Framer's PRAVideo component loads this from the app, so a design change here
// shows on the website on the next load.
//   * Tap = play / pause. Double-tap a side = 5s back / forward. Hold the
//     right side = 2x. Slide sideways = scrub.
//   * On a page's hero video the bar moves fast at first (see `ahead`).
//   * Speeds stop at 2x (YouTube's limit). One video plays at a time.
(function () {
  if (window.PRAVideo) return;
  // Moving thumbnails (Lee, 2026-12-18): the video's first 5 seconds, silent, looping over its
  // own thumbnail until it's tapped. One file per video in previews/<id>.mp4
  // (854x480, no sound track); a video not listed here just shows its thumbnail.
  const PREVIEWS = new Set('KXN0dCVWuYA GlqTotL1eMY ZVtzp2-fDvM kE4aZbmHgO0 LL1_iMs4uIM -nIXzksUbuI c80_JJQv8R4 QgTy4ilXgoY eJspY4HTTPQ 1fSjbJfmJoI 2RSZVA7WS5c 3MQZ3lzQk68 94Rb--dth78 B08rESchOkc BoHLTo-NeZw IyeLQEt22Xo K4dWLJI_E4Q La21zP0yTPo MmRMOo3GONI Rg574hdRxLw UWVdHHfEgT8 Wq9A94ZQyYg XxJfg8R11fc gCSzCzeZnmY i9a4PwQwYpk i9zA9UEyFvM ej_3QmYkT-k kwRS6oKHTTo nS4kjBXhliQ nmhd6MNmNF0 oBDYbuuGezg u19LeEPoU5U uBamsYmju_M uHxv42c02w8 xjgPQ41AMHA'.split(' '));
  const PREVIEW_DIR = new URL('previews/', (document.currentScript && document.currentScript.src) || location.origin + '/chat-app/').href;
  // ONLY the top video of the pages Lee listed moves (2026-12-18); every other video shows its
  // regular thumbnail. Page -> its top video. The protocol pages pass opts.preview for theirs.
  const TOP_VIDEO = {
    '/reviews': 'uBamsYmju_M', '/price': 'uBamsYmju_M', '/retreats': '94Rb--dth78', '/levels': 'La21zP0yTPo', '/team': 'xjgPQ41AMHA',
    '/gym': 'B08rESchOkc', '/gym-master-session': 'B08rESchOkc', '/gym-master-session-welcome': 'B08rESchOkc', '/gym-master-session-booking': 'B08rESchOkc', '/gym-thank-you': 'uHxv42c02w8',
    '/online': 'kwRS6oKHTTo', '/online-foundation': 'GlqTotL1eMY', '/online-foundation-welcome': 'c80_JJQv8R4', '/online-thank-you': 'i9zA9UEyFvM',
    '/handstand-challenge': 'GlqTotL1eMY', '/handstand-challenge-welcome': 'c80_JJQv8R4',
    '/fast-track-call': 'BoHLTo-NeZw', '/handstand-challenge-fast-track-call': 'c80_JJQv8R4', '/online-foundation-fast-track-call': 'c80_JJQv8R4',
    '/gym-reg': 'KXN0dCVWuYA', '/online-coaching': 'kE4aZbmHgO0', '/online-training-blocks': 'kE4aZbmHgO0', '/online-training-call': 'c80_JJQv8R4', '/online-training-call-thank-you': 'LL1_iMs4uIM',
  };
  const PAGE = location.pathname.replace(/\/+$/, '');
  // Framer's editor preview isn't on the live site's paths: there the highest video on the page moves (Lee, 2026-12-22).
  const PREVIEWING = !/pacificrimathletics\.com$/.test(location.hostname) && !(PAGE in TOP_VIDEO);
  const isTopVideo = (id) => PREVIEWING || TOP_VIDEO[PAGE] === id;
  // Hero videos only (Lee, 2026-12-27): the bar runs ahead of the video, like Vidalytics. It starts at 3x
  // speed and slows evenly to 1x where the bar reads 75% (37.5% into the video), then keeps easing so bar and
  // video finish together. ahead = video position -> bar position, behind = the way back (for seeking). Both 0..1.
  const ahead = (x) => { if (x <= 0.375) return 3 * x - (8 / 3) * x * x; const u = (x - 0.375) / 0.625; return 0.75 + 0.25 * 2.5 * u / (1 + 1.5 * u); };
  const behind = (y) => { if (y <= 0.75) return (3 - Math.sqrt(9 - (32 / 3) * y)) * 3 / 16; const g = (y - 0.75) / 0.25; return 0.375 + 0.625 * g / (2.5 - 1.5 * g); };
  const RATES = [0.25, 0.5, 1, 1.5, 2];
  const label = (r) => `${r}x`.replace(/^0\./, '.');
  const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const touch = () => matchMedia('(pointer: coarse)').matches;
  const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const SOUND_ON = icon('<path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>');
  const SOUND_OFF = icon('<path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="m22 9-6 6M16 9l6 6"/>');
  const EXPAND = icon('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>');
  const COLLAPSE = icon('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>');
  const PLAY = '<svg viewBox="0 0 20 20"><path d="M6 3.5v13l11-6.5z" fill="#fff"/></svg>';
  const PAUSE = '<svg viewBox="0 0 20 20"><rect x="4.5" y="3.5" width="4" height="13" rx="1" fill="#fff"/><rect x="11.5" y="3.5" width="4" height="13" rx="1" fill="#fff"/></svg>';

  const css = document.createElement('style');
  css.textContent = `
    .prv { position: relative; width: 100%; height: 100%; overflow: hidden; background: #000; cursor: pointer; -webkit-tap-highlight-color: transparent; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
    .prv button { font-family: system-ui, sans-serif; -webkit-tap-highlight-color: transparent; }
    .prv-box { position: absolute; inset: 0; overflow: hidden; }
    .prv-box iframe { position: absolute; top: -90px; left: 0; width: 100%; height: calc(100% + 180px); border: 0; pointer-events: none; }
    .prv-thumb { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; transition: opacity .25s; pointer-events: none; }
    .prv-prev { opacity: 0; } .prv-prev.on { opacity: 1; }
    .prv.live > .prv-thumb { opacity: 0; }
    .prv-tap { position: absolute; inset: 0; z-index: 1; touch-action: pan-y; }
    .prv-play { position: absolute; left: 50%; top: 50%; width: 68px; height: 68px; margin: -34px 0 0 -34px; border-radius: 50%; border: 0; padding: 0; background: rgba(0,0,0,.6); box-shadow: 0 0 18px rgba(255,255,255,.6); display: flex; align-items: center; justify-content: center; z-index: 2; pointer-events: none; transition: background .2s; }
    .prv-play svg { width: 30px; height: 30px; display: block; margin-left: 3px; }
    .prv:hover > .prv-play { background: #009bff; }
    .prv.loading > .prv-play { animation: prvPulse 1s ease-in-out infinite; }
    @keyframes prvPulse { 50% { opacity: .45; } }
    .prv.live > .prv-play { display: none; }
    .prv-btn { position: absolute; z-index: 3; top: 8px; height: 32px; min-width: 32px; border: 0; padding: 0; border-radius: 999px; background: rgba(0,0,0,.55); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: opacity .3s; }
    .prv-btn:hover { background: rgba(0,0,0,.75); }
    .prv-btn svg { width: 17px; height: 17px; display: block; pointer-events: none; }
    .prv-snd { left: 8px; }
    .prv-spd { left: 46px; min-width: 38px; padding: 0 9px; font-weight: 700; font-size: 12px; line-height: 32px; }
    .prv-exp { right: 8px; }
    .prv-hear { position: absolute; z-index: 3; left: 50%; bottom: 46px; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; border: 1px solid rgba(255,255,255,.35); border-radius: 999px; background: rgba(0,0,0,.75); color: #fff; font-weight: 700; font-size: 14px; padding: 9px 16px; cursor: pointer; white-space: nowrap; }
    .prv-hear svg { width: 17px; height: 17px; }
    .prv-bar { position: absolute; z-index: 3; left: 8px; right: 8px; bottom: 6px; height: 30px; cursor: pointer; touch-action: none; transition: opacity .3s; }
    .prv-bar::before { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 4px; margin-top: -2px; border-radius: 2px; background: rgba(255,255,255,.35); box-shadow: 0 0 3px rgba(0,0,0,.5); }
    .prv-fill { position: absolute; left: 0; top: 50%; height: 4px; margin-top: -2px; width: 0; border-radius: 2px; background: #009bff; }
    .prv-knob { position: absolute; top: 50%; left: 0; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 50%; background: #fff; box-shadow: 0 0 6px 1px rgba(255,255,255,.75); }
    .prv.dragging .prv-knob { width: 12px; height: 12px; margin: -6px 0 0 -6px; }
    .prv-tip { display: none; position: absolute; bottom: 26px; transform: translateX(-50%); padding: 2px 7px; border-radius: 6px; background: rgba(0,0,0,.75); color: #fff; font: 700 11px/1.4 system-ui, sans-serif; white-space: nowrap; pointer-events: none; }
    .prv.dragging .prv-tip { display: block; }
    .prv:not(.live) > :is(.prv-btn, .prv-bar, .prv-hear) { display: none; }
    .prv.idle > :is(.prv-btn, .prv-bar) { opacity: 0; pointer-events: none; }
    .prv.idle { cursor: none; }
    .prv-menu { position: absolute; z-index: 5; left: 46px; top: 44px; display: flex; flex-direction: column; background: rgba(10,12,16,.96); border: 1px solid rgba(255,255,255,.2); border-radius: 10px; padding: 4px; box-shadow: 0 8px 24px rgba(0,0,0,.5); max-height: calc(100% - 50px); overflow-y: auto; }
    .prv-menu button { background: none; border: 0; color: #fff; font-weight: 600; font-size: 14px; line-height: 1.2; padding: 6px 18px; text-align: left; border-radius: 6px; cursor: pointer; flex: none; }
    .prv-menu button:hover, .prv-menu button.on { background: #009bff; }
    .prv-flash { position: absolute; z-index: 2; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; background: rgba(0,0,0,.3); display: flex; align-items: center; justify-content: center; pointer-events: none; filter: drop-shadow(0 0 6px rgba(255,255,255,.85)); animation: prvFlash .65s ease-out forwards; }
    .prv-flash svg { width: 20px; height: 20px; }
    .prv-badge { position: absolute; z-index: 2; transform: translate(-50%, -50%); padding: 6px 12px; border-radius: 999px; background: rgba(0,0,0,.6); color: #fff; font: 800 13px/1.2 system-ui, sans-serif; pointer-events: none; white-space: nowrap; }
    @keyframes prvFlash { 0% { opacity: 0; transform: scale(.7); } 20% { opacity: 1; transform: scale(1); } 100% { opacity: 0; transform: scale(1.18); } }
    /* Full screen: real where the browser allows it; on iPhone the player is
       pinned over the whole page (moving it would restart YouTube). */
    .prv.full { border-radius: 0 !important; } .prv.full > .prv-thumb { object-fit: contain; }
    .prv.pinned { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; height: 100dvh !important; z-index: 2147483000 !important; }
    .prv.full > .prv-box { inset: auto; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(100vw, 177.78vh); height: min(100vh, 56.25vw); }
    .prv.full > .prv-btn { top: calc(12px + env(safe-area-inset-top)); height: 40px; min-width: 40px; }
    .prv.full > .prv-snd { left: calc(12px + env(safe-area-inset-left)); }
    .prv.full > .prv-spd { left: calc(60px + env(safe-area-inset-left)); min-width: 46px; font-size: 14px; }
    .prv.full > .prv-exp { right: calc(12px + env(safe-area-inset-right)); }
    .prv.full > .prv-menu { left: calc(60px + env(safe-area-inset-left)); top: calc(58px + env(safe-area-inset-top)); }
    .prv.full > .prv-bar { left: calc(14px + env(safe-area-inset-left)); right: calc(14px + env(safe-area-inset-right)); bottom: calc(12px + env(safe-area-inset-bottom)); }
    .prv-up { transform: none !important; filter: none !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; perspective: none !important; contain: none !important; container-type: normal !important; will-change: auto !important; overflow: visible !important; z-index: 2147483000 !important; -webkit-mask: none !important; mask: none !important; }
    html.prv-lock, html.prv-lock body { overflow: hidden !important; }
  `;
  document.head.appendChild(css);

  let ytReady = null;
  function loadYT() {
    if (window.YT && window.YT.Player) return Promise.resolve();
    if (!ytReady) ytReady = new Promise((res, rej) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { try { prev && prev(); } catch {} res(); };
      const sc = document.createElement('script');
      sc.src = 'https://www.youtube.com/iframe_api';
      sc.onerror = () => { ytReady = null; sc.remove(); rej(new Error('YouTube did not load')); };
      document.head.appendChild(sc);
    });
    return ytReady;
  }
  const players = new Set();

  function mount(host, id, opts = {}) {
    if (host._prv) host._prv.destroy();
    const root = document.createElement('div');
    const q = (s) => root.querySelector(s);
    root.className = 'prv';
    root.innerHTML = `<div class="prv-box"></div><img class="prv-thumb" alt=""><div class="prv-tap"></div>
      <button type="button" class="prv-play" aria-label="Play video">${PLAY}</button>
      <button type="button" class="prv-btn prv-snd"></button><button type="button" class="prv-btn prv-spd" title="Playback speed">1x</button><button type="button" class="prv-btn prv-exp" title="Full screen">${EXPAND}</button>
      <div class="prv-bar"><div class="prv-fill"></div><div class="prv-knob"></div><div class="prv-tip"></div></div>`;
    const thumb = q('.prv-thumb'), tap = q('.prv-tap'), snd = q('.prv-snd'), spd = q('.prv-spd'), exp = q('.prv-exp'), bar = q('.prv-bar');
    // No HD thumbnail: YouTube answers with a tiny gray picture.
    const small = () => { if (!/hqdefault/.test(thumb.src)) thumb.src = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`; };
    thumb.onload = () => { if (thumb.naturalWidth < 200) small(); };
    thumb.onerror = small;
    thumb.src = `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
    host.replaceChildren(root);
    // The clip only loads near the screen and only runs while it can be seen.
    let clip = null, clipIo = null, clipSeen = false;
    // The same video can sit further down its page too (/reviews, /price): only the highest one moves.
    const higherTwin = () => { const y = root.getBoundingClientRect().top; return [...players].some(o => o.root !== root && o.id === id && o.root.isConnected && o.root.offsetWidth && o.root.getBoundingClientRect().top < y - 1); };
    const higherAny = () => { const y = root.getBoundingClientRect().top + scrollY; return [...players].some(o => o.root !== root && o.root.isConnected && o.root.offsetWidth && o.root.getBoundingClientRect().top + scrollY < y - 1); };
    const clipRun = () => {
      if (!clip) return;
      if (opts.preview === undefined && (higherTwin() || (PREVIEWING && higherAny()))) { clip.pause(); clip.classList.remove('on'); return; }
      // The moving thumbnail never runs while any video on the page plays (Lee, 2026-12-22).
      if (clipSeen && !document.hidden && !root.classList.contains('live') && ![...players].some(o => o.wanting())) { if (!clip.src) clip.src = PREVIEW_DIR + id + '.mp4?v=4'; const r = clip.play(); if (r) r.catch(() => {}); } else clip.pause();
    };
    if (!opts.auto && PREVIEWS.has(id) && (opts.preview === undefined ? isTopVideo(id) : opts.preview) && 'IntersectionObserver' in window) {
      clip = document.createElement('video');
      clip.className = 'prv-thumb prv-prev'; clip.muted = clip.defaultMuted = clip.loop = clip.playsInline = true; clip.preload = 'none';
      clip.setAttribute('muted', ''); clip.setAttribute('playsinline', ''); clip.disablePictureInPicture = true; clip.volume = 0;
      clip.addEventListener('playing', () => clip.classList.add('on'));
      thumb.after(clip);
      clipIo = new IntersectionObserver((es) => { clipSeen = es[es.length - 1].isIntersecting; clipRun(); }, { rootMargin: '80px' });
      clipIo.observe(root); document.addEventListener('visibilitychange', clipRun);
    }

    let p = null, ready = false, making = null, want = false, started = false, muted = false, rate = 1;
    let hide = 0, tick = 0, check = 0, gone = false, dragT = null, full = false;
    const auto = !!opts.auto; let stopped = false, quiet = 0; // stopped = the viewer paused it themselves
    if (auto) muted = true;
    const call = (fn, ...a) => { try { return p && ready ? p[fn](...a) : undefined; } catch {} };
    const dur = () => call('getDuration') || 0;
    // Hero = the page's top video (never a copy of it further down, a student story or a protocol lesson).
    let hero = false;
    const isHero = () => !auto && (opts.hero !== undefined ? !!opts.hero : isTopVideo(id) && !higherTwin() && !(PREVIEWING && higherAny()));
    const toBar = (x) => hero ? ahead(Math.max(0, Math.min(1, x))) : x, fromBar = (f) => hero ? behind(f) : f;

    function make() {
      if (making) return making;
      making = loadYT().then(() => {
        if (gone || p) return;
        const el = document.createElement('div');
        q('.prv-box').appendChild(el);
        p = new YT.Player(el, {
          videoId: id, host: 'https://www.youtube-nocookie.com',
          playerVars: { autoplay: 0, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, modestbranding: 1, playsinline: 1, rel: 0, cc_load_policy: 0, origin: location.origin },
          events: { onReady: () => { ready = true; if (want) go(); }, onStateChange: (e) => state(e.data), onError: native },
        });
      }).catch(() => { making = null; if (want) native(); });
      return making;
    }
    // Can't run here (blocked script, embed error): YouTube's own player.
    function native() {
      if (gone || !want) return;
      clearTimeout(check);
      root.innerHTML = `<iframe style="position:absolute;inset:0;width:100%;height:100%;border:0" src="https://www.youtube.com/embed/${id}?autoplay=1&playsinline=1&rel=0" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
    }
    function go() {
      call(muted ? 'mute' : 'unMute'); call('playVideo');
      clearTimeout(check);
      // Sound blocked by the browser: play silently with a "Tap for sound" button.
      check = setTimeout(() => {
        if (gone || !want || started || [1, 3].includes(call('getPlayerState'))) return;
        hush();
      }, 1800);
    }
    function hush() { muted = true; drawSound(); call('mute'); call('playVideo'); hear(); }
    // Sound on from a tap. If the browser refuses, keep playing silently.
    function loud() {
      setMuted(false); call('playVideo'); clearTimeout(quiet);
      quiet = setTimeout(() => { if (!gone && want && !muted && ![1, 3].includes(call('getPlayerState'))) hush(); }, 1200);
    }
    function play() {
      want = true;
      players.forEach(o => { if (o !== api) o.pause(); });
      players.forEach(o => o.clipRun());
      if (!started) root.classList.add('loading');
      if (ready) go(); else make();
      show();
    }
    function pause() { want = false; clearTimeout(check); root.classList.remove('loading'); call('pauseVideo'); show(); players.forEach(o => o.clipRun()); }
    function state(s) {
      if (s === 1) {
        if (!want) { call('pauseVideo'); return; }
        if (!started && !full) hero = isHero();
        started = true; root.classList.add('live'); root.classList.remove('loading'); clipRun();
        if (rate !== 1 && call('getPlaybackRate') !== rate) call('setPlaybackRate', rate);
        clearInterval(tick); tick = setInterval(draw, 200); show();
      } else if (s === 2) { clearInterval(tick); draw(); show(); }
      else if (s === 0 && auto) { call('seekTo', 0, true); if (want) call('playVideo'); }
      else if (s === 0) { // finished: back to its thumbnail
        want = started = false; clearInterval(tick); root.classList.remove('live', 'idle'); if (full) exit();
        call('seekTo', 0, true); call('pauseVideo'); paint(0); players.forEach(o => o.clipRun());
      }
    }
    function paint(f) { f = Math.max(0, Math.min(1, f || 0)) * 100 + '%'; q('.prv-fill').style.width = f; q('.prv-knob').style.left = f; }
    function draw() { if (!root.isConnected) return api.destroy(); if (dragT != null || !dur()) return; const t = call('getCurrentTime') || 0; if (auto && want && dur() - t < 0.4) call('seekTo', 0, true); paint(toBar(t / dur())); } // auto: back to the start just before YouTube's end screen
    function drawSound() { snd.innerHTML = muted ? SOUND_OFF : SOUND_ON; snd.title = muted ? 'Turn sound on' : 'Mute'; if (!muted) q('.prv-hear')?.remove(); }
    function setMuted(m) { muted = m; call(m ? 'mute' : 'unMute'); drawSound(); }
    function hear() {
      if (q('.prv-hear')) return;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'prv-hear'; b.innerHTML = SOUND_ON + 'Tap for sound';
      root.appendChild(b);
    }
    // Buttons + bar fade 2s into playback, come back on pause / touch / mouse.
    function show() {
      root.classList.remove('idle'); clearTimeout(hide);
      hide = setTimeout(() => { if (want && started && dragT == null && !q('.prv-menu')) root.classList.add('idle'); }, 2000);
    }
    function flash(on) {
      root.querySelectorAll('.prv-flash').forEach(x => x.remove());
      const f = document.createElement('div'); f.className = 'prv-flash'; f.innerHTML = on ? PLAY : PAUSE;
      root.appendChild(f); setTimeout(() => f.remove(), 650);
    }
    function badge(html, x, y) {
      root.querySelectorAll('.prv-badge').forEach(b => b.remove());
      const b = document.createElement('div'); b.className = 'prv-badge'; b.innerHTML = html; b.style.left = x; b.style.top = y;
      root.appendChild(b); return b;
    }
    function toggle() { if (!started) { stopped = false; return play(); } stopped = want; if (want) { pause(); flash(false); } else { play(); flash(true); } }
    function skip(s) {
      call('seekTo', Math.max(0, Math.min(dur() - 0.5, (call('getCurrentTime') || 0) + s)), true);
      const b = badge(s > 0 ? '5s &#9654;&#9654;' : '&#9664;&#9664; 5s', s > 0 ? '80%' : '20%', '50%'); setTimeout(() => b.remove(), 700);
      show(); setTimeout(draw, 80);
    }

    // ── Speed ──
    const closeMenu = () => q('.prv-menu')?.remove();
    function openMenu() {
      const m = document.createElement('div'); m.className = 'prv-menu';
      RATES.forEach(r => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = label(r); if (r === rate) b.className = 'on';
        b.onclick = () => { rate = r; spd.textContent = label(r); call('setPlaybackRate', r); closeMenu(); show(); };
        m.appendChild(b);
      });
      root.appendChild(m);
    }

    // ── Full screen ──
    const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
    let ups = [];
    function enter() {
      full = true; root.classList.add('full'); exp.innerHTML = COLLAPSE; exp.title = 'Exit full screen';
      const req = root.requestFullscreen || root.webkitRequestFullscreen;
      if (req) { try { const r = req.call(root, { navigationUI: 'hide' }); if (r && r.catch) r.catch(pin); } catch { pin(); } setTimeout(() => { if (fsEl() !== root) pin(); }, 600); } else pin();
      show();
    }
    function unpin() { root.classList.remove('pinned'); document.documentElement.classList.remove('prv-lock'); ups.forEach(e => e.classList.remove('prv-up')); ups = []; }
    function pin() {
      if (!full || root.classList.contains('pinned')) return;
      root.classList.add('pinned'); document.documentElement.classList.add('prv-lock');
      for (let e = root.parentElement; e && e !== document.body; e = e.parentElement) { e.classList.add('prv-up'); ups.push(e); }
    }
    function exit() {
      if (!full) return;
      full = false; root.classList.remove('full'); unpin();
      exp.innerHTML = EXPAND; exp.title = 'Full screen';
      if (fsEl()) try { const r = (document.exitFullscreen || document.webkitExitFullscreen).call(document); if (r && r.catch) r.catch(() => {}); } catch {}
      show();
    }
    const onFs = () => { if (full && fsEl() === root) unpin(); else if (full && !fsEl() && !root.classList.contains('pinned')) exit(); };
    const onKey = (e) => { if (e.key === 'Escape' && full) exit(); };

    // ── Bar ──
    function dragTo(f) {
      f = Math.max(0, Math.min(1, f)); dragT = fromBar(f) * dur(); paint(f);
      const t = q('.prv-tip'); t.textContent = `${fmt(dragT)} / ${fmt(dur())}`; t.style.left = f * 100 + '%';
      call('seekTo', dragT, false);
    }
    function dragEnd() { if (dragT == null) return; call('seekTo', dragT, true); dragT = null; root.classList.remove('dragging'); show(); }
    const barAt = (e) => { const r = bar.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
    bar.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); root.classList.add('dragging'); try { bar.setPointerCapture(e.pointerId); } catch {} show(); dragTo(barAt(e)); });
    bar.addEventListener('pointermove', (e) => { if (dragT != null) dragTo(barAt(e)); });
    bar.addEventListener('pointerup', dragEnd); bar.addEventListener('pointercancel', dragEnd);

    // ── Picture: tap, double-tap, hold = 2x, slide = scrub ──
    let press = null, last = null, tapTimer = 0;
    tap.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      make();
      const r = tap.getBoundingClientRect(), f = (e.clientX - r.left) / r.width;
      press = { x: e.clientX, y: e.clientY, f, w: r.width, t: call('getCurrentTime') || 0 };
      if (started && f > 0.5) press.timer = setTimeout(() => {
        if (!press || press.moved) return;
        press.held = { was: want };
        if (!want) play();
        call('setPlaybackRate', 2); press.badge = badge('2x &#9654;&#9654;', '50%', '28px');
      }, 420);
    });
    tap.addEventListener('pointermove', (e) => {
      show();
      if (!press || press.held) return;
      const dx = e.clientX - press.x, dy = e.clientY - press.y;
      if (!press.moved && Math.hypot(dx, dy) > 10) {
        press.moved = true; clearTimeout(press.timer);
        press.scrub = started && Math.abs(dx) > Math.abs(dy);
        if (press.scrub) { root.classList.add('dragging'); try { tap.setPointerCapture(e.pointerId); } catch {} }
      }
      if (press.scrub && dur()) dragTo(toBar(press.t / dur()) + dx / press.w);
    });
    const up = (e) => {
      const o = press; press = null; if (!o) return;
      clearTimeout(o.timer);
      if (o.held) { call('setPlaybackRate', rate); o.badge.remove(); if (!o.held.was) pause(); return; }
      if (o.scrub) return dragEnd();
      if (o.moved || e.type === 'pointercancel') return;
      tapped(o.f);
    };
    tap.addEventListener('pointerup', up); tap.addEventListener('pointercancel', up);
    tap.addEventListener('contextmenu', (e) => { if (touch()) e.preventDefault(); });
    function tapped(f) {
      if (q('.prv-menu')) return closeMenu();
      if (want && q('.prv-hear')) return loud();
      const side = !started ? '' : f < 0.34 ? 'l' : f > 0.66 ? 'r' : '', now = Date.now();
      if (!side) { last = null; return toggle(); }
      if (last && last.side === side && now - last.t < 320) { clearTimeout(tapTimer); last = { side, t: now }; return skip(side === 'r' ? 5 : -5); }
      last = { side, t: now }; clearTimeout(tapTimer); tapTimer = setTimeout(() => { last = null; toggle(); }, 280);
    }
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      if (b === snd) { setMuted(!muted); show(); }
      else if (b === spd) { if (q('.prv-menu')) closeMenu(); else openMenu(); show(); }
      else if (b === exp) { if (full) exit(); else enter(); }
      else if (b.classList.contains('prv-hear')) { loud(); show(); }
      else if (b.classList.contains('prv-play')) play(); // keyboard
    });

    // YouTube's player is made just before it's needed, so the tap itself
    // starts it with sound: on hover with a mouse, on a phone when the video
    // has been on screen for a moment.
    root.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') make(); });
    let io = null, dwell = 0;
    // Auto video in a background tab / app: stop. Back on screen it carries on
    // only if it was silent; one playing with sound waits for a tap.
    let onScreen = !('IntersectionObserver' in window);
    const onHide = () => {
      if (document.hidden) { if (want) { if (!muted) stopped = true; pause(); } } else if (onScreen && !stopped && !want) play();
    };
    if (auto && 'IntersectionObserver' in window) {
      io = new IntersectionObserver((es) => es.forEach(e => {
        if (full) return;
        onScreen = e.isIntersecting;
        if (onScreen) { if (!stopped && !want && !document.hidden) play(); } else if (want) pause();
      }), { threshold: 0.5 });
      io.observe(root);
    } else if (touch() && 'IntersectionObserver' in window) {
      io = new IntersectionObserver((es) => es.forEach(e => {
        clearTimeout(dwell);
        if (e.isIntersecting) dwell = setTimeout(() => { make(); io && io.disconnect(); }, 500);
      }), { threshold: 0.5 });
      io.observe(root);
    }
    document.addEventListener('fullscreenchange', onFs); document.addEventListener('webkitfullscreenchange', onFs); document.addEventListener('keydown', onKey);

    const api = {
      root, id, play, pause, clipRun, wanting: () => want, get player() { return p; },
      destroy() {
        gone = true; exit(); players.delete(api); clearInterval(tick); [hide, check, dwell, tapTimer, quiet].forEach(clearTimeout); io && io.disconnect();
        document.removeEventListener('fullscreenchange', onFs); document.removeEventListener('webkitfullscreenchange', onFs); document.removeEventListener('keydown', onKey);
        document.removeEventListener('visibilitychange', onHide); document.removeEventListener('visibilitychange', clipRun); clipIo && clipIo.disconnect();
        try { p && p.destroy(); } catch {}
        if (root.parentNode === host) root.remove();
        if (host._prv === api) host._prv = null;
      },
    };
    players.add(api); host._prv = api; drawSound();
    if (auto) { hear(); document.addEventListener('visibilitychange', onHide); }
    if (opts.play) play();
    return api;
  }
  window.PRAVideo = { mount, hasPreview: (id) => PREVIEWS.has(id) };
})();
