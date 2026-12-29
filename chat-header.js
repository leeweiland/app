// chat-header.js — persistent quick-nav bar shared across every chat-app
// page (Chat, Body Scan, Powerbatics Videos, Strength Ninjas map, Personality
// Quiz, Admin, Profile). Injected at the very top of .pra-root (or <body> as
// a fallback for pages like personality-quiz/* that don't use the pra-root
// wrapper), outside chat.html's collapsible sidebar, so it never disappears
// — including on mobile when a conversation thread is open and the sidebar
// itself gets hidden.


// Dark dropdown menus everywhere (pra-select.js): every <select> opens the
// app's own menu instead of the browser's gray list.
(() => {
  if (window.PRAMenu || document.querySelector('script[src*="pra-select.js"]')) return;
  const s = document.createElement('script');
  s.src = '/chat-app/pra-select.js';
  (document.head || document.documentElement).appendChild(s);
})();

// ── Quiz / homework links open IN the app (Lee, 2026-12-21) ──────────────
// A saved protocol page (10 move quizzes, week-1 homework...) linked from a
// chat bubble, link card, protocol text or button opens as a protocol on the
// Protocol page (training-protocol.html?page=<slug>), not the phone's browser.
// Covers the website pages /10-move-quiz, /10-move-quiz-2, /homework,
// /homework-2, /homework-3 (Lee, 2026-12-29) and the removed /online-enrolled?s=<slug>, plus
// the old go.pacificrimathletics.com and CRM /p/<slug> links.
window.PRASavedPageSlug = function (href) {
  let u; try { u = new URL(String(href || '').replace(/&amp;/g, '&'), location.href); } catch { return null; }
  const host = u.hostname.toLowerCase(), path = u.pathname.toLowerCase().replace(/\/+$/, '');
  const SHORT = { '/quiz': '10-move-quiz', '/quiz2': '10-move-quiz-2', '/homework': 'week-1-homework', '/homework2': 'week-1-homework-level-2', '/homework3': 'week-1-homework-level-3' };
  if (/^go\.pacificrimathletics\.com$/.test(host) && SHORT[path]) return SHORT[path];
  const p = /^\/p\/([a-z0-9-]{1,80})$/.exec(path);
  if (p && (/(^|\.)pacificrimathletics\.com$/.test(host) || /^crm-app-production[\w-]*\.up\.railway\.app$/.test(host))) return p[1];
  const PAGES = { '/10-move-quiz': '10-move-quiz', '/10-move-quiz-2': '10-move-quiz-2', '/homework': 'week-1-homework', '/homework-2': 'week-1-homework-level-2', '/homework-3': 'week-1-homework-level-3' };
  if (/^(www\.)?pacificrimathletics\.com$/.test(host) && PAGES[path]) return PAGES[path];
  if (/^(www\.)?pacificrimathletics\.com$/.test(host) && path === '/online-enrolled') {
    const s = String(u.searchParams.get('s') || '').toLowerCase();
    if (/^[a-z0-9-]{1,80}$/.test(s)) return s;
  }
  return null;
};
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const a = e.target && e.target.closest && e.target.closest('a[href]');
  if (!a || a.closest('[contenteditable="true"]')) return;
  const slug = window.PRASavedPageSlug(a.getAttribute('href'));
  if (!slug) return;
  e.preventDefault();
  e.stopPropagation();
  location.href = '/chat-app/training-protocol.html?page=' + encodeURIComponent(slug);
}, true);

// ── Our website links stay IN the app (Lee, 2026-12-27) ──────────────────
// A low-ticket access link (.../handstand-challenge-access etc.), or an old
// link to that protocol inside the app, opens the person's own access page from
// the website, shown inside the app by access.html so nobody leaves (Lee,
// 2026-12-27). Any other page of our website, tapped in the phone app, opens as a sheet inside the app (Done
// returns here) instead of the phone's browser. App-store links still go to
// the store. On a computer other pages open in a new tab as before.
(() => {
  const parse = (href) => { try { return new URL(String(href || '').replace(/&amp;/g, '&'), location.href); } catch { return null; } };
  // What access.html opens: ?page= an access page (with its private code when
  // the link has one), ?program= an old in-app link to a program.
  const accessAsk = (u) => {
    const m = /^(?:www\.)?pacificrimathletics\.com$/i.test(u.hostname) && /^\/((?:handstand-challenge|online-foundation|gym-master-session)-access)\/?$/i.exec(u.pathname);
    if (m) { const lt = /^[a-f0-9]{32}$/.exec(u.searchParams.get('lt') || u.searchParams.get('t') || ''); return 'page=' + m[1].toLowerCase() + (lt ? '&lt=' + lt[0] : ''); }
    if (u.origin === location.origin && u.pathname === '/chat-app/training-protocol.html' && u.searchParams.get('view') === 'program' && u.searchParams.get('program')) return 'program=' + encodeURIComponent(u.searchParams.get('program'));
    return null;
  };
  const isOurs = (u) => /^https?:$/.test(u.protocol) && u.origin !== location.origin
    && (/(^|\.)pacificrimathletics\.com$/i.test(u.hostname) || /^crm-app-production[\w-]*\.up\.railway\.app$/i.test(u.hostname))
    && !/^\/(android|ios|iphone|apple)\/?$/i.test(u.pathname);
  const sheet = () => window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.Browser;
  // Same page the link would have opened, inside the app when it can.
  const openPage = (href) => {
    const B = sheet();
    if (B) B.open({ url: href, presentationStyle: 'popover', toolbarColor: '#000000' }).catch(() => window.open(href, '_blank'));
    else window.open(href, '_blank', 'noopener');
  };
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a || a.closest('[contenteditable="true"], .composer-link-preview, #bulkLinkPreview')) return;
    const u = parse(a.getAttribute('href'));
    if (!u) return;
    const ask = accessAsk(u);
    if (!ask && (!isOurs(u) || !sheet())) return;
    e.preventDefault();
    e.stopPropagation();
    if (!ask) { openPage(u.href); return; }
    location.href = '/chat-app/access.html?' + ask + u.hash;
  }, true);
})();

// ── Back button (Android hardware/gesture back) ──────────────────────────
// The native app's back button walks the WebView's history and exits the app
// when there's none -- so popups/threads that only toggled a class never gave
// it anything to go back to. Opening one now pushes a history entry, and back
// closes it instead of leaving the app.
//   PRABack.push(key, closeFn) -- an overlay opened
//   PRABack.closed(key)        -- that overlay was closed by the UI itself
// ── Links in text (chat bubbles, protocol/program text) ──────────────────
// PRALinkify(escapedHtml, { appTitle }) turns every web address in ALREADY
// ESCAPED text into a link: any capitalization of http(s)://, "www.",
// bare domains like x.com or pacificrimathletics.com/chat, and emails.
// Bare domains need a real ending (.com, .net, .io...) so "e.g." or
// "video.mp4" stay plain text. Trailing punctuation stays outside the link.
window.PRALinkify = (function () {
  const TLDS = 'com|net|org|io|co|app|me|us|ca|uk|de|fr|es|it|nl|au|nz|info|biz|tv|ly|gg|ai|dev|xyz|edu|gov|mx|br|jp|ch|se|no|dk|fi|ie|be|at|pl|pt|in|link|site|online|store|shop|blog|page|live|fit|fitness|health|club|world|life|today|news|media|studio|video|social|community|academy|coach|training|email|tech|cloud|so|to|is|ws|am|fm|tt|yt|ig';
  // email | any-case http(s):// | www. | bare domain with a real ending
  const RE = new RegExp(String.raw`(^|[\s(>;\[])([a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}|https?:\/\/[^\s<]+|www\.[^\s<]+|(?:[a-z0-9-]+\.)+(?:${TLDS})(?::\d+)?(?:\/[^\s<]*)?(?=$|[\s<).,!?;:'"&\]]))`, 'gi');
  // [Label](https://...) in protocol text = a named link ("Apple | Android").
  const MD = /\[([^\]\n]{1,60})\]\((https?:\/\/[^\s)<]+)\)/g;
  return function (escaped, opts) {
    const named = [];
    const src = String(escaped || '').replace(MD, (m, label, u) => { named.push(`<a href="${u}" target="_blank" rel="noopener noreferrer" class="bubble-link">${label}</a>`); return `\u0000${named.length - 1}\u0000`; });
    return src.replace(RE, (all, pre, url) => {
      let clean = url, trailing = '';
      // A closing &quot; or punctuation belongs to the sentence, not the link.
      const tm = clean.match(/((?:&quot;|&#39;|[).,!?;:\]])+)$/);
      if (tm) { trailing = tm[1]; clean = clean.slice(0, -trailing.length); }
      if (!clean) return all;
      const isEmail = /^[^/]+@[^/]+\.[a-z]{2,}$/i.test(clean) && !/^https?:/i.test(clean);
      const href = isEmail ? 'mailto:' + clean : (/^https?:\/\//i.test(clean) ? clean.replace(/^https?/i, m => m.toLowerCase()) : 'https://' + clean);
      const title = !isEmail && opts && opts.appTitle ? opts.appTitle(href) : null;
      if (title) return `${pre}<a href="${href}" class="bubble-link">${title}</a>${trailing}`;
      return `${pre}<a href="${href}" target="_blank" rel="noopener noreferrer" class="bubble-link">${clean}</a>${trailing}`;
    // A marker this call didn't make (chat.html's own named links) is left for
    // its caller to restore -- swapping it here printed "undefined".
    }).replace(/\u0000(\d+)\u0000/g, (m, i) => named[+i] ?? m);
  };
})();

// ── Sideways tab rows ─────────────────────────────────────────────────────
// PRAHScroll(rowOrSelector, activeSelector) -- a row of tabs/buttons that
// scrolls sideways (Lee, 2026-11-24): no scrollbar, the selected one kept in
// the middle (or the row's own middle if nothing is selected), and each end
// fades out only when there's more past that edge. Mouse: drag or wheel.
// Re-centers when the selection changes or the row is re-rendered, unless
// the person scrolled it by hand since.
window.PRAHScroll = (function () {
  const css = `.pra-hscroll { scrollbar-width: none !important; --fade-l: 0px; --fade-r: 0px;
      -webkit-mask-image: linear-gradient(to right, transparent 0, #000 var(--fade-l), #000 calc(100% - var(--fade-r)), transparent 100%);
      mask-image: linear-gradient(to right, transparent 0, #000 var(--fade-l), #000 calc(100% - var(--fade-r)), transparent 100%); }
    .pra-hscroll::-webkit-scrollbar { display: none !important; }`;
  let styled = false;
  function setup(el, activeSel) {
    if (!el || el.dataset.praHscroll) return;
    el.dataset.praHscroll = '1';
    if (!styled) { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); styled = true; }
    el.classList.add('pra-hscroll');
    const FADE = 36;
    const pick = () => (activeSel ? el.querySelector(activeSel) : null);
    const fades = () => {
      const max = el.scrollWidth - el.clientWidth;
      el.style.setProperty('--fade-l', (max > 1 && el.scrollLeft > 1 ? FADE : 0) + 'px');
      el.style.setProperty('--fade-r', (max > 1 && el.scrollLeft < max - 1 ? FADE : 0) + 'px');
    };
    let userMoved = false, last = null;
    el.praHScrollMoved = () => { userMoved = true; }; // own scroll buttons (chat panel chevrons)
    const center = (force) => {
      if (el.scrollWidth <= el.clientWidth + 1) { fades(); return; }
      const t = pick();
      if (!force && userMoved && t === last) { fades(); return; }
      last = t;
      if (t) { const e = el.getBoundingClientRect(), r = t.getBoundingClientRect(); el.scrollLeft += (r.left - e.left) - (e.width - r.width) / 2; }
      else el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
      userMoved = false;
      fades();
    };
    el.addEventListener('scroll', fades, { passive: true });
    // Mouse drag + wheel (touch already swipes). A drag never clicks.
    let down = false, moved = false, sx = 0, sl = 0;
    el.addEventListener('pointerdown', e => { userMoved = true; if (e.pointerType !== 'mouse' || el.scrollWidth <= el.clientWidth) return; down = true; moved = false; sx = e.clientX; sl = el.scrollLeft; });
    el.addEventListener('pointermove', e => { if (!down) return; const dx = e.clientX - sx; if (!moved && Math.abs(dx) > 5) moved = true; if (moved) el.scrollLeft = sl - dx; });
    const end = () => { down = false; };
    el.addEventListener('pointerup', end); el.addEventListener('pointerleave', end);
    el.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
    el.addEventListener('wheel', e => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault(); userMoved = true; el.scrollLeft += e.deltaY;
    }, { passive: false });
    el.addEventListener('touchstart', () => { userMoved = true; }, { passive: true });
    new MutationObserver((muts) => {
      if (!muts.some(m => m.target !== el || m.type === 'childList')) return;
      requestAnimationFrame(() => center(pick() !== last));
    }).observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });
    if (window.ResizeObserver) new ResizeObserver(() => center(false)).observe(el);
    window.addEventListener('resize', () => center(false));
    requestAnimationFrame(() => center(true));
  }
  const api = function (row, activeSel) {
    const go = () => setup(typeof row === 'string' ? document.querySelector(row) : row, activeSel);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  };
  // The app's own tab rows (pages without them just skip): Body Mastery's
  // hub tabs and the Admin Panel's section tabs.
  api('#hubTabsBar', '.hub-tab.active');
  api('.admin-tab-bar-inner', '.admin-tab.active');
  return api;
})();

window.PRABack = (function () {
  const stack = [];
  let skip = 0;
  window.addEventListener('popstate', () => {
    if (skip > 0) { skip--; return; }
    const top = stack.pop();
    if (top) top.close();
  });
  return {
    push(key, close) {
      if (stack.length && stack[stack.length - 1].key === key) return;
      stack.push({ key, close });
      history.pushState({ praOverlay: key }, '');
    },
    closed(key) {
      const i = stack.length - 1;
      if (i < 0 || stack[i].key !== key) return;
      stack.pop();
      skip++;
      history.back();
    },
  };
})();

(function () {
  // A tab/app instance left open across a deploy otherwise keeps running
  // whatever JS it loaded with -- possibly days old -- no matter how many
  // fixes ship, since Cache-Control:no-store only ever affects the NEXT
  // navigation, not a page that's already open. This header is loaded on
  // every page in the app, so putting the watcher here once covers all of
  // them: polling the server's boot id (changes every process start, i.e.
  // every deploy) and reloading on a mismatch means any page self-heals
  // within about a minute of a new deploy, instead of silently running
  // stale code (a stuck permission bug, a fixed data bug, etc.) until
  // someone thinks to force-quit/refresh it.
  let pageBootId = null;
  // feed.js (the Videos feed), loaded on first use: the Videos button, or
  // the app-open check for students.
  let feedPromise = null;
  function loadFeed() {
    if (window.PRAFeed) return Promise.resolve();
    if (!feedPromise) feedPromise = new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = '/chat-app/feed.js?v=13';
      sc.onload = () => resolve();
      sc.onerror = () => { feedPromise = null; reject(new Error('feed.js failed to load')); };
      document.body.appendChild(sc);
    });
    return feedPromise;
  }
  window.PRALoadFeed = loadFeed;
  // A tapped notification, or a link straight to a chat, goes right there:
  // no feed (and no feed cover) for this app open. The notification tap is
  // caught here first, on every page, before anything else is drawn; the
  // pages' own handlers get it as a 'pra-push-tap' event.
  const feedBypass = () => {
    window.PRA_FEED_BYPASS = true;
    try { sessionStorage.setItem('praFeed.open', '1'); } catch {}
    if (window.PRAFeedCoverDone) window.PRAFeedCoverDone();
    if (window.PRAFeed && window.PRAFeed.isOpen()) window.PRAFeed.close();
  };
  // The feed is only for a plain app open: the app's home ("/", which serves
  // chat.html, or a trainee's protocol the server sent them to with launch=1).
  // Any other link -- an email, a text, a /go/ link, the quiz -- goes straight
  // to that page (Lee, 2026-12-17).
  const plainOpen = (location.pathname === '/' && !location.search) || /[?&]launch=1(&|$)/.test(location.search);
  if (!plainOpen || /[?&](convo|dm|answerCall)=/.test(location.search)) feedBypass();
  try {
    const PN = window.Capacitor?.Plugins?.PushNotifications;
    if (PN) PN.addListener('pushNotificationActionPerformed', (action) => {
      feedBypass();
      window.PRA_PUSH_TAP = action;
      window.dispatchEvent(new CustomEvent('pra-push-tap', { detail: action }));
    });
  } catch {}
  // App open with the feed coming: black cover straight away so the chat
  // doesn't flash first. feed.js takes it down (opened, or decided not to).
  try {
    if (!sessionStorage.getItem('praFeed.open') && localStorage.getItem('pra-feed-on') !== '0' && localStorage.getItem('pra-feed-auto') === '1') {
      const cv = document.createElement('div');
      cv.id = 'pra-feed-cover';
      cv.style.cssText = 'position:fixed;inset:0;z-index:99001;background:#000';
      (document.body || document.documentElement).appendChild(cv);
      const t = setTimeout(() => cv.remove(), 8000);
      window.PRAFeedCoverDone = () => { clearTimeout(t); cv.remove(); };
      // Start loading the feed (and YouTube's player) now, not after the
      // sign-in check: the first video is what everyone waits on.
      loadFeed().catch(() => {});
    }
  } catch {}
  const feedIsOn = () => { try { return localStorage.getItem('pra-feed-on') !== '0'; } catch { return true; } };

  async function watchForNewDeploy() {
    try {
      const r = await fetch('/api/app-boot-id', { cache: 'no-store' });
      const { bootId } = await r.json();
      if (pageBootId === null) { pageBootId = bootId; return; }
      // Never mid-call or mid-recording: a deploy reloaded Alfred's and his
      // student's apps twice in one call (11/17). The page reloads on the
      // first check after the call / recording is over.
      if (bootId !== pageBootId) { newDeployWaiting = true; reloadIfQuiet(); }
    } catch {}
  }
  // A new deploy no longer reloads a page someone is looking at: Douglas
  // (12/08) had his Training list jump to the top every few minutes while
  // deploys went out. It waits until the app goes to the background, or 10
  // quiet minutes with nothing playing, and the page comes back to the same
  // scroll spot (pages opt in with window.PRA_KEEP_SCROLL = '<selector>').
  let newDeployWaiting = false, lastInput = Date.now();
  ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(ev => addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true }));
  const SCROLL_KEY = 'pra-keep-scroll';
  function scrollers() {
    const sel = window.PRA_KEEP_SCROLL;
    return sel ? [...document.querySelectorAll(sel)] : [];
  }
  function reloadNow() {
    try {
      if (window.PRA_KEEP_SCROLL) sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ path: location.pathname + location.search, win: scrollY, els: scrollers().map(el => el.scrollTop) }));
    } catch {}
    location.reload();
  }
  function reloadIfQuiet() {
    if (!newDeployWaiting) return;
    let busy = false;
    try { busy = typeof window.praReloadBlocked === 'function' && window.praReloadBlocked(); } catch {}
    if (busy) return;
    if (document.hidden) return reloadNow();
    const playing = [...document.querySelectorAll('video, audio')].some(m => !m.paused && !m.muted);
    if (!playing && Date.now() - lastInput > 10 * 60 * 1000) reloadNow();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) reloadIfQuiet(); });
  // After such a reload: put the scroll back once the content is tall enough
  // (it loads in pieces); stop the moment the person scrolls or taps.
  try {
    const saved = JSON.parse(sessionStorage.getItem(SCROLL_KEY) || 'null');
    sessionStorage.removeItem(SCROLL_KEY);
    if (saved && saved.path === location.pathname + location.search) {
      let stop = false;
      const halt = () => { stop = true; };
      ['pointerdown', 'wheel', 'touchstart', 'keydown'].forEach(ev => addEventListener(ev, halt, { capture: true, once: true, passive: true }));
      const t0 = Date.now();
      const tick = () => {
        if (stop) return;
        let done = true;
        if (saved.win) { scrollTo(0, saved.win); if (Math.abs(scrollY - saved.win) > 2) done = false; }
        scrollers().forEach((el, i) => { const y = (saved.els || [])[i]; if (!y) return; el.scrollTop = y; if (Math.abs(el.scrollTop - y) > 2) done = false; });
        if (Date.now() - t0 < 8000 && (!done || Date.now() - t0 < 1500)) setTimeout(tick, 150);
      };
      addEventListener('DOMContentLoaded', () => setTimeout(tick, 0));
      if (document.readyState !== 'loading') setTimeout(tick, 0);
    }
  } catch {}
  watchForNewDeploy();
  setInterval(watchForNewDeploy, 30000);

  // Mobile's on-screen keyboard has no reliable "Done" affordance of its
  // own for a plain single-line field -- without something actually
  // blurring it, hitting Enter/Go after typing a weight, a level number,
  // a search term, a step count, etc. just leaves the keyboard stuck open
  // covering half the screen (reported on Body Scan's profile fields,
  // confirmed missing the same way on several other pages' plain inputs
  // too). This is loaded on every page, so fixing it once here covers all
  // of them instead of hand-wiring each field. Scoped to real single-line
  // inputs only -- a <textarea> commonly wants Enter to do something else
  // on purpose (the chat composer sends on it, the video-reply note box
  // adds a timestamp, a mention dropdown accepts a highlighted suggestion
  // instead), so those are deliberately left alone. Harmless to double up
  // with a page's own existing `if (e.key==='Enter') el.blur()` handler on
  // a specific field (several pages already have one) -- blurring an
  // already-blurred element is a no-op.
  const BLUR_ON_ENTER_TYPES = new Set(["text", "number", "email", "tel", "search", "password", "url", "date"]);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || !BLUR_ON_ENTER_TYPES.has(el.type)) return;
    el.blur();
  });

  function injectStyles() {
    if (document.getElementById('chat-header-style')) return;
    const s = document.createElement('style');
    s.id = 'chat-header-style';
    s.textContent = `
      #chat-app-header {
        position: fixed;
        top: 0; left: 0; right: 0;
        z-index: 500;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        /* The phone's own bars: status bar on top, and a phone held sideways
           puts its camera notch / Android buttons on the left or right. The
           Android app reports them as --safe-area-inset-* (Capacitor), iOS
           as env(). Without them a sideways phone drew the clock over the
           logo and the nav buttons over Profile. */
        padding: calc(10px + var(--safe-area-inset-top, env(safe-area-inset-top, 0px)))
                 calc(16px + var(--safe-area-inset-right, env(safe-area-inset-right, 0px)))
                 10px
                 calc(16px + var(--safe-area-inset-left, env(safe-area-inset-left, 0px)));
        background: rgba(16,16,20,0.7);
        backdrop-filter: blur(6px);
        border-bottom: 1px solid #26262e;
      }
      #chat-app-header .cah-label { display: block; }
      #chat-app-header .cah-logo { width: 128px; height: auto; display: block; }
      #chat-app-header .cah-logo-fallback {
        font-family: var(--font-primary, sans-serif); font-weight: 700;
        font-size: 1.1rem; letter-spacing: .08em; color: #fff;
      }
      #chat-app-header .cah-icons { display: flex; gap: 8px; }
      #chat-app-header .cah-fade, #chat-app-header .cah-chev { display: none; }
      /* Logo + full icon row no longer fit side by side on a phone-width
         screen — stacking the logo on its own centered row above a
         centered, wrapping icon row keeps every icon reachable instead of
         letting the row overflow and clip icons off the right edge. */
      @container pra-app (max-width: 640px) {
        #chat-app-header {
          flex-direction: column;
          gap: 8px;
          padding: 10px 12px;
          /* Only phones have a front-camera housing to clear (reported on
             both iOS and Android) — desktop/tablet widths never hit this
             query, so they stay at the normal 10px padding above. 48px is
             a reasonable floor for phones with a small/no cutout;
             env(safe-area-inset-top) takes over and pushes it further on
             phones with a bigger notch/punch-hole/Dynamic Island than
             that guess accounts for. */
          padding-top: max(48px, var(--safe-area-inset-top, env(safe-area-inset-top, 0px)));
        }
        #chat-app-header .cah-label { align-self: center; }
        #chat-app-header .cah-logo { width: 100px; }
        #chat-app-header .cah-logo-fallback { font-size: .85rem; }
        #chat-app-header .cah-icons { justify-content: center; flex-wrap: wrap; }
      }
      #chat-app-header .cah-icon {
        width: 36px; height: 36px; border-radius: 8px;
        /* Button outlines a touch brighter than the bar's own lines (#26262e). */
        border: 1px solid #383842;
        background: transparent;
        display: flex; align-items: center; justify-content: center;
        text-decoration: none; transition: border-color .15s, background .15s;
      }
      #chat-app-header .cah-icon:hover, #chat-app-header .cah-icon.active {
        border-color: #009bff; background: rgba(0,155,255,0.1);
      }
      /* Word buttons (no icons since 2026-11-24). */
      #chat-app-header .cah-icon {
        /* 15% smaller than the old 36px / .82rem (2026-11-25) for more room. */
        width: auto; height: 31px; padding: 0 10px;
        font-family: var(--font-primary, inherit); font-weight: 500; font-size: .70rem;
        color: #cfd6dc; white-space: nowrap;
      }
      #chat-app-header .cah-icon:hover, #chat-app-header .cah-icon.active { color: #fff; }
      /* Bottom words: same outlined boxes as the top row, a bit bigger. */
      #chat-app-bottom-bar .cah-bottom-item.cah-bottom-text {
        width: auto; height: 31px; padding: 0 12px; border-color: #383842;
        font-family: var(--font-primary, inherit); font-weight: 500; font-size: .73rem;
        color: #cfd6dc; white-space: nowrap;
      }
      #chat-app-bottom-bar div.cah-bottom-group { gap: 8px; }
      #chat-app-bottom-bar .cah-bottom-text:hover, #chat-app-bottom-bar .cah-bottom-text.active { color: #fff; }
      /* Phone width: six words must fit one row in ~390px. Selectors are
         doubled up to outrank the bar/group rules further down. */
      @container pra-app (max-width: 640px) {
        /* Phones: both rows fill the width and the words scale with it (cqi =
           1% of the app's width), so a small phone shrinks the text instead
           of cutting words off; a very narrow screen wraps as a last resort. */
        #chat-app-header .cah-icons-wrap { position: relative; width: 100%; min-width: 0; }
        #chat-app-header .cah-icons { width: 100%; gap: 1.6cqi; flex-wrap: nowrap; justify-content: flex-start; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain; }
        #chat-app-header .cah-icons::-webkit-scrollbar { display: none; }
        /* Words shrink to fit one row (no sliding, Lee 2026-11-28); fitNavWords()
           shrinks the font further if a word still doesn't fit. The slide
           fades/chevrons only appear if a row ever overflows anyway. */
        /* Lee 2026-12-15: words as big as the boxes allow ("right now they're
           tiny"). CSS starts big; fitNavWords() shrinks the row until every
           word fits its box with a little room each side. */
        #chat-app-header .cah-icon {
          flex: 1 1 auto; min-width: 0; padding: 0 4px; height: 34px;
          font-size: clamp(10px, 4.6cqi, 18px);
        }
        #chat-app-header.cah-admin .cah-icon { font-size: clamp(10px, 4.6cqi, 18px); }
        #chat-app-header .cah-fade { display: block; position: absolute; top: 0; bottom: 0; width: 34px; pointer-events: none; opacity: 0; transition: opacity .2s; z-index: 1; }
        #chat-app-header .cah-fade-l { left: 0; background: linear-gradient(90deg, #101014 30%, rgba(16,16,20,0)); }
        #chat-app-header .cah-fade-r { right: 0; background: linear-gradient(270deg, #101014 30%, rgba(16,16,20,0)); }
        #chat-app-header .cah-chev { position: absolute; top: 50%; transform: translateY(-50%); z-index: 2; width: 22px; height: 22px; border-radius: 50%; border: 1px solid #383842; background: #16161c; color: #cfd6dc; font-size: 15px; line-height: 1; padding: 0 0 2px; display: none; align-items: center; justify-content: center; cursor: pointer; }
        #chat-app-header .cah-chev-l { left: 0; }
        #chat-app-header .cah-chev-r { right: 0; }
        #chat-app-header .can-l .cah-fade-l, #chat-app-header .can-r .cah-fade-r { opacity: 1; }
        #chat-app-header .can-l .cah-chev-l, #chat-app-header .can-r .cah-chev-r { display: flex; }
        /* The Android app draws behind the phone's own nav bar and reports its
           height as --safe-area-inset-bottom (Capacitor), not env() -- without
           it the bottom of this bar hid under the nav bar and the words looked
           low. Equal room above and below the words, plus that inset. */
        div#chat-app-bottom-bar {
          padding: 5px 6px;
          padding-bottom: calc(5px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)));
        }
        #chat-app-bottom-bar div.cah-bottom-group {
          width: 100%; gap: clamp(3px, 1cqi, 6px); justify-content: center; flex-wrap: wrap;
        }
        #chat-app-bottom-bar .cah-bottom-item.cah-bottom-text {
          flex: 1 1 auto; min-width: 0; height: 34px; padding: 0 clamp(4px, 1.6cqi, 8px); border-color: #383842;
          font-size: clamp(10px, 4.8cqi, 19px);
        }
        #chat-app-bottom-bar div.cah-bottom-group { flex-wrap: nowrap; }
      }
      /* Computers (Lee, 2026-12-27: they looked phone-sized): bigger logo and
         buttons that keep growing with the window. Only the full-width bars;
         the chat page's sidebar copy (chat.html .chat-side-chrome) keeps its own. */
      @container pra-app (min-width: 1100px) {
        :is(.pra-root, body) > #chat-app-header { --cah-fs: clamp(15px, .8cqi, 22px); }
        :is(.pra-root, body) > #chat-app-bottom-bar { --cah-fs: clamp(15px, .8cqi, 22px); }
        :is(.pra-root, body) > #chat-app-header .cah-logo { width: clamp(170px, 9cqi, 250px); }
        :is(.pra-root, body) > #chat-app-header .cah-icons, :is(.pra-root, body) > #chat-app-bottom-bar div.cah-bottom-group { gap: clamp(8px, .6cqi, 14px); }
        :is(.pra-root, body) > #chat-app-header .cah-icon, :is(.pra-root, body) > #chat-app-bottom-bar .cah-bottom-item.cah-bottom-text {
          height: 2.7em; padding: 0 1em; font-size: var(--cah-fs);
        }
        :is(.pra-root, body) > #chat-app-header .ptu-launch.in-bar { transform: translate(-50%, -50%); }
        :is(.pra-root, body) > #chat-app-header .ptu-launch { height: 2.6em; padding: 0 1.1em; border-radius: 1.3em; font-size: var(--cah-fs); }
        :is(.pra-root, body) > #chat-app-header .ptu-launch .ptu-coin { width: 1.15em; height: 1.15em; }
      }
      #chat-app-header .cah-icon svg {
        width: 19px; height: 19px; overflow: visible;
        filter: drop-shadow(0 0 3px rgba(255,255,255,.7));
        transition: filter .15s;
      }
      #chat-app-header .cah-icon:hover svg, #chat-app-header .cah-icon.active svg {
        filter: drop-shadow(0 0 5px rgba(0,155,255,.9)) drop-shadow(0 0 3px rgba(255,255,255,.9));
      }
      #chat-app-bottom-bar {
        position: fixed;
        bottom: var(--keyboard-inset, 0px); left: 0; right: 0;
        z-index: 500;
        display: flex;
        align-items: center;
        /* Words centered on the row at every size (was hugging the left on
           sideways phones / tablets / computers). */
        justify-content: center;
        gap: 10px;
        padding: 10px calc(16px + var(--safe-area-inset-right, env(safe-area-inset-right, 0px)))
                 calc(10px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))
                 calc(16px + var(--safe-area-inset-left, env(safe-area-inset-left, 0px)));
        background: rgba(16,16,20,0.7);
        backdrop-filter: blur(6px);
        border-top: 1px solid #26262e;
      }
      #chat-app-bottom-bar .cah-bottom-group {
        display: flex; align-items: center; gap: 10px;
      }
      /* Same breakpoint the top bar centers under its logo at — the bottom
         bar switches from spread-to-the-edges to one centered cluster so
         both bars read as a matching pair on a phone-width screen. */
      @container pra-app (max-width: 640px) {
        #chat-app-bottom-bar { justify-content: center; flex-wrap: wrap; }
      }
      #chat-app-bottom-bar .cah-bottom-item {
        display: flex; align-items: center; justify-content: center;
        width: 36px; height: 36px;
        text-decoration: none; border-radius: 8px;
        border: 1px solid transparent; transition: border-color .15s, background .15s;
      }
      #chat-app-bottom-bar .cah-bottom-item:hover, #chat-app-bottom-bar .cah-bottom-item.active {
        border-color: #009bff; background: rgba(0,155,255,0.1);
      }
      #chat-app-bottom-bar .cah-bottom-item svg {
        width: 19px; height: 19px; overflow: visible;
        filter: drop-shadow(0 0 3px rgba(255,255,255,.7));
        transition: filter .15s;
      }
      #chat-app-bottom-bar .cah-bottom-item:hover svg, #chat-app-bottom-bar .cah-bottom-item.active svg {
        filter: drop-shadow(0 0 5px rgba(0,155,255,.9)) drop-shadow(0 0 3px rgba(255,255,255,.9));
      }
      /* Two-letter text icons (OK / GK kickoff links) -- same box and same
         white glow as the SVG icons beside them, just letters instead. */
      #chat-app-bottom-bar .cah-bottom-glyph {
        font-family: var(--font-primary, inherit); font-weight: 800; font-size: .72rem;
        letter-spacing: .03em; color: #fff;
        text-shadow: 0 0 3px rgba(255,255,255,.7);
        transition: border-color .15s, background .15s, text-shadow .15s;
      }
      #chat-app-bottom-bar .cah-bottom-glyph:hover {
        text-shadow: 0 0 5px rgba(0,155,255,.9), 0 0 3px rgba(255,255,255,.9);
      }
      #chat-app-bottom-bar .cah-bottom-label {
        width: auto; padding: 0 16px;
        background: #009bff; border-color: #009bff;
        font-family: var(--font-primary, inherit); font-weight: 700; font-size: .78rem;
        letter-spacing: .02em; color: #fff; white-space: nowrap;
      }
      #chat-app-bottom-bar .cah-bottom-label:hover {
        background: #0086e0; border-color: #0086e0; box-shadow: 0 0 14px rgba(0,155,255,.6);
      }

      /* Admin-only device-preview strip: pins .pra-root (which already
         contains this bar's own top/bottom bars — they're inserted as its
         children) to a fixed device size/orientation for testing, the same
         way browser devtools' device toolbar would, without needing a real
         phone or tablet on hand. The lightbox stays exempt (it lives
         outside .pra-root) since a fullscreen viewer should always reflect
         the real window, not the simulated frame. */
      #pra-device-strip {
        position: fixed; top: 0; left: 0; right: 0; z-index: 900;
        display: flex; align-items: center; gap: 6px;
        padding: 6px 10px;
        background: #0a0a12; border-bottom: 1px solid #26262e;
        font-family: var(--font-primary, sans-serif); font-size: 11px;
      }
      #pra-device-strip .pds-label { color: #666; margin-right: 4px; letter-spacing: .04em; }
      #pra-device-strip button {
        border: 1px solid #26262e; background: transparent; color: #999;
        border-radius: 6px; padding: 4px 9px; cursor: pointer; font-size: 11px;
        transition: border-color .15s, color .15s, background .15s;
      }
      #pra-device-strip button:hover { color: #fff; border-color: #444; }
      #pra-device-strip button.active { color: #fff; border-color: #009bff; background: rgba(0,155,255,0.12); }

      /* The simulated device frame (1024px tall for tablet) is routinely
         taller than the real browser window it's being previewed in —
         fitDeviceFrame() (below) caps the frame's own width/height to
         whatever room is actually available, like real devtools' device
         toolbar does.
         Getting the frame to fit is only half of it, though: whatever
         content overflows that capped height still needs somewhere to go.
         It used to go through .pra-root's own "overflow: auto" — but
         .pra-root also carries the transform that makes it the containing
         block for this bar's/bottomBar's fixed positioning, and a
         transform-established containing block downgrades position:fixed
         to behave like position:absolute (per spec) — meaning those bars
         scrolled away with the rest of .pra-root's content instead of
         staying pinned, which is exactly the "nav bars drift over the page"
         bug. Fix: .pra-root itself no longer scrolls (plain "overflow:
         hidden" here); build() below moves everything between the header and
         footer bars into a dedicated #pra-device-content-wrap sibling that
         does the scrolling instead, so the fixed bars — outside that
         wrapper — are never subject to its scroll offset. */
      .pra-device-frame {
        position: fixed; top: var(--pra-device-strip-h, 33px); left: 50%;
        transform: translateX(-50%);
        display: flex; flex-direction: column;
        margin: 0; overflow: hidden;
        border: 1px solid #333; box-shadow: 0 0 0 2000px rgba(0,0,0,0.55);
        min-height: 0 !important;
      }
      .pra-device-tablet { width: 768px; height: 1024px; }
      .pra-device-mobile { width: 390px; height: 844px; }
      /* Only scrolls (and only exists at all) in device-frame mode — see the
         .pra-device-frame comment above for why. flex:1/min-height:0 lets it
         take exactly the room left over after the header/footer spacers,
         instead of growing to fit its own (likely much taller) content.
         "display: contents" is the default (i.e. applies outside device-
         frame mode, including Desktop mode for admins — this wrapper exists
         for every admin session, not just when a Tablet/Mobile preview is
         actually active) so the wrapper's own box disappears from layout
         entirely and its children act as if they were direct children of
         .pra-root again — several pages (chat.html among them) size their
         own top-level content with flex:1 against .pra-root directly, which
         broke (collapsed to content height, leaving a gap above the bottom
         bar) once this wrapper's real box sat between them. */
      #pra-device-content-wrap { display: contents; }
      .pra-device-frame #pra-device-content-wrap {
        /* flex column, not block: this wrapper stands in for .pra-root as
           the flex parent its own children (chat.html's .chat-shell among
           them) size themselves against with their own flex:1 — a plain
           block box here has no flex context at all for them to attach to,
           which was still leaving a gap in device-frame mode even after
           the desktop-mode gap (a different instance of the same underlying
           mismatch) was fixed. */
        display: flex; flex-direction: column;
        flex: 1; min-height: 0; overflow-y: auto;
      }
    `;
    document.head.appendChild(s);
  }

  // Shared icon language across the app: white line-art + a #009bff accent,
  // with a glowing white edge — see CAH_ICON_SVG usage in chat.html's
  // "New Group" button for the matching 8th icon (group), which isn't part
  // of this persistent bar.
  const SVG_NS = 'xmlns="http://www.w3.org/2000/svg"';
  const ICON_SVG = {
    chat: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-4.5 3.5V17H6a2 2 0 0 1-2-2V6Z" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><circle cx="16.5" cy="6.5" r="2.4" fill="#009bff"/></svg>`,
    // Same camera glyph as chat.html's in-thread camera icon (#cameraCaptureBtn) --
    // this is the coach/admin-only entry point into that same shoot/trim
    // flow, just aimed at Gym Training/Gym Level Test instead of an open thread.
    gymCapture: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><path d="M4 8.5a2 2 0 0 1 2-2h2l1.2-1.8a1 1 0 0 1 .8-.4h4a1 1 0 0 1 .8.4L16 6.5h2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8.5Z" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12.5" r="3.4" stroke="#009bff" stroke-width="1.6"/></svg>`,
    bodyScan: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><path d="M4 8V6a2 2 0 0 1 2-2h2M18 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M6 20H4a2 2 0 0 1-2-2v-2" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="12" r="3" stroke="#009bff" stroke-width="1.6"/><circle cx="12" cy="12" r="0.9" fill="#009bff"/></svg>`,
    video: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><rect x="3.5" y="5" width="17" height="14" rx="2.2" stroke="#fff" stroke-width="1.6"/><path d="M6.2 5 7.8 8.2M10.6 5l1.6 3.2M15 5l1.6 3.2" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/><path d="M10.2 10.4v5.2l4.5-2.6-4.5-2.6Z" fill="#009bff"/></svg>`,
    map: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><circle cx="12" cy="12" r="8.4" stroke="#fff" stroke-width="1.6"/><ellipse cx="12" cy="12" rx="8.4" ry="3.2" stroke="#fff" stroke-width="1.1" opacity=".65"/><path d="M12 3.6v16.8M4.6 8h14.8M4.6 16h14.8" stroke="#fff" stroke-width="1" opacity=".65"/><circle cx="14.6" cy="9.6" r="1.9" fill="#009bff" stroke="#fff" stroke-width=".6"/></svg>`,
    brain: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><path d="M12 5c-1.6-1.5-4.6-1.1-5.6 1-.7 1.4-.3 2.5-1 3.1-1.4 1.2-1.7 3.3-.6 4.8.3.4.3.9.1 1.4-.6 1.5.3 3.1 1.9 3.5.5.1.9.4 1.1.9.6 1.2 2.1 1.7 3.3 1.1.3-.1.6-.2.8-.2" stroke="#fff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 5c1.6-1.5 4.6-1.1 5.6 1 .7 1.4.3 2.5 1 3.1 1.4 1.2 1.7 3.3.6 4.8-.3.4-.3.9-.1 1.4.6 1.5-.3 3.1-1.9 3.5-.5.1-.9.4-1.1.9-.6 1.2-2.1 1.7-3.3 1.1-.3-.1-.6-.2-.8-.2" stroke="#009bff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 5v15.6" stroke="#5f727f" stroke-width="1"/></svg>`,
    settings: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><circle cx="12" cy="12" r="3.1" stroke="#fff" stroke-width="1.6"/><path d="M19.4 13.4a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.1a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H4a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.7 1.7 0 0 0 1.9.3H10a1.7 1.7 0 0 0 1-1.6V4a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.7 1.7 0 0 0-.3 1.9V10a1.7 1.7 0 0 0 1.6 1H20a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" stroke="#009bff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    profile: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><circle cx="12" cy="8" r="3.3" stroke="#fff" stroke-width="1.6"/><path d="M5 19.4c1.1-3.5 3.8-5.3 7-5.3s5.9 1.8 7 5.3" stroke="#009bff" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    levels: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><rect x="3.5" y="13" width="4.5" height="7" rx="1" stroke="#fff" stroke-width="1.6"/><rect x="9.75" y="8" width="4.5" height="12" rx="1" stroke="#009bff" stroke-width="1.6"/><rect x="16" y="4" width="4.5" height="16" rx="1" stroke="#fff" stroke-width="1.6"/></svg>`,
    retreats: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><path d="M10.5 14.5 3.5 12l1-1.6 8 1.4 3.7-3.7c.6-.6 1.6-.6 2.2 0 .6.6.6 1.6 0 2.2l-3.7 3.7 1.4 8-1.6 1-2.5-7-4 4 .3 2.1-1.3 1.3-1.6-2.9-2.9-1.6 1.3-1.3 2.1.3 4-4Z" stroke="#fff" stroke-width="1.4" stroke-linejoin="round" fill="none"/><circle cx="18.5" cy="5.5" r="1.3" fill="#009bff"/></svg>`,
    shop: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><path d="M8.5 4 5 6.5 3 9l2.5 2 1.5-1.3V20h10V9.7L18.5 11 21 9l-2-2.5L15.5 4c-.5 1.7-2 2.8-3.5 2.8S9 5.7 8.5 4Z" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/><path d="M8.5 4c.5 1.7 2 2.8 3.5 2.8S15 5.7 15.5 4" stroke="#009bff" stroke-width="1.4"/></svg>`,
    protocol: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><rect x="5" y="4" width="14" height="17" rx="2" stroke="#fff" stroke-width="1.6"/><path d="M9 4V3.5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 3.5V4" stroke="#fff" stroke-width="1.6"/><path d="M8.5 11.5l2 2 4-4.5" stroke="#009bff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M8.5 16.5h7" stroke="#009bff" stroke-width="1.5" stroke-linecap="round"/></svg>`,
    // Online Kickoff: a checkbox, checked.
    onlineKickoff: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><rect x="4" y="4" width="16" height="16" rx="3" stroke="#fff" stroke-width="1.6"/><path d="M8 12.5l2.6 2.6L16.5 9" stroke="#009bff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    apply: `<svg viewBox="0 0 24 24" fill="none" ${SVG_NS}><path d="M6 3.5v17" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><path d="M6 4.5h12.5c.7 0 1 .8.5 1.3l-3.3 3.4 3.3 3.4c.5.5.2 1.3-.5 1.3H6V4.5Z" stroke="#009bff" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
  };

  const ICONS = [
    // Bars show words, not icons (2026-11-24). `title` stays as-is: tutorial.js
    // and the Black Friday pointer find these links by title.
    { href: '/chat-app/chat.html', name: 'Chat', title: 'Chat', trainee: true },
    // Calendar: staff get the CRM calendar (book calls / gym sessions);
    // everyone else their own sessions + connect-your-calendar (2026-12-14).
    { href: '/chat-app/calendar.html', name: 'Cal', title: 'Calendar', trainee: true },
    // Logs: coaches/admins see who's coming up, who's been seen, and who has
    // had nothing on the calendar for N weeks (Lee, 2026-12-14).
    { href: '/chat-app/logs.html', name: 'Log', title: 'Session logs', staffOnly: true },
    { selfProtocol: true, name: 'Train', title: 'My Training Protocol', trainee: true },
    { href: '/chat-app/moves-dictionary.html', name: 'Videos', title: 'Powerbatics Training Videos' },
    { href: '/chat-app/admin-panel.html', name: 'Admin', title: 'Admin panel', adminOnly: true },
    { href: '/chat-app/profile.html', name: 'Profile', title: 'My profile', trainee: true },
  ];

  // Second, bottom-anchored bar for the newer content sections — kept
  // separate from the top bar's core app nav.
  const BOTTOM_ICONS = [
    { href: '/chat-app/body-scan.html', name: 'Physique', title: 'Powerbatics Body Mastery Builder' },
    { href: '/chat-app/users-map.html', name: 'Map', title: 'Strength Ninjas' },
    { href: '/personality-quiz/index.html', name: 'Personality', title: 'Training Personality Quiz' },
    { href: '/chat-app/levels.html', name: 'Levels', title: 'Levels' },
    // Shop = the website's /shop page (clothing) inside the app, in app mode.
    { href: '/chat-app/shop.html', name: 'Shop', title: 'Shop' },
    // Retreats shows the website's retreats page inside the app, in the
    // site's "app mode" (?app=1 hides the site's own logo, menu, promo bar
    // and footer).
    { href: '/chat-app/retreats.html', name: 'Travel', title: 'Retreats' },
    { href: 'https://pacificrimathletics.com/online-app', label: 'APPLY FOR TRAINING', title: 'Apply for Training', external: true, plainUserOnly: true },
  ];

  // On-screen keyboards shrink the VISUAL viewport, but `position: fixed`
  // elements anchor to the real (layout) viewport unless something tells
  // them otherwise — on some Android WebView versions #chat-app-bottom-bar
  // stayed pinned to the true screen bottom while chat.html's composer
  // (sized off visualViewport directly, see its own --app-vh) correctly
  // moved up above the keyboard, landing the composer underneath this bar
  // instead of above it. Driving this bar's `bottom` off the same
  // visualViewport source keeps both in the same coordinate space.
  function setupKeyboardInsetTracking() {
    const applyInset = (px) => {
      document.documentElement.style.setProperty('--keyboard-inset', px + 'px');
      document.documentElement.style.setProperty('--app-vh', (window.innerHeight - px) + 'px');
    };
    const platform = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.getPlatform() : null;
    // iOS's WKWebView (with this project's `resize: "native"` Keyboard
    // config) already natively resizes the view when the keyboard opens —
    // that's why iOS was fine with zero JS involvement in the first place.
    // Applying an inset on top of that double-compensates: the view
    // shrinks natively AND gets shrunk again here, leaving a big blank gap
    // where the composer ends up sitting well above the keyboard. Leave
    // iOS alone entirely and trust its native behavior.
    if (platform === 'ios') return;
    // Android's native resize isn't reliably applying at all, so it needs
    // a manual inset — but window.innerHeight there is inconsistent about
    // whether it already reflects some partial native resize (varies by
    // OEM WebView), which made trusting the plugin's own keyboardHeight
    // value unreliable. visualViewport.height is a direct measurement of
    // what's actually visible right now, sidestepping that ambiguity —
    // used here as the source of truth on demand (not depending on its
    // own resize/scroll events firing, which is what wasn't reliable
    // about the visualViewport-only approach originally). The Keyboard
    // plugin's events remain as the reliable trigger for *when* to
    // recheck, since visualViewport's own events aren't trustworthy here.
    const measureInset = (fallbackPx) => {
      const vv = window.visualViewport;
      if (vv) return Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      return fallbackPx;
    };
    if (platform === 'android') {
      const Keyboard = window.Capacitor.Plugins?.Keyboard;
      if (Keyboard) {
        const recheck = (info) => applyInset(measureInset(info?.keyboardHeight || 0));
        Keyboard.addListener('keyboardWillShow', recheck);
        Keyboard.addListener('keyboardDidShow', recheck);
        Keyboard.addListener('keyboardWillHide', () => applyInset(0));
        Keyboard.addListener('keyboardDidHide', () => applyInset(0));
        applyInset(0);
      }
    }
    const vv = window.visualViewport;
    if (!vv) return;
    const apply = () => applyInset(measureInset(0));
    apply();
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
  }

  // Automatic step counter: in the phone app (builds that include the
  // pra-steps native plugin), read the phone's own per-day step totals and
  // save them into the daily steps log -- on every open and every return to
  // the app, at most once a minute. Older app builds and the website have
  // no PraSteps plugin, so this does nothing there.
  let stepsSyncAt = 0;
  async function syncPhoneSteps(force) {
    const PraSteps = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.PraSteps;
    if (!PraSteps || (!force && Date.now() - stepsSyncAt < 60000)) return;
    stepsSyncAt = Date.now();
    try {
      // healthStatus (Apple Health / Health Connect -- watch and ring data)
      // only exists on builds that read the health store; it's asked once,
      // even for people who already allowed the phone's own step counter.
      let perm = await PraSteps.checkPermission();
      if (perm.status === 'prompt' || perm.healthStatus === 'prompt') perm = await PraSteps.requestPermission();
      if (perm.status !== 'granted') return;
      // Builds with the full health read send the whole daily summary
      // (steps, heart rate, sleep, workouts... for the Health tab; the server
      // also feeds its steps into the steps log). Older builds have no
      // getDailyHealth -- the call rejects -- and send steps only.
      let health = null;
      try { health = await PraSteps.getDailyHealth({ days: 7 }); } catch {}
      const days = health ? health.days : (await PraSteps.getDailySteps({ days: 7 })).days;
      if (!days?.length) return;
      const r = await fetch(health ? '/api/health/sync' : '/api/food-log/steps-sync', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days, platform: window.Capacitor.getPlatform() }),
      });
      const d = r.ok ? await r.json() : null;
      if (d?.changed) window.dispatchEvent(new CustomEvent('pra-steps-synced'));
      if (d?.saved) window.dispatchEvent(new CustomEvent('pra-health-synced'));
    } catch {}
  }
  // body-scan.html's Health tab: what this app build can read, and a
  // "connect" that asks for access (again, if needed) and syncs right away.
  window.PRAHealth = {
    async capability() {
      const PraSteps = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.PraSteps;
      if (!PraSteps) return { native: false, health: false };
      try {
        const perm = await PraSteps.checkPermission();
        return { native: true, health: perm.healthStatus !== undefined, platform: window.Capacitor.getPlatform(), ...perm };
      } catch { return { native: true, health: false, platform: window.Capacitor.getPlatform() }; }
    },
    async connect() {
      const PraSteps = window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.PraSteps;
      if (!PraSteps) return null;
      let perm = null;
      try { perm = await PraSteps.requestPermission(); } catch {}
      await syncPhoneSteps(true);
      return perm;
    },
  };

  // Red "needs attention" banner for coaches/admins: problems an automation
  // hit (auto-build found no custom page / videos missing, a student's name
  // doesn't match the Levels sheet). Admin Panel > User Management can turn
  // it off. Collapsed to one line; tap to see each one, open it, or dismiss.
  async function mountStaffAlerts(headerBar) {
    let alerts = [];
    try { const r = await fetch('/api/chat/staff-alerts'); if (r.ok) alerts = (await r.json()).alerts || []; } catch {}
    if (!alerts.length || document.getElementById('pra-staff-alerts')) return;
    const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const st = document.createElement('style');
    st.textContent = `
      #pra-staff-alerts { position: fixed; left: 50%; transform: translateX(-50%); z-index: 499; width: min(560px, calc(100vw - 24px)); font-family: var(--font-primary, sans-serif); }
      #pra-staff-alerts .psa-bar { display: flex; align-items: center; gap: 8px; width: 100%; background: rgba(150,20,20,0.92); border: 1px solid #ff4d4d; color: #fff; border-radius: 10px; padding: 7px 12px; font-size: .78rem; font-weight: 700; cursor: pointer; box-shadow: 0 4px 18px rgba(0,0,0,.4); }
      #pra-staff-alerts .psa-bar svg { width: 16px; height: 16px; flex-shrink: 0; }
      #pra-staff-alerts .psa-bar .psa-caret { margin-left: auto; transition: transform .15s; }
      #pra-staff-alerts.open .psa-caret { transform: rotate(180deg); }
      #pra-staff-alerts .psa-list { display: none; margin-top: 6px; background: rgba(16,16,20,0.97); border: 1px solid #ff4d4d; border-radius: 10px; max-height: 50vh; overflow-y: auto; }
      #pra-staff-alerts.open .psa-list { display: block; }
      #pra-staff-alerts .psa-item { display: flex; gap: 10px; padding: 10px 12px; border-top: 1px solid rgba(255,255,255,0.07); font-size: .78rem; color: #ddd; line-height: 1.4; }
      #pra-staff-alerts .psa-item:first-child { border-top: none; }
      #pra-staff-alerts .psa-item b { color: #fff; display: block; margin-bottom: 2px; }
      #pra-staff-alerts .psa-actions { display: flex; flex-direction: column; gap: 6px; flex-shrink: 0; }
      #pra-staff-alerts .psa-actions a, #pra-staff-alerts .psa-actions button { font-size: .7rem; padding: 4px 10px; border-radius: 6px; border: 1px solid rgba(255,255,255,.3); background: transparent; color: #fff; text-decoration: none; cursor: pointer; text-align: center; }
      #pra-staff-alerts .psa-actions a { border-color: #009bff; color: #009bff; }
    `;
    document.head.appendChild(st);
    const box = document.createElement('div');
    box.id = 'pra-staff-alerts';
    const warn = '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5 21.5 20h-19L12 3.5Z" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 10v4.5" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="17.2" r="1" fill="#fff"/></svg>';
    const caret = '<svg class="psa-caret" viewBox="0 0 24 24" fill="none"><path d="M6 9l6 6 6-6" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const render = () => {
      if (!alerts.length) { box.remove(); return; }
      box.innerHTML = `<div class="psa-bar" role="button">${warn}<span>${alerts.length} ${alerts.length === 1 ? 'thing needs' : 'things need'} attention</span>${caret}</div>
        <div class="psa-list">${alerts.map(a => `<div class="psa-item" data-id="${esc(a.id)}"><div style="flex:1;min-width:0"><b>${esc(a.title)}</b>${esc(a.detail)}</div><div class="psa-actions">${a.link ? `<a href="${esc(a.link)}">Open</a>` : ''}<button type="button" class="psa-dismiss">Dismiss</button></div></div>`).join('')}</div>`;
      box.querySelector('.psa-bar').onclick = () => box.classList.toggle('open');
      box.querySelectorAll('.psa-dismiss').forEach(btn => btn.onclick = async () => {
        const id = btn.closest('.psa-item').dataset.id;
        alerts = alerts.filter(a => a.id !== id);
        render();
        fetch('/api/chat/staff-alerts/dismiss', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).catch(() => {});
      });
    };
    render();
    document.body.appendChild(box);
    // Below the header -- and below a page's own fixed bar under it (the Admin Panel's tabs).
    const place = () => {
      // Only bars actually on screen count (a phone's chat view hides the header),
      // and never above the phone's camera / status bar.
      const under = [headerBar, document.getElementById('adminTabBar')].filter(el => el && el.offsetParent !== null).map(el => el.getBoundingClientRect().bottom).filter(v => v > 0);
      const px = (under.length ? Math.max(...under) : 0) + 8;
      box.style.top = `max(${px}px, calc(env(safe-area-inset-top, 0px) + ${window.innerWidth <= 760 ? 48 : 8}px))`;
    };
    place();
    window.addEventListener('resize', place);
    setInterval(place, 1500); // the header shows/hides as you open and leave a chat
    if (window.ResizeObserver && headerBar) new ResizeObserver(place).observe(headerBar);
  }

  // A section this account can't open (User Management > Access by Role).
  // Swipe left / right on a page = next / previous top-nav page (Chat,
  // Calendar, Train, Videos, Admin, Profile), sliding under the finger like
  // the CRM's Inbox / Logs tabs (Lee, 2026-11-30); at the first / last page
  // it only stretches a little. The next page slides in when it opens.
  function setupPageSwipe(root, iconsEl) {
    const SKIP_IDS = new Set(['chat-app-header', 'chat-app-header-spacer', 'chat-app-bottom-bar', 'chat-app-bottom-bar-spacer']);
    const EASE = 'cubic-bezier(.2,.7,.2,1)';
    const targets = () => [...root.children].filter(el => !SKIP_IDS.has(el.id) && !/^(SCRIPT|STYLE|LINK)$/.test(el.tagName) && getComputedStyle(el).position !== 'fixed' && el.getClientRects().length);
    const clear = (el) => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; el.style.willChange = ''; };
    const pages = () => [...iconsEl.querySelectorAll('a.cah-icon')];
    const activeIndex = () => pages().findIndex(a => a.classList.contains('active'));
    const scrollsX = (el) => {
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
      }
      return false;
    };
    // Arriving from a swipe: slide this page in from the side it came from.
    try {
      const d = Number(sessionStorage.getItem('cahSlideIn'));
      sessionStorage.removeItem('cahSlideIn');
      if (d === 1 || d === -1) {
        const els = targets();
        els.forEach(el => { el.style.transition = 'none'; el.style.transform = `translateX(${d * window.innerWidth * 0.5}px)`; el.style.opacity = '0'; });
        void document.body.offsetWidth;
        requestAnimationFrame(() => {
          els.forEach(el => { el.style.transition = `transform 240ms ${EASE}, opacity 240ms`; el.style.transform = 'translateX(0)'; el.style.opacity = '1'; });
          setTimeout(() => els.forEach(clear), 260);
        });
      }
    } catch {}
    let sw = null, busy = false;
    document.addEventListener('touchstart', (e) => {
      sw = null;
      if (busy || e.touches.length !== 1 || pages().length < 2 || activeIndex() < 0) return;
      if (e.target.closest('input, textarea, select, [contenteditable], video, canvas, iframe, .leaflet-container, [role="dialog"], .modal, .pra-modal, .sp-overlay, .mk-panel, #chat-app-header, #chat-app-bottom-bar, [data-no-page-swipe]') || scrollsX(e.target)) return;
      const t = e.touches[0];
      sw = { x: t.clientX, y: t.clientY, t: Date.now(), lock: null, dx: 0, els: [] };
    }, { passive: true });
    document.addEventListener('touchmove', (e) => {
      if (!sw) return;
      const t = e.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
      if (sw.lock === null) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        sw.lock = Math.abs(dx) > Math.abs(dy) * 1.4 ? 'x' : 'y';
        if (sw.lock === 'x') { sw.els = targets(); sw.els.forEach(el => { el.style.transition = 'none'; el.style.willChange = 'transform'; }); }
      }
      if (sw.lock !== 'x') return;
      if (e.cancelable) e.preventDefault();
      const hasNext = !!pages()[activeIndex() + (dx < 0 ? 1 : -1)];
      sw.dx = hasNext ? dx : dx * 0.25; sw.hasNext = hasNext;
      const fade = 1 - Math.min(Math.abs(dx) / window.innerWidth, 1) * 0.4;
      sw.els.forEach(el => { el.style.transform = `translateX(${sw.dx}px)`; el.style.opacity = String(fade); });
    }, { passive: false });
    const end = () => {
      if (!sw || sw.lock !== 'x') { sw = null; return; }
      const { dx, els, t, hasNext } = sw; sw = null;
      const W = window.innerWidth, dir = dx < 0 ? 1 : -1, speed = Math.abs(dx) / Math.max(1, Date.now() - t);
      if (!hasNext || !(Math.abs(dx) > W * 0.25 || (Math.abs(dx) > 40 && speed > 0.5))) {
        els.forEach(el => { el.style.transition = `transform 200ms ${EASE}, opacity 200ms`; el.style.transform = 'translateX(0)'; el.style.opacity = ''; });
        setTimeout(() => els.forEach(clear), 220);
        return;
      }
      const next = pages()[activeIndex() + dir];
      if (!next) { els.forEach(clear); return; }
      // Mid-call on the chat page: open the next page over the chat (call keeps
      // running) -- navigating away hung up Alfred's call with Konrad 2026-12-11.
      try { if (typeof window.praCallSidePage === 'function' && window.praCallSidePage(next.href)) { els.forEach(clear); return; } } catch {}
      busy = true;
      els.forEach(el => { el.style.transition = `transform 170ms ${EASE}, opacity 170ms`; el.style.transform = `translateX(${-dir * W}px)`; el.style.opacity = '0'; });
      try { sessionStorage.setItem('cahSlideIn', String(dir)); } catch {}
      setTimeout(() => { location.href = next.href; }, 150);
      // Coming back to this page from the browser history shows it normally.
      window.addEventListener('pageshow', () => { busy = false; els.forEach(clear); }, { once: true });
    };
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', () => { if (sw?.lock === 'x') sw.els.forEach(clear); sw = null; }, { passive: true });
  }

  function showAccessLock() {
    if (document.getElementById('pra-access-lock')) return;
    const st = document.createElement('style');
    st.textContent = `#pra-access-lock { position: fixed; inset: 0; z-index: 480; display: flex; align-items: center; justify-content: center; background: rgba(5,5,8,.5); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); padding: 24px; text-align: center; color: #fff; font-family: var(--font-primary, sans-serif); }
      #pra-access-lock .box { max-width: 340px; } #pra-access-lock svg { width: 46px; height: 46px; margin-bottom: 10px; }
      #pra-access-lock .t { font-size: 1.2rem; font-weight: 700; margin-bottom: 6px; } #pra-access-lock .s { color: #9aa3ad; font-size: .9rem; line-height: 1.5; margin-bottom: 16px; }
      #pra-access-lock a { display: inline-block; padding: 10px 18px; border-radius: 9px; background: #009bff; color: #fff; text-decoration: none; font-weight: 700; font-size: .85rem; }`;
    document.head.appendChild(st);
    const el = document.createElement('div');
    el.id = 'pra-access-lock';
    el.innerHTML = `<div class="box"><svg viewBox="0 0 24 24" fill="none"><rect x="5" y="10.5" width="14" height="10" rx="2" stroke="#fff" stroke-width="1.7"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" stroke="#009bff" stroke-width="1.7" stroke-linecap="round"/></svg>
      <div class="t">Locked</div><div class="s">This part of the app is for current students.</div><a href="/chat-app/chat.html">Back to chat</a></div>`;
    document.body.appendChild(el);
  }
  // App update banner (Dec 2, 2026): phones on an app build older than
  // Android 1.12 / iOS 1.5 -- the builds whose uploads keep going with the
  // screen locked -- get a banner sending them to the store. Old builds are
  // spotted by the native method only the new build has (PraSteps headers).
  // Stays up until they update; no dismiss.
  const APP_STORE_URLS = {
    android: { method: 'uploadKeepAlive', url: 'https://play.google.com/store/apps/details?id=com.pacificrimathleticsapp.app', store: 'Google Play' },
    ios: { method: 'backgroundUploadChunk', url: 'https://apps.apple.com/us/app/pacific-rim-athletics-app/id6799860403', store: 'the App Store' },
  };
  function appUpdateNeeded() {
    const cap = window.Capacitor;
    if (!cap?.isNativePlatform?.()) return null;
    const want = APP_STORE_URLS[cap.getPlatform?.()];
    if (!want) return null;
    const h = Array.isArray(cap.PluginHeaders) ? cap.PluginHeaders.find(x => x.name === 'PraSteps') : null;
    if (h && (h.methods || []).some(m => m.name === want.method)) return null;
    return want;
  }
  function showUpdateBanner() {
    const want = appUpdateNeeded();
    if (!want || document.getElementById('pra-update-banner')) return;
    const el = document.createElement('a');
    el.id = 'pra-update-banner';
    el.href = want.url;
    el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);z-index:499;width:min(520px,calc(100vw - 24px));display:flex;align-items:center;gap:10px;background:rgba(16,16,20,.96);border:1px solid #009bff;border-radius:10px;padding:9px 12px;color:#fff;font-size:.8rem;line-height:1.35;text-decoration:none;font-family:var(--font-primary, sans-serif);box-shadow:0 4px 18px rgba(0,0,0,.4)';
    el.innerHTML = '<span style="flex:1"><b>New app version.</b> Update so your videos keep sending with the screen off.</span><span style="flex-shrink:0;padding:6px 12px;border-radius:8px;background:#009bff;font-weight:700">Update</span>';
    document.body.appendChild(el);
    const place = () => { const hd = document.getElementById('chat-app-header'); el.style.top = ((hd && hd.getBoundingClientRect().bottom) || 0) + 8 + 'px'; };
    place(); window.addEventListener('resize', place); setTimeout(place, 400);
  }
  // Student's own renewal notice (User Management > Renewals), orange or pink.
  function showRenewalNotice(n) {
    if (document.getElementById('pra-renewal-notice')) return;
    let dismissed = null; try { dismissed = sessionStorage.getItem('pra-renewal-dismissed'); } catch {}
    if (dismissed === n.endDate) return;
    const color = n.level === 'pink' ? '#ff4fa3' : '#ff9d2e';
    const el = document.createElement('div');
    el.id = 'pra-renewal-notice';
    el.style.cssText = `position:fixed;left:50%;transform:translateX(-50%);z-index:498;width:min(520px,calc(100vw - 24px));display:flex;align-items:center;gap:10px;background:rgba(16,16,20,.95);border:1px solid ${color};border-radius:10px;padding:8px 12px;color:#fff;font-size:.8rem;box-shadow:0 4px 18px rgba(0,0,0,.4)`;
    el.innerHTML = `<span style="width:9px;height:9px;border-radius:50%;background:${color};flex-shrink:0"></span><span style="flex:1"></span><button type="button" aria-label="Dismiss" style="background:none;border:none;color:#9aa3ad;font-size:18px;cursor:pointer;line-height:1">&times;</button>`;
    el.children[1].textContent = n.text;
    el.querySelector('button').onclick = () => { el.remove(); try { sessionStorage.setItem('pra-renewal-dismissed', n.endDate); } catch {} };
    document.body.appendChild(el);
    const place = () => { const h = document.getElementById('chat-app-header'); const u = document.getElementById('pra-update-banner'); el.style.top = (u ? u.getBoundingClientRect().bottom : ((h && h.getBoundingClientRect().bottom) || 0)) + 8 + 'px'; };
    place(); window.addEventListener('resize', place); setTimeout(place, 400);
  }

  async function build() {
    injectStyles();
    setupKeyboardInsetTracking();
    const path = location.pathname;
    const bar = document.createElement('div');
    bar.id = 'chat-app-header';

    const label = document.createElement('a');
    label.className = 'cah-label';
    label.href = '/chat-app/chat.html';
    const logo = document.createElement('img');
    logo.className = 'cah-logo';
    logo.width = 150;
    logo.height = 45;
    logo.loading = 'eager';
    logo.decoding = 'sync';
    logo.alt = 'Pacific Rim Athletics';
    // If the image request ever fails or lags (seen intermittently in the
    // iOS WKWebView runtime), fall back to a text mark instead of leaving
    // the header's logo slot visibly empty with no indication why.
    logo.onerror = () => {
      logo.replaceWith(Object.assign(document.createElement('span'), {
        className: 'cah-logo cah-logo-fallback',
        textContent: 'PRA',
      }));
    };
    logo.src = '/chat-app/assets/pra-logo.png';
    label.appendChild(logo);
    bar.appendChild(label);

    const icons = document.createElement('div');
    icons.className = 'cah-icons';
    // Phones: the word row slides sideways when it doesn't fit (staff have
    // an extra Calendar word), with edge fades + a chevron that scrolls it.
    const iconsWrap = document.createElement('div');
    iconsWrap.className = 'cah-icons-wrap';
    iconsWrap.innerHTML = '<span class="cah-fade cah-fade-l"></span><span class="cah-fade cah-fade-r"></span><button type="button" class="cah-chev cah-chev-l" aria-label="Scroll left">&lsaquo;</button><button type="button" class="cah-chev cah-chev-r" aria-label="Scroll right">&rsaquo;</button>';
    iconsWrap.prepend(icons);
    bar.appendChild(iconsWrap);
    const syncNavSlide = () => {
      const max = icons.scrollWidth - icons.clientWidth;
      iconsWrap.classList.toggle('can-l', icons.scrollLeft > 2);
      iconsWrap.classList.toggle('can-r', max > 2 && icons.scrollLeft < max - 2);
    };
    icons.addEventListener('scroll', syncNavSlide, { passive: true });
    window.addEventListener('resize', syncNavSlide);
    iconsWrap.querySelector('.cah-chev-r').onclick = () => icons.scrollBy({ left: icons.clientWidth * 0.6, behavior: 'smooth' });
    iconsWrap.querySelector('.cah-chev-l').onclick = () => icons.scrollBy({ left: -icons.clientWidth * 0.6, behavior: 'smooth' });

    let isAdmin = false, myId = null, myRole = null, myAccess = null, renewalNotice = null;
    try {
      const r = await fetch('/api/auth/me');
      if (r.ok) { const d = await r.json(); myRole = d.user?.role || null; isAdmin = myRole === 'admin'; myId = d.user?.id || null; myAccess = d.access || null; renewalNotice = d.renewalNotice || null; }
    } catch {}
    // Admin Panel > User Management > Access by Role: hide what this account
    // can't open, and lock the page if they open it anyway.
    const FEATURE_BY_PATH = { '/chat-app/chat.html': 'chat', '/chat-app/training-protocol.html': 'protocol', '/chat-app/body-scan.html': 'physique',
      '/chat-app/moves-dictionary.html': 'videos', '/chat-app/levels.html': 'levels', '/chat-app/users-map.html': 'map', '/chat-app/shop.html': 'shop', '/chat-app/retreats.html': 'retreats' };
    const featureFor = (href) => href && href.startsWith('/personality-quiz/') ? 'quiz' : FEATURE_BY_PATH[(href || '').split('?')[0]];
    const allowed = (href) => { const f = featureFor(href); return !myAccess || !f || myAccess[f] !== false; };
    window.PRA_ACCESS = myAccess;
    window.PRA_ME = { id: myId, role: myRole };
    // Low-ticket buyers' home is their protocol, the one ordered last: Quick
    // Start and the Videos feed end there. Everyone else's is chat (Lee, 2026-12-28).
    window.PRA_HOME = myRole === 'trainee' && myId && allowed('/chat-app/training-protocol.html')
      ? '/chat-app/training-protocol.html?userId=' + encodeURIComponent(myId) + '&latest=1' : null;
    // Long-press any icon on a phone to see its label (icon-tips.js).
    if (!document.getElementById('pra-icon-tips-js')) {
      const it = document.createElement('script'); it.id = 'pra-icon-tips-js'; it.src = '/chat-app/icon-tips.js?v=1'; document.body.appendChild(it);
    }
    // Videos feed (feed.js): opens by itself on app open for everyone
    // (staff too) once Quick Start is done, while their Feed switch is on.
    if (myId && !(myAccess && myAccess.videos === false)) loadFeed().then(() => window.PRAFeed && window.PRAFeed.autoOpen()).catch(() => window.PRAFeedCoverDone && window.PRAFeedCoverDone());
    else if (window.PRAFeedCoverDone) window.PRAFeedCoverDone();
    // Quick Start (tutorial.js): who gets it is set in Admin Panel > Quick Start.
    if (myId && !document.getElementById('pra-tutorial-js')) {
      window.PRA_QS_PROMISE = fetch('/api/chat/quickstart').then(r => r.ok ? r.json() : null).catch(() => null);
      window.PRA_QS_PROMISE.then(qs => {
        if (!qs || !qs.enabled) return;
        window.PRA_QS = qs;
        const ts = document.createElement('script'); ts.id = 'pra-tutorial-js'; ts.src = '/chat-app/tutorial.js?v=5'; document.body.appendChild(ts);
      }).catch(() => {});
    }
    {
      const f = featureFor(path);
      // The protocol page is only locked on your OWN protocol (staff open others').
      const ownProtocol = f !== 'protocol' || new URLSearchParams(location.search).get('userId') === myId;
      if (f && myAccess && !myAccess[f] && ownProtocol) showAccessLock();
    }
    if (isAdmin) bar.classList.add('cah-admin');
    showUpdateBanner();
    if (renewalNotice) showRenewalNotice(renewalNotice);
    if (['coach', 'admin', 'admin2'].includes(myRole)) mountStaffAlerts(bar);
    if (myId) {
      syncPhoneSteps();
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncPhoneSteps(); });
    }

    // Handstand Protocol trainees: chat, their protocol and profile only.
    const isTrainee = myRole === 'trainee';
    // Every account sees every feature icon as normal; a feature switched off
    // for their role (Access by Role) opens to the blurred Locked page.
    ICONS.forEach(item => {
      if (item.adminOnly && !isAdmin) return;
      if (item.staffOnly && !['coach', 'admin', 'admin2'].includes(myRole)) return;
      // Always their own protocol, not a fixed page — skip until we know
      // who's logged in (shouldn't happen in practice, this bar only ever
      // renders on already-authenticated pages).
      if (item.selfProtocol && !myId) return;
      const href = item.selfProtocol ? `/chat-app/training-protocol.html?userId=${myId}` : item.href;
      const isActive = item.selfProtocol
        ? (path === '/chat-app/training-protocol.html' && location.search === `?userId=${myId}`)
        : path === href;
      const a = document.createElement('a');
      a.className = 'cah-icon' + (isActive ? ' active' : '');
      a.href = href;
      a.title = item.title;
      a.textContent = item.name;
      // Videos opens the feed over the current page while the Feed switch is on.
      if (item.href === '/chat-app/moves-dictionary.html') a.addEventListener('click', (e) => {
        if (!feedIsOn() || !allowed(item.href)) return;
        e.preventDefault();
        loadFeed().then(() => window.PRAFeed.open()).catch(() => { location.href = item.href; });
      });
      icons.appendChild(a);
    });
    // Keep the open page's word in view, then show the fades/chevrons.
    requestAnimationFrame(() => { icons.querySelector('.cah-icon.active')?.scrollIntoView({ inline: 'center', block: 'nearest' }); syncNavSlide(); });
    setTimeout(syncNavSlide, 400);

    const root = document.querySelector('.pra-root') || document.body;

    // .pra-root already declares container-type/container-name (see
    // pra-design-system.css) so @container pra-app queries elsewhere (the
    // mobile header/bottom-bar stacking below, chat.html's sidebar
    // breakpoint) have something to attach to — but personality-quiz/*
    // pages fall back to document.body, which never gets that stylesheet's
    // .pra-root rule at all, so those @container queries had nothing to
    // query and silently never matched no matter how narrow the (real or
    // simulated) width got. Setting it here directly on whichever element
    // `root` actually resolved to make it work for either case — redundant
    // but harmless on .pra-root pages (same values already apply via CSS).
    root.style.containerType = 'inline-size';
    root.style.containerName = 'pra-app';

    // Admin-only device-preview strip — a real strip ABOVE the app (not an
    // icon buried in it), pinning `root` to a fixed device size/orientation
    // so layout can be checked at each breakpoint without a real phone/
    // tablet or opening devtools. "Desktop" just clears every simulated
    // class back to normal responsive behavior. Works whether `root` is
    // .pra-root or the document.body fallback (personality-quiz/* pages
    // don't use .pra-root — see the comment at the top of this file) since
    // the CSS below targets the bare .pra-device-* classes, not
    // .pra-root.pra-device-*; this used to require .pra-root specifically,
    // which silently no-opped the whole preview strip on personality-quiz
    // pages, dropping straight to real full-width with no way to tell.
    // Reassigned once the real reflow() exists further down — applyMode can
    // be invoked (via click) long after setup, by which point this points
    // at the real function; the one call to it during initial setup below,
    // before reflow() exists yet, harmlessly no-ops since setup calls
    // reflow() explicitly right after anyway.
    let requestReflow = () => {};
    let fitDeviceFrame = () => {};
    let deviceStrip = null;

    // Both bars are `position: fixed` (see injectStyles) — `sticky` only
    // stays visible if the page happens to be taller than the viewport at
    // the point it would stick, which silently failed on short pages
    // (Levels with few results, a blank iframe page, etc). Fixed always
    // works, but then needs a spacer left in normal flow so it doesn't
    // cover real content — spacer heights are kept in sync below.
    const headerSpacer = document.createElement('div');
    headerSpacer.id = 'chat-app-header-spacer';
    root.insertBefore(headerSpacer, root.firstChild);
    root.insertBefore(bar, headerSpacer.nextSibling);
    // Page swipe off (Lee, 2026-12-17): sideways swipes fought video scrubbing.
    // try { setupPageSwipe(root, icons); } catch (e) { console.error('page swipe', e); }

    // nav.js's ad-strip bar is ALSO fixed at top:0 — offsetting this bar's
    // own `top` by the ad strip's actual rendered height keeps them
    // stacked instead of overlapping, regardless of how tall that strip
    // currently is (1 row vs 2, collapsed vs not). The device-preview strip
    // (admin-only) adds a further offset — but only when .pra-root is still
    // positioned relative to the real viewport. Once device-frame mode
    // applies its own `position: fixed` to .pra-root, that establishes a
    // NEW containing block for this bar (also `position: fixed`, and a
    // .pra-root descendant), so its `top` needs to stop double-counting the
    // strip height at that point — .pra-root already carries that offset
    // itself via its own CSS `top: var(--pra-device-strip-h)`.
    function reflow() {
      fitDeviceFrame();
      const stripEl = document.getElementById('pra-device-strip');
      const stripHeight = stripEl ? stripEl.getBoundingClientRect().height : 0;
      const navWrap = document.getElementById('pra-nav-wrap');
      const navHeight = navWrap ? navWrap.getBoundingClientRect().height : 0;
      if (navWrap) navWrap.style.top = stripHeight + 'px';
      const inDeviceFrame = root.classList.contains('pra-device-frame');
      // Sets root's `top` directly instead of relying solely on the CSS
      // custom property (--pra-device-strip-h, set by a ResizeObserver on
      // the strip) — that mechanism depends on the observer's callback
      // having already fired by the time this runs, which isn't guaranteed
      // synchronous with the rest of this function, and measured empty on
      // personality-quiz pages (heavier async init possibly delaying it)
      // even after the frame itself had already rendered. This is a direct,
      // synchronous alternative that can't race.
      // Cleared (not just conditionally set) on the else branch — leaving
      // it from a previous device-frame pass meant .pra-root stayed offset
      // by the strip's height even back in normal/desktop mode, where
      // nothing accounts for that offset (.pra-root's own min-height:100vh
      // has no idea it's already been pushed down), permanently forcing a
      // page scroll equal to the strip's height for the rest of the
      // session.
      root.style.top = inDeviceFrame ? stripHeight + 'px' : '';
      const barOffset = inDeviceFrame ? navHeight : stripHeight + navHeight;
      bar.style.top = barOffset + 'px';
      // Spacer reserves space in .pra-root's own NORMAL document flow so
      // real content starts right where the fixed bar visually ends — it
      // has to match bar.style.top exactly (same conditional), or content
      // starts too high and gets tucked underneath the strip+header.
      headerSpacer.style.height = (barOffset + bar.getBoundingClientRect().height) + 'px';
      if (bottomBar) bottomBarSpacer.style.height = bottomBar.getBoundingClientRect().height + 'px';
    }
    requestReflow = reflow;

    let bottomBar = null, bottomBarSpacer = null;
    bottomBar = document.createElement('div');
    bottomBar.id = 'chat-app-bottom-bar';
    const bottomLeftGroup = document.createElement('div');
    bottomLeftGroup.className = 'cah-bottom-group';
    const bottomRightGroup = document.createElement('div');
    bottomRightGroup.className = 'cah-bottom-group';
    BOTTOM_ICONS.forEach(item => {
      // Apply for Training is only relevant to a plain "user" who hasn't
      // signed up for anything yet — hidden for students (already enrolled),
      // coaches, and admins.
      if (item.plainUserOnly && myRole !== 'user') return;
      // Skill levels are internal — coaches/admins only, same gate as the
      // /api/chat/levels* endpoints and levels.html itself.
      if (item.staffOnly && !['coach', 'admin', 'admin2'].includes(myRole)) return;
      const a = document.createElement('a');
      a.className = 'cah-bottom-item' + (item.label ? ' cah-bottom-label' : '') + (!item.external && path === item.href ? ' active' : '');
      a.href = item.href;
      a.title = item.title;
      if (item.external) { a.target = '_blank'; a.rel = 'noopener'; }
      if (item.label) {
        a.textContent = item.label;
        bottomRightGroup.appendChild(a);
      } else if (item.glyph) {
        a.classList.add('cah-bottom-glyph');
        a.textContent = item.glyph;
        bottomLeftGroup.appendChild(a);
      } else {
        a.classList.add('cah-bottom-text');
        a.textContent = item.name;
        bottomLeftGroup.appendChild(a);
      }
    });
    if (bottomLeftGroup.children.length) bottomBar.appendChild(bottomLeftGroup);
    if (bottomRightGroup.children.length) bottomBar.appendChild(bottomRightGroup);
    bottomBarSpacer = document.createElement('div');
    bottomBarSpacer.id = 'chat-app-bottom-bar-spacer';
    root.appendChild(bottomBarSpacer);
    root.appendChild(bottomBar);

    // Word nav must stay one row and never cut a word -- but Android's own
    // font-size setting (accessibility text zoom) enlarges text past what the
    // CSS sizing planned for (Lee's phone wrapped "Travel" to a 2nd line).
    // So measure on the device and shrink the words until each row fits.
    function fitNavWords() {
      const fit = (items, overflowing) => {
        // Hidden (app still opening, feed cover up): nothing to measure yet --
        // the ResizeObserver below re-runs this once the row has a width.
        if (!items.length || !items[0].offsetWidth) return;
        items.forEach(a => { a.style.fontSize = ''; });
        let fs = parseFloat(getComputedStyle(items[0]).fontSize) || 13;
        let shrank = false;
        for (let i = 0; i < 25 && overflowing(); i++) {
          fs *= 0.94; shrank = true;
          items.forEach(a => { a.style.fontSize = fs + 'px'; });
        }
        // Phones: a little breathing room around the longest word once it fits.
        if (shrank && window.innerWidth <= 700) items.forEach(a => { a.style.fontSize = (fs * 0.9) + 'px'; });
      };
      const topItems = [...icons.querySelectorAll('a.cah-icon')];
      // Wide layouts (logo · Quick Start · words in one row): the whole row
      // must fit too, or the words ran into the logo / off the edge.
      fit(topItems, () => bar.scrollWidth > bar.clientWidth + 1
        || topItems.some(a => a.scrollWidth > a.clientWidth + 1)
        || new Set(topItems.map(a => Math.round(a.getBoundingClientRect().top))).size > 1);
      const botItems = [...bottomLeftGroup.querySelectorAll('a.cah-bottom-text')];
      fit(botItems, () => bottomLeftGroup.scrollWidth > bottomLeftGroup.clientWidth + 1
        || botItems.some(a => a.scrollWidth > a.clientWidth + 1)
        || new Set(botItems.map(a => Math.round(a.getBoundingClientRect().top))).size > 1);
      requestReflow();
    }
    window.PRAFitNav = fitNavWords;
    requestAnimationFrame(fitNavWords);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitNavWords);
    let fitTimer = null;
    window.addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(fitNavWords, 120); });
    // Lee 2026-12-15: on his phone the words stayed full size (they ran out of
    // their buttons) -- the fit had run while the header was still hidden at
    // app open, and nothing ran it again. Re-fit whenever a row's width changes.
    if (window.ResizeObserver) {
      const lastW = new WeakMap();
      const ro = new ResizeObserver((entries) => {
        if (!entries.some(en => { const w = Math.round(en.contentRect.width); const changed = lastW.get(en.target) !== w; lastW.set(en.target, w); return changed && w > 0; })) return;
        clearTimeout(fitTimer); fitTimer = setTimeout(fitNavWords, 60);
      });
      [bar, bottomLeftGroup].forEach(el => el && ro.observe(el));
    }
    window.addEventListener('pageshow', () => setTimeout(fitNavWords, 60));

    // Black Friday pointer: a neon callout floating over the main chat panel
    // with an arrow down to the Shop icon. Shows when the app opens (main
    // chat page only) until it's closed with its X; gone after the sale.
    (async function blackFridayPointer() {
      const SALE_END = Date.parse('2026-12-01T10:00:00Z'); // ~midnight Alaska, Nov 30
      const KEY = 'praBlackFriday2026Closed';
      if (Date.now() > SALE_END) return;
      // Students only -- coaches and admins don't need the sale pointer.
      if (['coach', 'admin', 'admin2'].includes(myRole)) return;
      if (!/\/chat\.html$/.test(path) && path !== '/chat-app/' && path !== '/') return;
      try { if (sessionStorage.getItem(KEY)) return; } catch {}
      // Quick Start comes first: no sale pointer until it's finished (Admin
      // Panel > Quick Start > "Hide the Black Friday pointer...").
      const qs = await (window.PRA_QS_PROMISE || Promise.resolve(null));
      if (qs && qs.enabled && qs.hidePromo) {
        let running = false; try { running = !!(JSON.parse(localStorage.getItem('praTutorial.v1') || 'null') || {}).active; } catch {}
        if (!qs.completed || running) return;
      }
      const shop = [...bottomBar.querySelectorAll('a.cah-bottom-item')].find(x => x.title === 'Shop');
      if (!shop) return;
      const NEON = '#ff2bd6';
      const st = document.createElement('style');
      st.textContent = `
        #pra-bf-pointer { position: fixed; z-index: 9000; display: flex; flex-direction: column; align-items: center; pointer-events: none; font-family: var(--font-primary, 'Century Gothic', sans-serif); }
        #pra-bf-pointer .bf-box { pointer-events: auto; display: flex; align-items: center; gap: 10px; background: #0b0b0f; border: 2px solid ${NEON}; border-radius: 12px; padding: 10px 10px 10px 14px; box-shadow: 0 0 18px ${NEON}88, inset 0 0 10px ${NEON}33; cursor: pointer; }
        #pra-bf-pointer .bf-text { color: ${NEON}; font-weight: 800; letter-spacing: .08em; font-size: .95rem; line-height: 1.15; text-shadow: 0 0 8px ${NEON}aa; white-space: nowrap; }
        #pra-bf-pointer .bf-sub { color: #fff; font-weight: 600; letter-spacing: .02em; font-size: .72rem; text-shadow: none; opacity: .9; }
        #pra-bf-pointer .bf-x { pointer-events: auto; flex: none; width: 26px; height: 26px; border-radius: 50%; border: 2px solid ${NEON}; background: transparent; color: ${NEON}; font-weight: 800; font-size: 14px; line-height: 1; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; }
        #pra-bf-pointer .bf-arrow { width: 4px; height: 34px; background: ${NEON}; box-shadow: 0 0 10px ${NEON}; border-radius: 2px; }
        #pra-bf-pointer .bf-head { width: 0; height: 0; border-left: 11px solid transparent; border-right: 11px solid transparent; border-top: 14px solid ${NEON}; filter: drop-shadow(0 0 6px ${NEON}); }
        #pra-bf-pointer.bf-bob { animation: praBfBob 1.4s ease-in-out infinite; }
        @keyframes praBfBob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-7px); } }`;
      document.head.appendChild(st);
      const el = document.createElement('div');
      el.id = 'pra-bf-pointer';
      el.className = 'bf-bob';
      el.innerHTML = `<div class="bf-box" role="link" aria-label="Black Friday sale, up to 20% off — open the Shop"><div class="bf-text">BLACK FRIDAY<div class="bf-sub">Up to 20% off in the Shop</div></div><button class="bf-x" type="button" aria-label="Close">✕</button></div><div class="bf-arrow"></div><div class="bf-head"></div>`;
      document.body.appendChild(el);
      const close = (e) => { if (e) e.stopPropagation(); try { sessionStorage.setItem(KEY, '1'); } catch {} el.remove(); window.removeEventListener('resize', place); };
      el.querySelector('.bf-x').addEventListener('click', close);
      el.querySelector('.bf-box').addEventListener('click', () => { location.href = shop.href; });
      // The box can't hang off-screen, but the arrow always lines up with the
      // Shop icon's center.
      function place() {
        const r = shop.getBoundingClientRect();
        if (!r.width) return;
        const cx = r.left + r.width / 2;
        const w = el.offsetWidth || 220;
        const left = Math.max(8, Math.min(window.innerWidth - w - 8, cx - w / 2));
        el.style.left = left + 'px';
        el.style.bottom = (window.innerHeight - r.top + 6) + 'px';
        const box = el.querySelector('.bf-box');
        const shift = cx - (left + w / 2);
        el.querySelector('.bf-arrow').style.transform = `translateX(${shift}px)`;
        el.querySelector('.bf-head').style.transform = `translateX(${shift}px)`;
        box.style.transform = '';
      }
      requestAnimationFrame(place);
      setTimeout(place, 400);
      window.addEventListener('resize', place);
    })();

    // Device-frame mode needs the page's real content to scroll separately
    // from the fixed bars (see the .pra-device-frame CSS comment for why) —
    // move everything that isn't itself `position: fixed` (the bars, the
    // .pra-bg glow, nav.js's own fixed tab strip if present) and isn't one
    // of the two spacers into a dedicated wrapper that does the scrolling
    // instead. Scoped to admin/device-strip only — regular users never hit
    // this path, so their DOM is untouched.
    if (isAdmin && deviceStrip) {
      const contentWrap = document.createElement('div');
      contentWrap.id = 'pra-device-content-wrap';
      const toMove = [...root.children].filter(n =>
        n !== headerSpacer && n !== bottomBarSpacer && getComputedStyle(n).position !== 'fixed'
      );
      toMove.forEach(n => contentWrap.appendChild(n));
      root.insertBefore(contentWrap, bottomBarSpacer);
    }

    reflow();
    setTimeout(reflow, 300); // nav.js finishes its own async render slightly after DOMContentLoaded
    window.addEventListener('resize', reflow);
    const navWrapEl = document.getElementById('pra-nav-wrap');
    if (navWrapEl) new MutationObserver(reflow).observe(navWrapEl, { childList: true, attributes: true });
    new ResizeObserver(reflow).observe(bar);
    new ResizeObserver(reflow).observe(bottomBar);
  }

  document.addEventListener('DOMContentLoaded', build);
})();

// ── Answer calls from any app page (not just chat.html) ──────────────────
// The ring screen / Accept used to only work while chat.html was open: on
// the training protocol, Shop, Levels, Profile... the phone rang but Answer
// did nothing (Doug Pedersen, 2026-12-10). On every other page this:
//   - polls /api/chat/incoming-call and shows an Accept / Decline banner,
//   - takes an answer from the iPhone's native CallKit screen,
//   - takes a tap on the Android/iOS call notification,
// and hands the call to chat.html (?answerCall=<id>&convo=<id>), which joins it.
(() => {
  // "/" is chat.html too (the app's home): without it a tapped notification
  // reloaded the page from the list into the chat (Lee, 2026-12-18).
  if (location.pathname === '/' || /\/chat\.html$/.test(location.pathname)) return;
  if (window.top !== window) return; // a page open beside a call (call-side-page iframe)
  if (/\/(login|reset-password|levels-public|gym-booking|privacy-policy|terms)\.html$/.test(location.pathname)) return;
  const goAnswer = (callId, convoId) => {
    location.href = '/chat-app/chat.html?convo=' + encodeURIComponent(convoId) + (callId ? '&answerCall=' + encodeURIComponent(callId) : '');
  };

  // iPhone CallKit: an answer on the native screen waits in the plugin
  // until the web app pulls it -- hand it to chat.html as is.
  const P = window.Capacitor && Capacitor.getPlatform && Capacitor.getPlatform() === 'ios' ? Capacitor.Plugins?.PraSteps : null;
  const pullNative = async () => {
    if (!P || !P.getPendingCallAction) return;
    let a; try { a = await P.getPendingCallAction(); } catch { return; }
    if (a && a.action === 'answer' && a.callId && a.conversationId) {
      try { sessionStorage.setItem('pra-native-call', JSON.stringify(a)); } catch {}
      goAnswer('', a.conversationId);
    }
  };
  if (P) {
    try { P.addListener('callAction', pullNative); } catch {}
    pullNative();
  }
  // A tapped call/message notification (caught at the top of this file).
  const onPushTap = (action) => {
    const convoId = action?.notification?.data?.conversationId;
    if (convoId) goAnswer('', convoId);
  };
  window.addEventListener('pra-push-tap', (e) => onPushTap(e.detail));
  if (window.PRA_PUSH_TAP) onPushTap(window.PRA_PUSH_TAP);

  // In-app banner while the app is open on this page.
  let banner = null, ringing = null, ringTimer = null, ctx = null;
  const burst = () => {
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      [[880, 0], [660, 0.18], [880, 0.5], [660, 0.68]].forEach(([f, at]) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.17);
      });
    } catch {}
    try { navigator.vibrate?.([400, 200, 400]); } catch {}
  };
  const stopRing = () => {
    if (ringTimer) { clearInterval(ringTimer); ringTimer = null; }
    try { navigator.vibrate?.(0); } catch {}
    try { ctx?.close(); } catch {}
    ctx = null;
  };
  const hide = () => { ringing = null; stopRing(); if (banner) banner.style.display = 'none'; };
  const show = (call) => {
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'pra-incoming-call';
      banner.style.cssText = 'position:fixed;top:max(12px,env(safe-area-inset-top));left:12px;right:12px;z-index:2147483000;display:none;align-items:center;gap:12px;padding:12px 14px;background:var(--pra-panel-2,#1c1c22);border:1px solid var(--pra-border,#333);border-radius:14px;box-shadow:0 8px 28px rgba(0,0,0,.5);color:#fff;pointer-events:auto;';
      banner.innerHTML = '<div style="flex:1;min-width:0"><div class="pic-name" style="font-size:.92rem"></div><div style="color:var(--pra-dim,#aaa);font-size:.78rem">Incoming video call…</div></div>'
        + '<button type="button" class="pic-no" title="Decline" style="width:46px;height:46px;border-radius:50%;border:none;background:#ff3b30;color:#fff;font-size:1.1rem;cursor:pointer;flex-shrink:0">✕</button>'
        + '<button type="button" class="pic-yes" title="Accept" style="width:46px;height:46px;border-radius:50%;border:none;background:#34c759;color:#fff;cursor:pointer;flex-shrink:0;display:flex;align-items:center;justify-content:center"><svg viewBox="0 0 24 24" fill="none" width="20" height="20"><rect x="2.5" y="6.5" width="13" height="11" rx="2.4" stroke="#fff" stroke-width="1.7"/><path d="M15.5 10.3l5-2.9v9.2l-5-2.9" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/></svg></button>';
      document.body.appendChild(banner);
      banner.querySelector('.pic-yes').onclick = () => { const c = ringing; if (!c) return; hide(); goAnswer(c.id, c.conversationId); };
      banner.querySelector('.pic-no').onclick = () => {
        const c = ringing; if (!c) return; hide();
        fetch(`/api/chat/conversations/${c.conversationId}/call/${c.id}/decline`, { method: 'POST' }).catch(() => {});
        try { P?.endNativeCall?.({ callId: c.id }); } catch {}
      };
    }
    banner.querySelector('.pic-name').textContent = call.name || 'PRA';
    banner.style.display = 'flex';
    if (!ringing || ringing.id !== call.id) { stopRing(); burst(); ringTimer = setInterval(burst, 2000); }
    ringing = call;
  };
  let busy = false;
  const poll = async () => {
    if (busy || document.visibilityState !== 'visible' || !document.body) return;
    busy = true;
    try {
      const r = await fetch('/api/chat/incoming-call', { cache: 'no-store' });
      if (r.ok) { const d = await r.json(); d.incomingCall ? show(d.incomingCall) : (ringing && hide()); }
    } catch {} finally { busy = false; }
  };
  const start = () => { poll(); setInterval(poll, 3000); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { pullNative(); poll(); } });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
