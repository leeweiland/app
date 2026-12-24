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
    .lp-box { position: absolute; inset: 0; overflow: hidden; background: #000; line-height: normal; user-select: none; -webkit-user-select: none; }
    .lp-box .lp-frame, .lp-box .lp-frame iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; pointer-events: none; }
    .lp-box .lp-tap { position: absolute; inset: 0; z-index: 2; touch-action: manipulation; }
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

  function youtube(host, id, opts = {}) {
    host.innerHTML = `<div class="lp-box">
      <div class="lp-frame"><div></div></div>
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

    api().then((YT) => {
      if (dead) return;
      p = new YT.Player(box.querySelector('.lp-frame > div'), {
        videoId: id, host: 'https://www.youtube-nocookie.com',
        playerVars: { autoplay: 1, mute: 1, controls: 0, cc_load_policy: 0, disablekb: 1, fs: 0, iv_load_policy: 3, modestbranding: 1, playsinline: 1, rel: 0, start: opts.start || 0, origin: location.origin },
        events: {
          onReady: () => { if (dead) return; ready = true; try { p.mute(); p.setPlaybackRate(rate); p.playVideo(); } catch {} },
          onStateChange: (e) => {
            playing = e.data === 1;
            if (playing) { box.classList.add('started'); dur = p.getDuration() || dur; try { if (p.getPlaybackRate() !== (held ? 2 : rate)) p.setPlaybackRate(held ? 2 : rate); } catch {} }
            if (e.data === 0) { try { p.seekTo(0, true); p.pauseVideo(); } catch {} }
            wake();
          },
        },
      });
      tickT = setInterval(() => { if (ready && !dragging) { try { dur = p.getDuration() || dur; paint(p.getCurrentTime()); } catch {} } }, 250);
    });

    // Tap = play/pause; double-tap a side = 5s; hold the right side = 2x.
    const tap = $('.lp-tap');
    let lastTap = 0, tapT = 0, holdT = 0, downX = 0, downAt = 0;
    tap.addEventListener('pointerdown', (e) => {
      downX = e.clientX; downAt = Date.now(); wake();
      const r = tap.getBoundingClientRect();
      if (e.clientX > r.left + r.width * 0.66) holdT = setTimeout(() => { held = true; try { p.setPlaybackRate(2); } catch {} flash('2x', 'r'); }, 450);
    });
    const endHold = () => { clearTimeout(holdT); if (held) { held = false; try { p.setPlaybackRate(rate); } catch {} return true; } return false; };
    tap.addEventListener('pointerup', (e) => {
      if (endHold()) return;
      if (!ready) return;
      const r = tap.getBoundingClientRect(), now = Date.now();
      const side = e.clientX < r.left + r.width / 3 ? 'l' : e.clientX > r.left + r.width * 2 / 3 ? 'r' : '';
      if (side && now - lastTap < 300) {
        clearTimeout(tapT); lastTap = 0;
        const t = p.getCurrentTime() + (side === 'l' ? -5 : 5);
        p.seekTo(Math.max(0, Math.min(dur || t, t)), true); paint(t);
        flash(side === 'l' ? '-5s' : '+5s', side);
        return;
      }
      lastTap = now;
      tapT = setTimeout(() => {
        if (playing) { p.pauseVideo(); flash(PAUSE); } else { p.playVideo(); flash(PLAY); }
      }, side ? 260 : 0);
    });
    tap.addEventListener('pointercancel', endHold);
    tap.addEventListener('pointerleave', endHold);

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
      pl.classList.toggle('lp-fs');
      wake();
    });
    box.addEventListener('pointermove', wake);
    wake();
    return { destroy() { dead = true; clearInterval(tickT); clearTimeout(idleT); try { p && p.destroy(); } catch {} host.innerHTML = ''; } };
  }
  window.PRALinkPlayer = { youtube };
})();
