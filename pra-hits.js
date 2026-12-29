// pra-hits.js -- the small light-up rewards for every action on the low-ticket
// funnels and the protocol pages (Lee, 2026-12-27). Blue is #009bff.
//   * Scrolling: the edge of the screen pulses, then slowly fades. Fast
//     scrolling keeps it lit.
//   * Blue buttons: faint outer glow; a click pulses once and turns the inside
//     transparent for a moment.
//   * Order, detail, payment, FAQ and info boxes, form fields and accordions:
//     one blue pulse around the box (fields on a white box pulse gold, like its guarantee seal).
//   * Checkout add-ons: the red arrows pulse in place, ticking one gives a red
//     hit, and the box stays lit red while it's ticked.
// Framer's PRAHits component (in the page layouts) and program-view.js load this,
// so one edit here changes the website and the app.
(function () {
  if (window.PRAHits) return;
  const FUNNEL = /^\/(?:(?:gym-master-session|online-foundation|handstand-challenge)(?:-checkout|-welcome|-access|-booking|-fast-track-call)?|online-(?:coaching|training-blocks)(?:-discount)?|online-enrolled|10-move-quiz(?:-\d+)?|homework(?:-\d+)?)\/?$/;
  const APP_PAGE = /\/training-protocol\.html$/;
  const BLUE = 'rgb(0, 155, 255)';
  const html = document.documentElement;

  const CSS = `
  /* Phones hide their address bar while scrolling, so the frame is taller than the screen and the
     bottom edge is its own strip pinned to the real bottom: all four sides light from the first scroll. */
  #pra-edge { position: fixed; top: 0; left: 0; right: 0; height: calc(100vh + 60px); height: calc(100lvh + 60px); z-index: 2147483000; pointer-events: none; opacity: 0; will-change: opacity; box-shadow: inset 0 0 6px 1px rgba(0,155,255,.75), inset 0 0 34px 5px rgba(0,155,255,.5); }
  #pra-edge::after { content: ''; position: fixed; left: 0; right: 0; bottom: 0; height: 0; box-shadow: 0 0 6px 1px rgba(0,155,255,.75), 0 0 34px 5px rgba(0,155,255,.5); }
  @keyframes praBtnHit { 18%, 62% { background-color: transparent; box-shadow: 0 0 0 2px #009bff, 0 0 26px 5px rgba(0,155,255,.85); } }
  @keyframes praInkHit { 18%, 62% { color: #009bff; } }
  @keyframes praRingHit { 22% { box-shadow: 0 0 0 2px rgba(0,155,255,.95), 0 0 24px 4px rgba(0,155,255,.7); } }
  @keyframes praGoldHit { 22% { box-shadow: 0 0 0 2px #f0c430, 0 0 26px 6px rgba(240,196,48,.75); } }
  @keyframes praRedHit { 20% { box-shadow: 0 0 0 3px #ff2a2a, 0 0 36px 8px rgba(255,42,42,.75); } }
  @keyframes praArrowGlow { from { filter: drop-shadow(0 0 2px rgba(255,42,42,.45)); } to { filter: drop-shadow(0 0 5px rgba(255,42,42,1)) drop-shadow(0 0 13px rgba(255,42,42,.85)); } }
  html[data-pra-fx] [data-pra-btn="glow"]:not([aria-expanded="true"]) { box-shadow: 0 0 14px rgba(0,155,255,.45); }
  html[data-pra-fx] [data-pra-hit="btn"] { animation: praBtnHit .85s ease-out; }
  html[data-pra-fx] [data-pra-hit="btn"][data-pra-light], html[data-pra-fx] [data-pra-hit="btn"][data-pra-light] * { animation: praInkHit .85s ease-out; }
  html[data-pra-fx] [data-pra-hit="btn"][data-pra-light] { animation: praBtnHit .85s ease-out, praInkHit .85s ease-out; }
  html[data-pra-fx] [data-pra-hit="ring"] { animation: praRingHit .9s ease-out; }
  html[data-pra-fx] [data-pra-hit="gold"] { animation: praGoldHit .9s ease-out; }
  html[data-pra-fx] [data-pra-hit="red"] { animation: praRedHit .8s ease-out; }
  html[data-pra-fx] [data-pra-on] { box-shadow: 0 0 0 2px rgba(255,42,42,.9), 0 0 26px 4px rgba(255,42,42,.6); }
  html[data-pra-fx] [data-framer-name="Tick row"] [data-framer-name="Arrow"] { transform: none !important; opacity: 1 !important; overflow: visible; animation: praArrowGlow .9s ease-in-out infinite alternate; }
  `;

  const BOXES = ['Order box', 'Your details', 'Your order', 'Payment', 'Included card', 'Bonus card', 'Callout']
    .map(n => `[data-framer-name="${n}"]`).concat('[data-framer-name^="FAQ ·"]', '[data-framer-name^="Value ·"]', '.pv-cta', '.pv-timer').join(',');
  const ADDON = '[data-framer-name^="Add-on:"]';
  const BUTTONS = 'a, button, [role="button"]';

  const appView = () => APP_PAGE.test(location.pathname) && [...document.querySelectorAll('.pv')].find(p => p.offsetParent);
  const active = () => FUNNEL.test(location.pathname) || !!appView();
  // In the app only the protocol itself lights up, not the menus around it.
  const inScope = (el) => !APP_PAGE.test(location.pathname) || !!el.closest('.pv');

  let edge = null;
  function setup() {
    if (!document.getElementById('pra-hits-css')) {
      const st = document.createElement('style'); st.id = 'pra-hits-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    if (!edge || !edge.isConnected) {
      edge = document.createElement('div'); edge.id = 'pra-edge'; edge.setAttribute('aria-hidden', 'true'); document.body.appendChild(edge);
    }
  }

  // ── One pulse ──
  const timers = new WeakMap();
  const ring = (box, field) => { if (box) hit(field || box, field && isLight(box) ? 'gold' : 'ring'); };
  function hit(el, kind) {
    if (!el) return;
    const prev = timers.get(el);
    if (prev && performance.now() - prev.at < 250) return; // a click and its focus are one action
    if (prev) clearTimeout(prev.t);
    el.removeAttribute('data-pra-hit');
    void el.offsetWidth; // restart the animation
    el.setAttribute('data-pra-hit', kind);
    timers.set(el, { at: performance.now(), t: setTimeout(() => el.removeAttribute('data-pra-hit'), 950) });
  }

  // ── Buttons ──
  const isBlue = (el) => getComputedStyle(el).backgroundColor === BLUE;
  function blueOf(btn) { // the blue can sit on the link or on the layer inside it
    if (isBlue(btn)) return btn;
    const k = btn.firstElementChild;
    return k && isBlue(k) && k.offsetHeight > btn.offsetHeight * .7 ? k : null;
  }
  // White card behind the button: white words would vanish while it's transparent.
  const onLight = (el) => isLight(el.parentElement);
  function isLight(el) {
    for (let p = el; p; p = p.parentElement) {
      const m = getComputedStyle(p).backgroundColor.match(/[\d.]+/g);
      if (m && (m.length < 4 || +m[3] > .6)) return (+m[0] + +m[1] + +m[2]) / 3 > 170;
    }
    return false;
  }
  function scan() {
    if (!active()) { html.removeAttribute('data-pra-fx'); return; }
    setup(); html.setAttribute('data-pra-fx', '');
    document.querySelectorAll(BUTTONS).forEach(b => {
      if (b.dataset.praSeen || b.offsetHeight < 26 || !inScope(b)) return;
      const el = blueOf(b);
      if (!el) return;
      b.dataset.praSeen = '1';
      el.setAttribute('data-pra-btn', getComputedStyle(el).boxShadow === 'none' ? 'glow' : 'own');
      if (onLight(el)) el.setAttribute('data-pra-light', '');
    });
    syncAddons(false);
  }
  let queued = 0;
  const queueScan = () => { if (!queued) queued = setTimeout(() => { queued = 0; scan(); }, 250); };

  // ── Checkout add-ons ──
  function syncAddons(withHit) {
    document.querySelectorAll(ADDON).forEach(box => {
      const tick = box.querySelector('input[type="checkbox"]');
      if (!tick) return;
      const was = box.hasAttribute('data-pra-on');
      if (tick.checked === was) return;
      box.toggleAttribute('data-pra-on', tick.checked);
      if (withHit && tick.checked) hit(box, 'red');
    });
  }

  window.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.closest || !active() || !inScope(t)) return;
    const addon = t.closest(ADDON);
    if (addon) {
      hit(addon.querySelector('input[type="checkbox"]'), 'red');
      setTimeout(() => syncAddons(true), 40);
      return;
    }
    if (t.closest('.pv-ftimer')) return;
    const sum = t.closest('summary');
    if (sum) return hit(sum.parentElement, 'ring');
    const btn = t.closest(BUTTONS);
    if (btn) {
      if (btn.disabled) return;
      const blue = btn.querySelector('[data-pra-btn]') || (btn.hasAttribute('data-pra-btn') ? btn : blueOf(btn));
      if (blue) hit(blue, 'btn');
      else if (btn.tagName !== 'A' || btn.offsetHeight > 26) hit(btn, 'ring');
      return;
    }
    ring(t.closest(BOXES));
  }, true);

  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (!t.matches || !t.matches('input:not([type="checkbox"]), textarea, select') || !active() || !inScope(t)) return;
    const box = t.closest(BOXES);
    ring(box || t, t);
    ring(box);
  });
  // Card fields are the payment company's own frames: focus landing in one is the only sign.
  window.addEventListener('blur', () => setTimeout(() => {
    const f = document.activeElement;
    if (!f || f.tagName !== 'IFRAME' || !active()) return;
    hit(f.closest('.cf'), 'ring');
    ring(f.closest(BOXES));
  }, 0));

  // ── Scrolling ──
  const STEP = 140, GAP = 240, FADE = 850; // px per pulse, ms between pulses, ms to fade
  const lastTop = new WeakMap();
  let sum = 0, lastHit = 0, lastMove = 0, want = 0, shown = 0, raf = 0, prevT = 0;
  function frame(now) {
    const dt = Math.min(60, now - prevT); prevT = now;
    if (now - lastMove > 60 || want < 1) want *= Math.exp(-dt / FADE);
    shown += (want - shown) * (1 - Math.exp(-dt / 45));
    if (want < .01 && shown < .01) { want = shown = 0; edge.style.opacity = '0'; raf = 0; return; }
    edge.style.opacity = shown.toFixed(3);
    raf = requestAnimationFrame(frame);
  }
  document.addEventListener('scroll', (e) => {
    const el = e.target === document ? document.scrollingElement : e.target;
    if (!el || (el !== document.scrollingElement && el.clientHeight < innerHeight * .6)) return;
    const now = performance.now(), top = el.scrollTop, before = lastTop.get(el);
    lastTop.set(el, top);
    if (before === undefined && top === 0) return;
    const d = Math.abs(top - (before || 0));
    if (!d || !html.hasAttribute('data-pra-fx') || !edge) return;
    const gone = now - lastMove; lastMove = now;
    if (gone > 350) sum = STEP; // a fresh scroll pulses right away
    sum += d;
    if (d / Math.max(8, Math.min(gone, 100)) > 2.2) want = 1; // fast: stays lit
    if (sum >= STEP && now - lastHit > GAP) { sum = 0; lastHit = now; want = 1; }
    if (!raf && want) { prevT = now; raf = requestAnimationFrame(frame); }
  }, { capture: true, passive: true });

  window.PRAHits = { hit, scan };
  const start = () => { scan(); new MutationObserver(queueScan).observe(document.body, { childList: true, subtree: true }); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
