// Upload celebration (Lee 2026-12-20): when a student sends a video -- one
// clip or a whole multi-video pick -- they get ONE Quick Start-style reward:
// the first frame of their (first) video on a dark gray panel with a loading
// spinner while it sends, one athlete move popping in above it, a burst of
// coins (with ninjas and flexed arms, like Quick Start), a gold "+N" for the
// videos sent, and the 8-bit coin sound. Never one per video in a batch.
//
// Called from upload-queue.js enqueue(). Preview from the console:
//   PRAUploadCelebrate.preview()
(function () {
  if (window.PRAUploadCelebrate) return;

  // Same real-footage silhouettes as Quick Start (assets/quickstart/*.webp),
  // a different one each time.
  const FIGURES = ['handstand', 'cflip', 'hoop_georgia', 'humanflag', 'flip', 'silks_alexis', 'airflare', 'frontflip', 'hoop_sedona', 'press'];
  const FIG_SRC = (n) => `/chat-app/assets/quickstart/${n}.webp?v=7`;
  const FIG_KEY = 'praUploadFig.v2';
  // Random each time (Lee 2026-12-20), never the same move twice in a row.
  function nextFigure() {
    let last = -1;
    try { last = Number(localStorage.getItem(FIG_KEY)); } catch {}
    let i = Math.floor(Math.random() * FIGURES.length);
    if (i === last) i = (i + 1 + Math.floor(Math.random() * (FIGURES.length - 1))) % FIGURES.length;
    try { localStorage.setItem(FIG_KEY, String(i)); } catch {}
    return FIGURES[i];
  }

  const css = `
  .puc-fx { position: fixed; inset: 0; z-index: 9602; pointer-events: none; overflow: hidden; }
  .puc-card { position: absolute; left: 50%; top: 50%; width: 168px; padding: 6px; box-sizing: border-box; border-radius: 16px;
    background: #1e2027; border: 1px solid rgba(255,255,255,.1); box-shadow: 0 14px 40px rgba(0,0,0,.6), 0 0 26px rgba(255,210,63,.25);
    transform: translate(-50%, -50%); animation: pucCard 2.9s cubic-bezier(.2,.9,.3,1.2) forwards; }
  @keyframes pucCard { 0% { opacity: 0; transform: translate(-50%, -40%) scale(.7); } 12% { opacity: 1; transform: translate(-50%, -50%) scale(1.04); }
    20% { transform: translate(-50%, -50%) scale(1); } 85% { opacity: 1; transform: translate(-50%, -50%) scale(1); } 100% { opacity: 0; transform: translate(-50%, -54%) scale(.96); } }
  .puc-thumb { position: relative; width: 100%; aspect-ratio: 4 / 5; border-radius: 11px; overflow: hidden; background: #2a2d36; }
  .puc-thumb video, .puc-thumb img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
  .puc-thumb::after { content: ''; position: absolute; inset: 0; background: rgba(0,0,0,.35); }
  .puc-spin { position: absolute; left: 50%; top: 50%; width: 38px; height: 38px; margin: -19px 0 0 -19px; z-index: 1; border-radius: 50%;
    border: 3.5px solid rgba(255,255,255,.25); border-top-color: #fff; animation: pucSpin .8s linear infinite; filter: drop-shadow(0 0 4px rgba(0,0,0,.6)); }
  @keyframes pucSpin { to { transform: rotate(360deg); } }
  .puc-count { position: absolute; right: 9px; bottom: 7px; z-index: 1; color: #d4af37; font: 800 .74rem/1 var(--font-secondary, sans-serif); text-shadow: 0 0 6px rgba(0,0,0,.8); }
  .puc-fig { position: absolute; width: 150px; height: 150px; margin: -75px 0 0 -75px; isolation: isolate; animation: pucFigIn 2.7s ease-out forwards; }
  .puc-fig::before { content: ''; position: absolute; inset: -14%; z-index: -1; border-radius: 50%; background: radial-gradient(circle, rgba(0,0,0,.82) 0%, rgba(0,0,0,.6) 52%, rgba(0,0,0,0) 72%);
    backdrop-filter: blur(9px); -webkit-backdrop-filter: blur(9px); -webkit-mask-image: radial-gradient(circle, #000 55%, transparent 72%); mask-image: radial-gradient(circle, #000 55%, transparent 72%); }
  .puc-fig img { width: 100%; height: 100%; object-fit: contain; display: block; filter: drop-shadow(0 0 7px rgba(0,155,255,.95)) drop-shadow(0 0 2px rgba(255,255,255,.9)); }
  @keyframes pucFigIn { 0% { opacity: 0; transform: scale(.4) translateY(20px); } 15% { opacity: 1; transform: scale(1.05) translateY(0); } 82% { opacity: 1; transform: scale(1); } 100% { opacity: 0; transform: scale(.95) translateY(-10px); } }
  .puc-coin { position: absolute; border-radius: 50%; display: flex; align-items: center; justify-content: center;
    background: radial-gradient(circle at 32% 28%, #fff8d0 0 14%, #ffe066 32%, #f5b800 62%, #c98a00 100%);
    box-shadow: inset 0 0 0 2.5px #9a6a00, inset 0 0 0 5px #ffd84a, inset 0 0 0 6.5px #b88000, 0 0 12px rgba(255,210,63,.85), 0 2px 4px rgba(0,0,0,.5);
    animation: pucFlip .6s linear infinite; }
  .puc-coin::after { content: "\\2605"; color: #b07a00; font-size: 52%; line-height: 1; text-shadow: 0 1px 0 #fff3b0, 0 -1px 0 #8a5c00; }
  @keyframes pucFlip { 50% { transform: scaleX(.15); } }
  .puc-emoji { position: absolute; font-size: 40px; line-height: 1; transform: translate(-50%,-50%); filter: drop-shadow(0 0 2px #fff) drop-shadow(0 0 10px rgba(255,210,63,.9)); }
  .puc-plus { position: absolute; font-weight: 900; font-size: 1.5rem; color: #ffd23f; font-family: var(--font-primary, sans-serif);
    text-shadow: 0 0 10px rgba(255,210,63,.8), 0 2px 0 #7a5600; animation: pucPlus 1.5s ease-out .15s both; transform: translate(-50%, 0); }
  @keyframes pucPlus { 0% { opacity: 0; transform: translate(-50%, 10px) scale(.6); } 20% { opacity: 1; transform: translate(-50%, -10px) scale(1.15); } 100% { opacity: 0; transform: translate(-50%, -60px) scale(1); } }
  @media (prefers-reduced-motion: reduce) { .puc-card, .puc-fig { animation-duration: .01s; animation-delay: 2.4s; } }
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // ── 8-bit coin sound (same notes as Quick Start's step reward) ─────────
  let actx = null, master = null;
  function ac() {
    try {
      if (!actx) {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        master = actx.createGain(); master.gain.value = 0.9;
        master.connect(actx.createDynamicsCompressor()).connect(actx.destination);
      }
      if (actx.state === 'suspended') actx.resume();
    } catch {}
    return actx;
  }
  const NOTE = (n) => {
    const m = /^([A-G])([#b]?)(\d)$/.exec(n); if (!m) return 0;
    const semi = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return 440 * Math.pow(2, (semi - 9) / 12 + (Number(m[3]) - 4));
  };
  function tone(freq, start, dur, type, vol, release = 0.02) {
    const c = ac(); if (!c || !freq) return;
    const t0 = c.currentTime + start;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t0);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.005);
    g.gain.setValueAtTime(vol, t0 + dur); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + release);
    o.connect(g).connect(master); o.start(t0); o.stop(t0 + dur + release + 0.02);
  }
  function coinSound() {
    const blip = (t) => { tone(NOTE('A5'), t, 0.06, 'square', 0.05, 0.01); tone(NOTE('E6'), t + 0.06, 0.22, 'square', 0.05, 0.12); };
    blip(0); blip(0.11);
    [[NOTE('E7'), 0.2], [NOTE('B6'), 0.25], [NOTE('G#7'), 0.3]].forEach(([f, t]) => tone(f, t, 0.09, 'sine', 0.05, 0.15));
    ['C5', 'G5', 'E5', 'C6', 'G5', 'E6', 'C6', 'G6'].forEach((n, i) => tone(NOTE(n), 0.42 + i * 0.045, 0.04, 'square', 0.035, 0.01));
    tone(NOTE('C7'), 0.42 + 8 * 0.045, 0.24, 'square', 0.04, 0.1);
  }

  // ── Coin burst (coins + ninjas + flexed arms, Quick Start physics) ─────
  const BURST_EMOJI = ['\u{1F977}', '\u{1F4AA}'];
  function coinBurst(fx, x, y, n) {
    const coins = [];
    for (let i = 0; i < n; i++) {
      const emoji = i % 3 !== 0;
      const el = document.createElement('div');
      if (emoji) { el.className = 'puc-emoji'; el.textContent = BURST_EMOJI[(i % 3) - 1]; }
      else { el.className = 'puc-coin'; const px = 40; el.style.width = el.style.height = px + 'px'; el.style.margin = (-px / 2) + 'px 0 0 ' + (-px / 2) + 'px'; el.style.animationDelay = (Math.random() * -0.35) + 's'; }
      fx.appendChild(el);
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.35;
      const v = 5 + Math.random() * 7;
      coins.push({ el, emoji, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, rot: (Math.random() - 0.5) * 8, r: 0 });
    }
    const t0 = performance.now();
    let last = t0;
    (function frame(now) {
      const t = (now - t0) / 1000;
      const k = Math.min(4, Math.max(0, (now - last) / 16.67)); last = now;
      coins.forEach(c => {
        c.vy += 0.38 * k; c.x += c.vx * k; c.y += c.vy * k; c.r += c.rot * k;
        c.el.style.left = c.x + 'px'; c.el.style.top = c.y + 'px';
        c.el.style.opacity = Math.max(0, 1 - Math.max(0, t - 0.9) / 0.7);
        if (c.emoji) c.el.style.transform = `translate(-50%,-50%) rotate(${c.r}deg)`;
      });
      if (t < 1.6) requestAnimationFrame(frame); else coins.forEach(c => c.el.remove());
    })(t0);
  }

  let current = null;
  // files: the videos just sent (File/Blob). anchor: the "Sending…" bubble in
  // the chat -- the move and coins play right on it (Lee 2026-12-20). Without
  // one (chat not on screen) a panel with the first frame shows mid-screen.
  function show(files, anchor) {
    const vids = Array.from(files || []).filter(Boolean);
    if (!vids.length) return;
    if (current) current();
    const W = window.innerWidth, H = window.innerHeight;
    const vidCount = vids.length;
    const fx = document.createElement('div'); fx.className = 'puc-fx';
    const ar = anchor && anchor.isConnected ? anchor.getBoundingClientRect() : null;
    if (ar && ar.width && ar.bottom > 0 && ar.top < H) {
      const x = Math.min(W - 80, Math.max(80, ar.left + ar.width / 2));
      const y = Math.min(H - 80, Math.max(90, ar.top + Math.min(ar.height, 260) / 2));
      const fig = document.createElement('div'); fig.className = 'puc-fig';
      fig.style.left = x + 'px'; fig.style.top = y + 'px';
      fig.innerHTML = `<img src="${FIG_SRC(nextFigure())}&t=${Date.now()}" alt="">`;
      fx.appendChild(fig);
      const plus = document.createElement('div'); plus.className = 'puc-plus'; plus.textContent = '+' + vidCount;
      plus.style.left = Math.min(W - 30, x + 80) + 'px'; plus.style.top = Math.max(10, y - 90) + 'px';
      fx.appendChild(plus);
      document.body.appendChild(fx);
      coinBurst(fx, x, y, 14);
      const done = () => { clearTimeout(timer); fx.remove(); if (current === done) current = null; };
      const timer = setTimeout(done, 3000);
      current = done;
      return;
    }
    const x = W / 2, y = H * 0.5;
    const card = document.createElement('div'); card.className = 'puc-card';
    card.style.top = (y + 40) + 'px';
    const url = vids[0] instanceof Blob ? URL.createObjectURL(vids[0]) : null;
    card.innerHTML = `<div class="puc-thumb">${url ? `<video src="${url}#t=0.1" muted playsinline preload="auto"></video>` : ''}<div class="puc-spin"></div>${vidCount > 1 ? `<div class="puc-count">${vidCount} videos</div>` : ''}</div>`;
    const v = card.querySelector('video');
    if (v) { v.muted = true; v.addEventListener('loadeddata', () => { try { v.pause(); } catch {} }); v.addEventListener('error', () => v.remove()); }
    fx.appendChild(card);
    // The move pops in above the panel, coins burst from behind it.
    const figY = y - 112;
    const fig = document.createElement('div'); fig.className = 'puc-fig';
    fig.style.left = x + 'px'; fig.style.top = figY + 'px';
    fig.innerHTML = `<img src="${FIG_SRC(nextFigure())}&t=${Date.now()}" alt="">`;
    fx.appendChild(fig);
    const plus = document.createElement('div'); plus.className = 'puc-plus'; plus.textContent = '+' + vidCount;
    plus.style.left = (x + 96) + 'px'; plus.style.top = (figY - 24) + 'px';
    fx.appendChild(plus);
    document.body.appendChild(fx);
    // No sound (Lee 2026-12-20: "turn off casino sound").
    coinBurst(fx, x, figY + 30, 14);
    const done = () => { clearTimeout(timer); fx.remove(); if (url) URL.revokeObjectURL(url); if (current === done) current = null; };
    const timer = setTimeout(done, 3000);
    current = done;
  }

  // Console preview: a gray placeholder panel (no file needed).
  function preview(n = 1, anchor) { show(Array.from({ length: n }, () => ({})), anchor); }

  window.PRAUploadCelebrate = { show, preview };
})();
