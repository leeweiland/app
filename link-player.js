// link-player.js -- a YouTube link tapped in a chat message plays in the
// app's own player look (Lee 2026-12-24: "they should play in our player
// style with our features"): thin blue bar with the glowing knob, tap =
// play/pause with the flash, slide the bar to scrub, controls fade 2s into
// playback, sound button (starts muted), speed pill (remembered, same key as
// pra-player.js), hold the right side = 2x, double-tap a side = 5s back /
// forward, expand = full screen. Driven by YouTube's iframe API with its own
// controls hidden. Drive / mp4 links don't come here: they get a real
// <video> in the chat's normal .vbox player.
//   PRALinkPlayer.youtube(hostEl, videoId, { start, tall }) -> { destroy() }
(function () {
  if (window.PRALinkPlayer) return;
  const RATES = [0.25, 0.5, 1, 1.5, 2]; // YouTube's own limit is 2x
  const KEY = 'pra-video-speed';
  const savedRate = () => { let r = 1; try { r = Number(localStorage.getItem(KEY)) || 1; } catch {} return RATES.includes(r) ? r : (r > 2 ? 2 : 1); };
  const label = (r) => `${r}x`.replace(/^0\./, '.');
  const SOUND_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  const SOUND_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="m22 9-6 6M16 9l6 6"/></svg>';
  const EXPAND = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="display:block;pointer-events:none"><path d="M9.5 2.5h4v4M13.5 2.5 9.2 6.8M6.5 13.5h-4v-4M2.5 13.5l4.3-4.3"/></svg>';
  const PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="#fff"/></svg>';
  const PAUSE = '<svg viewBox="0 0 24 24"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="#fff"/></svg>';

  const css = document.createElement('style');
  css.textContent = `
    .lp-box { position: absolute; inset: 0; overflow: hidden; background: #000; line-height: normal; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
    /* YouTube's title bar, logo and "more videos" strip sit outside the box:
       the frame is 180px taller than it, same as pra-video.js on the website. */
    .lp-box .lp-frame { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
    .lp-box .lp-frame iframe { position: absolute; left: 0; top: -90px; width: 100%; height: calc(100% + 180px); border: 0; pointer-events: none; }
    .lc-player.lp-fs .lp-frame, .lc-player.lp-fs .lp-cover { inset: auto; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(100vw, 177.78dvh); height: min(100dvh, 56.25vw); }
    /* Paused: our play circle sits over YouTube's own play button. */
    .lp-box .lp-paused { position: absolute; left: 50%; top: 50%; z-index: 3; width: 78px; height: 78px; margin: -39px 0 0 -39px; border-radius: 50%; background: #0b0b0e; box-shadow: 0 0 18px rgba(255,255,255,.35); display: none; align-items: center; justify-content: center; pointer-events: none; }
    .lp-box .lp-paused svg { width: 30px; height: 30px; margin-left: 4px; display: block; }
    .lp-box.started.paused .lp-paused { display: flex; }
    /* Sideways phone with no real full screen: clear of the nav buttons on the side. */
    @media (orientation: landscape) {
      .lc-player.lp-fs.lp-pad .lp-expand { right: max(calc(env(safe-area-inset-right, 0px) + 16px), 76px); }
      .lc-player.lp-fs.lp-pad .lp-bar { left: max(calc(env(safe-area-inset-left, 0px) + 16px), 28px); right: max(calc(env(safe-area-inset-right, 0px) + 16px), 76px); bottom: max(calc(env(safe-area-inset-bottom, 0px) + 12px), 24px); }
      .lc-player.lp-fs.lp-pad .lp-sound { left: max(calc(env(safe-area-inset-left, 0px) + 12px), 28px); }
      .lc-player.lp-fs.lp-pad .lp-speed { left: max(calc(env(safe-area-inset-left, 0px) + 50px), 66px); }
    }
    .lc-player.lp-fs.tall .lp-frame, .lc-player.lp-fs.tall .lp-cover { width: min(100vw, 56.25dvh); height: min(100dvh, 177.78vw); }
    .lp-box .lp-tap { position: absolute; inset: 0; z-index: 2; touch-action: pan-y; -webkit-touch-callout: none; }
    .lp-flash.hold { top: 14px; margin-top: 0; height: 32px; line-height: 32px; border-radius: 16px; animation: none; opacity: 1; }
    .lp-box .lp-cover { position: absolute; inset: 0; z-index: 1; background: #000 center / cover no-repeat; transition: opacity .3s; }
    .lp-box.started .lp-cover { opacity: 0; pointer-events: none; }
    .lp-box .lp-ui { transition: opacity .3s; }
    .lp-box.idle .lp-ui { opacity: 0; }
    .lp-bar { position: absolute; left: 8px; right: 8px; bottom: 8px; z-index: 4; height: 30px; }
    .lp-track { position: relative; height: 30px; cursor: pointer; touch-action: none; }
    .lp-track::before { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 4px; margin-top: -2px; border-radius: 2px; background: rgba(255,255,255,.35); box-shadow: 0 0 3px rgba(0,0,0,.5); }
    .lp-fill { position: absolute; left: 0; top: 50%; height: 4px; margin-top: -2px; width: 0; border-radius: 2px; background: #009bff; }
    .lp-knob { position: absolute; top: 50%; left: 0; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 50%; background: #fff; box-shadow: 0 0 6px 1px rgba(255,255,255,.75); }
    .lp-bar.dragging .lp-knob { width: 12px; height: 12px; margin: -6px 0 0 -6px; }
    .lp-tip { position: absolute; bottom: 26px; transform: translateX(-50%); padding: 2px 7px; border-radius: 6px; background: rgba(0,0,0,.75); color: #fff; font: 700 11px/1.4 system-ui, sans-serif; white-space: nowrap; display: none; }
    .lp-bar.dragging .lp-tip { display: block; }
    .lp-btn { position: absolute; z-index: 5; top: 8px; height: 32px; min-width: 32px; border-radius: 999px; border: none; padding: 0; background: rgba(0,0,0,.55); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; font: 700 12px/32px system-ui, sans-serif; }
    .lp-btn:hover { background: rgba(0,0,0,.75); }
    .lp-btn svg { width: 17px; height: 17px; display: block; }
    .lp-sound { left: 8px; width: 32px; }
    .lp-speed { left: 46px; padding: 0 9px; }
    .lp-expand { right: 44px; width: 32px; }
    .lp-flash { position: absolute; left: 50%; top: 50%; z-index: 3; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; background: rgba(0,0,0,.3); display: flex; align-items: center; justify-content: center; pointer-events: none; animation: lpFlash .6s ease-out forwards; box-shadow: 0 0 14px rgba(255,255,255,.35); }
    .lp-flash svg { width: 20px; height: 20px; display: block; }
    .lp-flash.txt { width: auto; min-width: 46px; padding: 0 12px; border-radius: 23px; color: #fff; font: 800 13px/46px system-ui, sans-serif; }
    .lp-flash.l { left: 22%; } .lp-flash.r { left: 78%; }
    @keyframes lpFlash { 0% { opacity: 0; transform: scale(.7); } 20% { opacity: 1; transform: scale(1); } 100% { opacity: 0; transform: scale(1.18); } }
    .lc-player.lp-fs { position: fixed !important; inset: 0; z-index: 9990; width: 100vw !important; height: 100vh !important; max-height: none !important; aspect-ratio: auto !important; border-radius: 0; }
    .lc-player.lp-fs .lp-expand, .lc-player.lp-fs ~ .lc-close { z-index: 9991; }
    .lc-player.lp-fs { height: 100dvh !important; background: #000; }
    .lc-player.lp-fs .lp-btn { top: calc(env(safe-area-inset-top, 0px) + 12px); }
    .lc-player.lp-fs .lp-bar { left: 16px; right: 16px; bottom: calc(env(safe-area-inset-bottom, 0px) + 16px); }
    /* The phone refused real full screen: keep clear of its status bar and nav buttons. */
    .lc-player.lp-fs.lp-pad .lp-btn { top: max(calc(env(safe-area-inset-top, 0px) + 12px), 40px); }
    .lc-player.lp-fs.lp-pad .lp-bar { bottom: max(calc(env(safe-area-inset-bottom, 0px) + 16px), 64px); }
  `;
  document.head.appendChild(css);

  let apiP = null;
  function api() {
    if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
    if (!apiP) apiP = new Promise((res) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { try { prev && prev(); } catch {} res(window.YT); };
      const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
    });
    return apiP;
  }
  const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); const m = Math.floor(t / 60), s = t % 60; return `${m}:${String(s).padStart(2, '0')}`; };

  // Temporary gesture log (2026-12-24) -> server log "[client-log]".
  const LPV = 'lp7';
  let logN = 0;
  const lplog = (ev, extra) => { if (logN++ > 60) return; try { fetch('/api/chat/client-log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ v: LPV, ev, ...(extra || {}), ua: navigator.userAgent.slice(0, 90) }), keepalive: true }).catch(() => {}); } catch {} };
  function youtube(host, id, opts = {}) {
    lplog('mount', { id });
    host.innerHTML = `<div class="lp-box">
      <div class="lp-frame"><div></div></div>
      <div class="lp-paused">${PLAY}</div>
      <div class="lp-cover" style="background-image:url('https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg')"></div>
      <div class="lp-tap"></div>
      <div class="lp-ui">
        <button type="button" class="lp-btn lp-sound" title="Sound">${SOUND_OFF}</button>
        <button type="button" class="lp-btn lp-speed" title="Speed">1x</button>
        <button type="button" class="lp-btn lp-expand" title="Full screen">${EXPAND}</button>
        <div class="lp-bar"><div class="lp-track"><div class="lp-fill"></div><div class="lp-knob"></div><div class="lp-tip">0:00</div></div></div>
      </div></div>`;
    const box = host.querySelector('.lp-box');
    const $ = (s) => box.querySelector(s);
    const fill = $('.lp-fill'), knob = $('.lp-knob'), tip = $('.lp-tip'), bar = $('.lp-bar'), track = $('.lp-track');
    let p = null, ready = false, dead = false, playing = false, muted = true, rate = savedRate(), dur = 0, dragging = false, held = false;
    let idleT = 0, tickT = 0;
    const flash = (html, side) => {
      box.querySelectorAll('.lp-flash').forEach(el => el.remove());
      const el = document.createElement('div'); el.className = 'lp-flash' + (side ? ' txt ' + side : ''); el.innerHTML = html; box.appendChild(el);
      setTimeout(() => el.remove(), 650);
    };
    const wake = () => { box.classList.remove('idle'); clearTimeout(idleT); if (playing && !dragging) idleT = setTimeout(() => box.classList.add('idle'), 2000); };
    const paint = (t) => { const pct = dur ? Math.min(100, (t / dur) * 100) : 0; fill.style.width = pct + '%'; knob.style.left = pct + '%'; tip.style.left = pct + '%'; tip.textContent = fmt(t); };
    const setSpeedLabel = () => { $('.lp-speed').textContent = label(rate); };
    const setSoundIcon = () => { $('.lp-sound').innerHTML = muted ? SOUND_OFF : SOUND_ON; };
    setSpeedLabel();

    // No YouTube captions over the video (they sat on top of the bar).
    const noCc = () => { try { p.unloadModule('captions'); } catch {} try { p.unloadModule('cc'); } catch {} };
    api().then((YT) => {
      if (dead) return;
      p = new YT.Player(box.querySelector('.lp-frame > div'), {
        videoId: id, host: 'https://www.youtube-nocookie.com',
        playerVars: { autoplay: 1, mute: 1, controls: 0, cc_load_policy: 0, disablekb: 1, fs: 0, iv_load_policy: 3, modestbranding: 1, playsinline: 1, rel: 0, start: opts.start || 0, origin: location.origin },
        events: {
          onReady: () => { if (dead) return; ready = true; lplog('ready'); noCc(); try { p.mute(); p.setPlaybackRate(rate); p.playVideo(); } catch {} },
          onStateChange: (e) => {
            playing = e.data === 1;
            if (e.data === 1) box.classList.remove('paused'); else if (e.data === 2) box.classList.add('paused');
            if (playing) { noCc(); if (!box._uncover) box._uncover = setTimeout(() => box.classList.add('started'), 3000); dur = p.getDuration() || dur; try { if (p.getPlaybackRate() !== (held ? 2 : rate)) p.setPlaybackRate(held ? 2 : rate); } catch {} }
            if (e.data === 0) { try { p.seekTo(0, true); p.pauseVideo(); } catch {} }
            wake();
          },
        },
      });
      tickT = setInterval(() => { if (ready && !dragging) { try { dur = p.getDuration() || dur; paint(p.getCurrentTime()); } catch {} } }, 250);
    });

    // Gestures, same as pra-player.js: tap the middle = play/pause; double-tap
    // a side = 5s back / forward; hold the right side = 2x while held; hold
    // the left side = rewind at 2x while held; slide sideways = scrub (whole
    // width = whole video). A finger here never opens the chat's long-press
    // menu or scrolls the thread sideways.
    const tap = $('.lp-tap');
    let lastTap = 0, tapT = 0, press = null, badgeEl = null;
    const now = () => { try { return p.getCurrentTime() || 0; } catch { return 0; } };
    const badge = (html) => { badgeEl && badgeEl.remove(); badgeEl = document.createElement('div'); badgeEl.className = 'lp-flash txt hold'; badgeEl.style.animation = 'none'; badgeEl.innerHTML = html; box.appendChild(badgeEl); };
    const start2x = () => {
      lplog('2x', { ok: !!(press && !press.moved) });
      if (!press || press.moved) return;
      press.hold = '2x'; held = true; press.wasPlaying = playing;
      try { p.setPlaybackRate(2); if (!playing) p.playVideo(); } catch {}
      badge('2x &#9654;&#9654;');
      try { navigator.vibrate && navigator.vibrate(10); } catch {}
    };
    const startRew = () => {
      lplog('rew', { ok: !!(press && !press.moved) });
      if (!press || press.moved) return;
      press.hold = 'rew'; press.wasPlaying = playing;
      try { p.pauseVideo(); } catch {}
      let t = now();
      press.rewT = setInterval(() => { t = Math.max(0, t - 0.25); try { p.seekTo(t, true); } catch {} paint(t); if (t <= 0) clearInterval(press && press.rewT); }, 125);
      badge('&#9664;&#9664; 2x');
      try { navigator.vibrate && navigator.vibrate(10); } catch {}
    };
    const endHold = (pr) => {
      if (!pr || !pr.hold) return false;
      if (pr.hold === '2x') { held = false; try { p.setPlaybackRate(rate); if (!pr.wasPlaying) p.pauseVideo(); } catch {} }
      else { clearInterval(pr.rewT); try { if (pr.wasPlaying) p.playVideo(); } catch {} }
      badgeEl && badgeEl.remove(); badgeEl = null;
      return true;
    };
    // Fingers use touch events (Android's WebView cancels pointer events
    // inside the scrolling chat, so holds and slides never arrived -- Lee
    // 2026-12-24); the mouse uses pointer events. Same handlers for both.
    const down = (e) => {
      if (!ready) return;
      wake();
      const r = tap.getBoundingClientRect(), fx = (e.clientX - r.left) / (r.width || 1);
      press = { id: e.pointerId, x0: e.clientX, y0: e.clientY, w: r.width || 1, t0: now(), moved: false, scrub: false, wasPlaying: playing, fx };
      if (fx > 0.5 || (fx >= 0.34 && playing)) press.timer = setTimeout(start2x, 420);
      else if (fx < 0.34) press.timer = setTimeout(startRew, 420);
    };
    const move = (e) => {
      if (!press || e.pointerId !== press.id) return;
      const dx = e.clientX - press.x0, dy = e.clientY - press.y0;
      if (!press.moved && Math.hypot(dx, dy) > 10) { press.moved = true; clearTimeout(press.timer); }
      if (press.hold) return;
      if (!press.scrub) {
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy)) return;
        press.scrub = true; lplog('scrub', { dur });
        if (e.pointerType === 'mouse') { try { tap.setPointerCapture(e.pointerId); } catch {} }
        if (press.wasPlaying) { try { p.pauseVideo(); } catch {} }
        dragging = true; bar.classList.add('dragging'); wake();
      }
      if (!dur) return;
      const t = Math.min(dur, Math.max(0, press.t0 + dx / press.w * dur));
      press.to = t; paint(t);
      try { p.seekTo(t, false); } catch {}
    };
    const endPress = (e) => {
      if (!press || e.pointerId !== press.id) return;
      const pr = press; press = null;
      clearTimeout(pr.timer);
      if (endHold(pr)) return;
      if (pr.scrub) {
        dragging = false; bar.classList.remove('dragging');
        try { p.seekTo(pr.to != null ? pr.to : pr.t0, true); if (pr.wasPlaying) p.playVideo(); } catch {}
        wake();
        return;
      }
      if (e.type === 'pointercancel' || pr.moved) return;
      const side = pr.fx < 1 / 3 ? 'l' : pr.fx > 2 / 3 ? 'r' : '', t1 = Date.now();
      if (side && t1 - lastTap < 320) {
        clearTimeout(tapT); lastTap = 0;
        const t = now() + (side === 'l' ? -5 : 5);
        try { p.seekTo(Math.max(0, Math.min(dur || t, t)), true); } catch {}
        paint(t); flash(side === 'l' ? '-5s' : '+5s', side);
        return;
      }
      lastTap = t1;
      clearTimeout(tapT);
      tapT = setTimeout(() => {
        try { if (playing) { p.pauseVideo(); flash(PAUSE); } else { p.playVideo(); flash(PLAY); } } catch {}
      }, side ? 260 : 0);
    };
    const mouseOnly = (fn) => (e) => { if (e.pointerType === 'mouse' && (e.type !== 'pointerdown' || e.button === 0)) fn(e); };
    tap.addEventListener('pointerdown', mouseOnly(down));
    tap.addEventListener('pointermove', mouseOnly(move));
    tap.addEventListener('pointerup', mouseOnly(endPress));
    tap.addEventListener('pointercancel', mouseOnly(endPress));
    const fing = (e, t, type) => ({ pointerId: 'touch', pointerType: 'touch', clientX: t.clientX, clientY: t.clientY, type });
    tap.addEventListener('touchstart', (e) => {
      lplog('touchstart', { ready, n: e.touches.length });
      if (e.touches.length > 1) { if (press) endPress({ pointerId: 'touch', type: 'pointercancel' }); return; }
      down(fing(e, e.changedTouches[0], 'pointerdown'));
    }, { passive: true });
    tap.addEventListener('touchmove', (e) => {
      if (!press) { if (!tap._lgNo) { tap._lgNo = 1; lplog('move-nopress'); } return; }
      const t = e.changedTouches[0];
      if (!press.lg) { press.lg = 1; lplog('move', { dx: Math.round(t.clientX - press.x0), dy: Math.round(t.clientY - press.y0), c: e.cancelable }); }
      move(fing(e, t, 'pointermove'));
      // Holding (2x / rewind), sliding sideways, or not yet clearly scrolling: the page stays put.
      const dx = Math.abs(t.clientX - press.x0), dy = Math.abs(t.clientY - press.y0);
      if (press && (press.hold || press.scrub || dx >= dy) && e.cancelable) e.preventDefault();
    }, { passive: false });
    tap.addEventListener('touchend', (e) => { if (press) { lplog('end', { moved: press.moved, scrub: press.scrub, hold: press.hold || '', fx: Math.round(press.fx * 100), dx: Math.round(e.changedTouches[0].clientX - press.x0) }); const t = e.changedTouches[0]; endPress(fing(e, t, 'pointerup')); if (e.cancelable) e.preventDefault(); } }, { passive: false });
    tap.addEventListener('touchcancel', () => {
      lplog('touchcancel'); if (press) endPress({ pointerId: 'touch', type: 'pointercancel' }); });
    // Keep the chat's long-press menu, the phone's own menu and page scrolling
    // out of the player.
    box.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    box.addEventListener('touchmove', (e) => { e.stopPropagation(); if (press && (press.hold || press.scrub) && e.cancelable) e.preventDefault(); }, { passive: false });
    box.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });

    // Scrub on the bar.
    const seekAt = (x) => { const r = track.getBoundingClientRect(); const t = Math.max(0, Math.min(1, (x - r.left) / r.width)) * (dur || 0); paint(t); return t; };
    track.addEventListener('pointerdown', (e) => {
      if (!ready) return;
      e.preventDefault(); e.stopPropagation();
      dragging = true; bar.classList.add('dragging'); wake();
      try { track.setPointerCapture(e.pointerId); } catch {}
      seekAt(e.clientX);
    });
    track.addEventListener('pointermove', (e) => { if (dragging) seekAt(e.clientX); });
    const endDrag = (e) => { if (!dragging) return; dragging = false; bar.classList.remove('dragging'); try { p.seekTo(seekAt(e.clientX), true); } catch {} wake(); };
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);

    $('.lp-sound').addEventListener('click', (e) => {
      e.stopPropagation(); if (!ready) return;
      muted = !muted; try { muted ? p.mute() : (p.unMute(), p.setVolume(100)); } catch {}
      setSoundIcon(); wake();
    });
    $('.lp-speed').addEventListener('click', (e) => {
      e.stopPropagation();
      rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
      try { localStorage.setItem(KEY, String(rate)); } catch {}
      try { p.setPlaybackRate(rate); } catch {}
      setSpeedLabel(); wake();
    });
    $('.lp-expand').addEventListener('click', (e) => {
      e.stopPropagation();
      const pl = host.closest('.lc-player') || host;
      // Real full screen (Android/desktop hide the status bar and nav
      // buttons); iPhone has none for a page element, so the CSS covers it.
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (pl.classList.contains('lp-fs')) {
        pl.classList.remove('lp-fs', 'lp-pad');
        if (fsEl) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch {} }
      } else {
        pl.classList.add('lp-fs');
        const req = pl.requestFullscreen || pl.webkitRequestFullscreen;
        let pr = null; try { pr = req ? req.call(pl) : null; } catch { pr = null; }
        if (!req) pl.classList.add('lp-pad');
        else if (pr && pr.catch) pr.catch(() => pl.classList.add('lp-pad'));
        const off = () => { if (!(document.fullscreenElement || document.webkitFullscreenElement) && !pl.classList.contains('lp-pad')) { pl.classList.remove('lp-fs'); document.removeEventListener('fullscreenchange', off); document.removeEventListener('webkitfullscreenchange', off); } };
        document.addEventListener('fullscreenchange', off); document.addEventListener('webkitfullscreenchange', off);
      }
      wake();
    });
    box.addEventListener('pointermove', wake);
    wake();
    return { destroy() { dead = true; clearInterval(tickT); clearTimeout(idleT); try { p && p.destroy(); } catch {} host.innerHTML = ''; } };
  }
  window.PRALinkPlayer = { youtube };
})();
