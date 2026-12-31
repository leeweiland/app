// program-view.js -- renders a dripped program (e.g. the Powerbatics
// Handstand Protocol) inside training-protocol.html, plus the step types
// only programs use: "timer" (interval timer), "cta" (problem / agitate /
// solve card + button), "youtube" and "section". Data comes from
// GET /api/chat/protocol-program/:userId (chat_backend.js buildProgramView):
// students only ever receive unlocked days plus the next locked day.
(function () {
  const PLAYER_SRC = new URL('pra-video.js', (document.currentScript && document.currentScript.src) || location.origin + '/chat-app/').href;
  const NEON = 'var(--pra-blue, #009bff)'; // PRA theme blue (Lee 2026-12-22: no neon yellow)
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad2 = (n) => String(n).padStart(2, '0');
  // Media URLs: the app streams Drive files at /api/chat/media/<id>; a page
  // elsewhere (the website members page) sets window.PRAProgramMedia.
  // The website's protocol pages load only this file: bring the app's video
  // player along from the same place (a speed applies to that one video).
  const self = document.currentScript && document.currentScript.src;
  if (self && !window.PRAPlayer && !document.querySelector('script[src*="pra-player.js"]')) {
    window.PRA_SPEED_PER_VIDEO = true;
    const js = document.createElement('script');
    js.src = self.replace(/program-view\.js.*$/, 'pra-player.js');
    document.head.appendChild(js);
  }
  // ── Lettering made in the coach's visual editor (protocol-editor.js) ──
  // Every text is a plain field plus, once styled, obj.rich[field]: the same
  // words as HTML (fonts, colors, sizes). Cleaned here on every render.
  const RICH_TAGS = new Set(['SPAN', 'P', 'DIV', 'BR', 'UL', 'LI', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'A']);
  const RICH_STYLES = ['color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-decoration-line', 'text-align', 'line-height', 'letter-spacing', 'text-transform'];
  const WEB_FONTS = { 'Aldrich': 'Aldrich', 'Poppins': 'Poppins:wght@400;700;800', 'Montserrat': 'Montserrat:wght@400;700;800', 'Oswald': 'Oswald:wght@400;700', 'Bebas Neue': 'Bebas+Neue', 'Anton': 'Anton', 'Inter': 'Inter:wght@400;700;800', 'Playfair Display': 'Playfair+Display:wght@400;700', 'Cinzel': 'Cinzel:wght@400;700', 'Caveat': 'Caveat:wght@400;700', 'Permanent Marker': 'Permanent+Marker', 'Great Vibes': 'Great+Vibes' };
  function loadFonts(names) {
    names.forEach(n => {
      const id = 'pv-font-' + n.replace(/\W/g, '');
      if (!WEB_FONTS[n] || document.getElementById(id)) return;
      const l = document.createElement('link');
      l.id = id; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + WEB_FONTS[n] + '&display=swap';
      document.head.appendChild(l);
    });
  }
  const richCache = new Map();
  function cleanRich(html) {
    html = String(html || '');
    if (richCache.has(html)) return richCache.get(html);
    const doc = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html');
    const walk = (node) => {
      [...node.childNodes].forEach(n => {
        if (n.nodeType === 3) return;
        if (n.nodeType !== 1 || /^(SCRIPT|STYLE|IFRAME|OBJECT|TEMPLATE)$/.test(n.tagName)) { n.remove(); return; }
        walk(n);
        if (!RICH_TAGS.has(n.tagName)) { n.replaceWith(...n.childNodes); return; }
        const css = RICH_STYLES.map(k => [k, n.style.getPropertyValue(k)]).filter(([, v]) => v && !/url|expression|[<>]/i.test(v)).map(([k, v]) => k + ':' + v.replace(/"/g, "'")).join(';');
        const cls = [...n.classList].filter(c => c === 'pv-label' || c === 'pv-x').join(' ');
        const href = n.tagName === 'A' && /^(https?:|mailto:)/i.test(n.getAttribute('href') || '') ? n.getAttribute('href') : '';
        [...n.attributes].forEach(a => n.removeAttribute(a.name));
        if (css) n.setAttribute('style', css);
        if (cls) n.className = cls;
        if (href) { n.setAttribute('href', href); n.className = 'bubble-link'; n.target = '_blank'; n.rel = 'noopener noreferrer'; }
        if (n.tagName === 'SPAN' && !css && !cls) n.replaceWith(...n.childNodes);
      });
    };
    walk(doc.body);
    const out = doc.body.innerHTML;
    if (richCache.size > 3000) richCache.clear();
    richCache.set(html, out);
    loadFonts(Object.keys(WEB_FONTS).filter(n => out.includes(n)));
    return out;
  }
  // While the editor draws the page EDIT holds its hooks; for everyone else it is null.
  let EDIT = null;
  const rich = (o, f, html) => (o && o.rich && o.rich[f] ? cleanRich(o.rich[f]) : html);
  // Attributes that make a text editable: path = "<kind>|<id>|<field>".
  const ed = (path, ph, multi) => (EDIT ? ` data-ed="${esc(path)}"${multi ? ` data-multi="${multi === true ? '1' : multi}"` : ''}${ph ? ` data-ph="${esc(ph)}"` : ''} contenteditable="true" spellcheck="false"` : '');
  const key = (k) => (EDIT ? ` data-k="${esc(k)}"` : '');
  const tools = (what, s) => (EDIT ? EDIT.tools(what, s) : '');
  // Words that belong to the program as a whole ("Add-ons", "Interval Timer"...).
  let LABELS = {}, LABELS_RICH = {};
  const labelHtml = (name, fallback) => rich({ rich: LABELS_RICH }, 'labels.' + name, esc(LABELS[name] != null && LABELS[name] !== '' ? LABELS[name] : fallback));
  const mediaUrl = (id) => (typeof window.PRAProgramMedia === 'function' ? window.PRAProgramMedia(id) : '/api/chat/media/' + encodeURIComponent(id));

  const CSS = `
  .pv { max-width: 1100px; margin: 18px auto 0; }
  .pv-label { font-family: var(--font-secondary); font-weight: 400; font-size: .68rem; letter-spacing: .14em; text-transform: uppercase; color: var(--pra-dim); }
  .pv-hero { text-align: center; padding: 6px 4px 18px; }
  .pv-kicker { font-family: var(--font-secondary); font-size: .7rem; letter-spacing: .3em; color: ${NEON}; text-transform: uppercase; }
  .pv-title { font-family: var(--font-primary); font-weight: 800; font-size: clamp(1.5rem, 5cqi, 2.3rem); margin: 6px 0 4px; letter-spacing: .01em; }
  .pv-goal { color: #fff; font-size: .9rem; font-weight: 600; }
  .pv-progress { max-width: 420px; margin: 16px auto 0; }
  .pv-progress-bar { height: 6px; border-radius: 6px; background: var(--pra-border); overflow: hidden; }
  .pv-progress-bar span { display: block; height: 100%; background: var(--pra-blue); border-radius: 6px; }
  .pv-progress-row { display: flex; justify-content: space-between; margin-top: 7px; }
  .pv-chat-btn { display: inline-flex; align-items: center; gap: 8px; margin-top: 16px; padding: 9px 18px; border-radius: 999px; border: 1px solid var(--pra-border); background: rgba(255,255,255,0.03); color: #fff; font: inherit; font-size: .82rem; cursor: pointer; text-decoration: none; }
  .pv-chat-btn:hover { border-color: var(--pra-blue); color: var(--pra-blue); }
  .pv-chat-btn svg { width: 16px; height: 16px; }
  .pv-app { margin-top: 16px; }
  .pv-app .pv-label { color: #fff; }
  /* Only on a computer -- on a phone they're already holding the device. */
  @media (max-width: 760px), (hover: none) { .pv-app { display: none; } }
  .pv-app-row { display: flex; justify-content: center; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
  .pv-app-btn { display: inline-flex; align-items: center; gap: 7px; padding: 8px 14px; border-radius: 10px; border: 0; background: ${NEON}; color: #fff; font-size: .78rem; font-weight: 700; text-decoration: none; }
  .pv-app-btn:hover { box-shadow: 0 0 18px var(--pra-blue-glow, rgba(0,155,255,0.55)); }
  .pv-app-btn svg { width: 16px; height: 16px; }
  .pv-note { max-width: 760px; margin: 0 auto 16px; padding: 10px 14px; border-radius: 10px; border: 1px dashed rgba(0,155,255,0.45); background: var(--pra-blue-dim); color: #cfe9ff; font-size: .8rem; font-weight: 600; line-height: 1.5; text-align: center; }
  .pv-layout { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; }
  .pv-main { display: flex; flex-direction: column; gap: 16px; min-width: 0; max-width: 680px; width: 100%; margin: 0 auto; }
  @container pra-app (min-width: 1000px) {
    .pv-layout.has-side { grid-template-columns: minmax(0, 1fr) 320px; align-items: start; }
    .pv-layout.has-side .pv-main { margin: 0; justify-self: end; }
    .pv-side { position: sticky; top: 12px; }
  }
  .pv-block { background: var(--pra-panel); border: 1px solid var(--pra-border); border-radius: 16px; overflow: hidden; }
  .pv-block > summary { list-style: none; cursor: pointer; }
  .pv-block > summary::-webkit-details-marker { display: none; }
  .pv-head { display: flex; align-items: center; gap: 12px; padding: 14px 16px; }
  .pv-num { flex-shrink: 0; width: 52px; height: 52px; border-radius: 12px; border: 1px solid var(--pra-border); display: flex; flex-direction: column; align-items: center; justify-content: center; background: rgba(255,255,255,0.02); }
  .pv-num b { font-family: var(--font-secondary); font-weight: 400; font-size: 1.25rem; color: #fff; line-height: 1; }
  .pv-num small { font-family: var(--font-secondary); font-size: .52rem; letter-spacing: .16em; color: var(--pra-dim); margin-top: 3px; }
  .pv-head-text { flex: 1; min-width: 0; }
  .pv-head-title { font-size: 1.05rem; font-weight: 700; color: #fff; }
  .pv-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
  .pv-chip { font-family: var(--font-secondary); font-size: .58rem; letter-spacing: .12em; text-transform: uppercase; padding: 2px 8px; border-radius: 20px; border: 1px solid var(--pra-border); color: var(--pra-dim); }
  .pv-chip.today { color: #fff; background: ${NEON}; border-color: ${NEON}; }
  .pv-chip.on { color: var(--pra-blue); border-color: rgba(0,155,255,0.45); }
  .pv-chip.off { color: #ff9b9b; border-color: rgba(255,92,92,0.4); }
  .pv-caret { color: var(--pra-dim); transition: transform .2s; font-size: .9rem; }
  details[open] > summary .pv-caret { transform: rotate(180deg); }
  .pv-today-block { border-color: rgba(0,155,255,0.35); box-shadow: 0 0 0 1px rgba(0,155,255,0.08), 0 0 28px rgba(0,155,255,0.06); }
  .pv-today-block .pv-num { border-color: ${NEON}; }
  .pv-today-block .pv-num b { color: ${NEON}; }
  .pv-body { padding: 0 16px 16px; display: flex; flex-direction: column; gap: 14px; }
  .pv-step video, .pv-step img { width: 100%; display: block; border-radius: 12px; background: #000; }
  .pv-step-label { margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  /* Big stage title above a video (bigLabel), e.g. "Stage 1 Kickup" (Lee, 2026-12-17). */
  .pv-step-title { margin: 22px 0 12px; }
  .pv-section-title { font-family: var(--font-secondary); font-weight: 700; font-size: 2rem; line-height: 1.2; text-align: center; color: #009bff; text-transform: uppercase; letter-spacing: .03em; margin: 40px 0 8px; padding-top: 28px; border-top: 1px solid rgba(255,255,255,.12); }
  .pv-move-title { font-family: var(--font-secondary); font-weight: 700; font-size: 1.75rem; line-height: 1.2; text-align: center; color: #fff; margin: 22px 0 4px; }
  .pv-big-title { font-family: var(--font-secondary); font-weight: 400; font-size: 1.6rem; line-height: 1.15; letter-spacing: .04em; text-transform: uppercase; color: #fff; }
  .pv-ask { background: none; border: 1px solid var(--pra-border); color: var(--pra-dim); border-radius: 999px; padding: 4px 10px; font: inherit; font-size: .7rem; cursor: pointer; white-space: nowrap; }
  .pv-ask:hover { color: var(--pra-blue); border-color: var(--pra-blue); }
  .pv-text { font-size: .93rem; font-weight: 400; line-height: 1.6; color: #e9e9ee; }
  .pv-text p { margin: 0 0 10px; }
  .pv-text p:last-child { margin-bottom: 0; }
  .pv-text .pv-label { display: block; margin: 0 0 4px; color: var(--pra-blue); }
  .pv-text ul { margin: 0; padding-left: 0; list-style: none; }
  .pv-text li { position: relative; padding-left: 18px; margin: 3px 0; }
  .pv-text li::before { content: ''; position: absolute; left: 3px; top: .62em; width: 6px; height: 6px; border-radius: 50%; background: ${NEON}; }
  /* DIAGNOSIS: faults to check, each with a glowing red X (Lee, 2026-11-17) */
  .pv-text ul.pv-x li { padding-left: 24px; }
  .pv-text ul.pv-x li::before { content: '✕'; left: 0; top: 0; width: auto; height: auto; border-radius: 0; background: none; color: #ff3b3b; font-weight: 900; font-size: 1.05em; line-height: inherit; text-shadow: 0 0 6px rgba(255,40,40,.95), 0 0 14px rgba(255,40,40,.6); }
  .pv-bump-move .pv-label { display: block; margin: 10px 0 3px; }
  .pv-bump-move ul.pv-x { margin: 0; padding-left: 0; list-style: none; }
  .pv-bump-move ul.pv-x li { position: relative; padding-left: 24px; margin: 3px 0; font-size: .84rem; color: #d6d6dc; }
  .pv-bump-move ul.pv-x li::before { content: '✕'; position: absolute; left: 0; top: 0; color: #ff3b3b; font-weight: 900; text-shadow: 0 0 6px rgba(255,40,40,.95), 0 0 14px rgba(255,40,40,.6); }
  .pv-bump-move .pv-bump-imgwrap + .pv-bump-imgwrap { margin-top: 10px; }
  .pv-text-title { font-weight: 700; font-size: 1rem; margin-bottom: 6px; color: #fff; }
  .pv-yt { position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; background: #000; }
  .pv-yt-thumb { width: 100%; display: block; border-radius: 10px; }
  .pv-yt-title { font-weight: 700; font-size: 1.02rem; margin: 12px 0 4px; }
  /* Agitate + solve sit in the blue box; the button is our .pra-btn style: solid #009bff, white text (Lee, 2026-12-22). */
  .pv-cta { border: 1.5px solid ${NEON}; border-radius: 14px; padding: 16px 16px 18px; background: linear-gradient(180deg, rgba(0,155,255,0.10), rgba(0,155,255,0.03)); box-shadow: 0 0 22px rgba(0,155,255,0.12); }
  .pv-cta p { margin: 0 0 10px; font-size: .92rem; line-height: 1.55; font-weight: 500; color: #fff; }
  .pv-cta p.pv-cta-solve { color: ${NEON}; font-weight: 700; }
  .pv-cta-btn { display: inline-flex; align-items: center; gap: 8px; margin-top: 4px; padding: 11px 20px; border-radius: 10px; border: 0; background: ${NEON}; color: #fff; text-decoration: none; font-family: var(--font-primary); font-weight: 700; font-size: .85rem; letter-spacing: .03em; transition: box-shadow .18s, transform .12s; }
  .pv-cta-btn:hover { box-shadow: 0 0 18px var(--pra-blue-glow, rgba(0,155,255,0.55)); transform: translateY(-1px); }
  .pv-cta-btn[data-call-open] { cursor: pointer; }
  .pv-cta-arrow { display: inline-block; transition: transform .25s ease; }
  .pv-cta-btn[aria-expanded="true"] .pv-cta-arrow { transform: rotate(90deg); }
  .pv-cta-btn[aria-expanded="true"] { background: transparent; box-shadow: 0 0 0 2px ${NEON}, 0 0 16px rgba(0,155,255,.5); }
  /* The call page's content, opened under its button: same width as every video and picture in the lesson. */
  .pv-call { display: flex; flex-direction: column; gap: 14px; margin-top: 14px; animation: pv-call-in .25s ease; }
  .pv-call[hidden] { display: none; }
  @keyframes pv-call-in { from { opacity: 0; transform: translateY(-8px); } }
  @media (prefers-reduced-motion: reduce) { .pv-call { animation: none; } .pv-cta-arrow { transition: none; } }
  .pv-call-h { font-family: var(--font-primary); font-weight: 800; font-size: 1.35rem; line-height: 1.25; text-align: center; color: #fff; margin-top: 14px; }
  .pv-call-h span { color: ${NEON}; }
  .pv-call > .pv-text { text-align: center; }
  .pv-call-label { text-align: center; color: ${NEON}; }
  .pv-call-cap { font-weight: 700; font-size: .95rem; line-height: 1.45; color: #fff; margin-top: 10px; }
  .pv-call-img { display: block; width: 100%; height: auto; border-radius: 12px; background: #000; }
  .pv-call[data-call-day] { margin-top: 0; }
  .pv-call[data-call-day] > .pv-call-h:first-child { margin-top: 0; }
  .pv-call-cal { text-align: center; }
  .pv-call-cal iframe { display: block; width: 100%; height: 700px; border: 0; border-radius: 12px; }
  .pv-call-wait { opacity: .6; cursor: default; }
  .pv-call-wait:hover { box-shadow: none; transform: none; }
  .pv-levels { position: relative; margin: 4px 0 2px; padding-left: 26px; }
  .pv-levels::before { content: ''; position: absolute; left: 9px; top: 10px; bottom: 18px; width: 2px; background: linear-gradient(var(--pra-border), ${NEON}); }
  .pv-levels-title { margin: 0 0 8px -26px; }
  .pv-lv { position: relative; display: flex; align-items: center; gap: 12px; height: 38px; }
  .pv-lv::before { content: ''; position: absolute; left: -22px; width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--pra-border); background: var(--pra-panel); }
  .pv-lv-n { font-family: var(--font-secondary); font-size: .68rem; letter-spacing: .14em; color: var(--pra-dim); width: 62px; flex-shrink: 0; }
  .pv-lv-move { flex: 1; color: transparent; text-shadow: 0 0 7px rgba(255,255,255,.55); user-select: none; font-weight: 700; white-space: nowrap; overflow: hidden; }
  .pv-lv .pv-lock-ico { width: 18px; height: 18px; }
  .pv-lv-locked { position: relative; }
  .pv-lv-lockover { position: absolute; inset: 0 0 0 -26px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center; pointer-events: none; }
  .pv-lv-lockover .pv-chest-ico { width: 96px; height: 96px; flex-shrink: 0; color: #fff; filter: drop-shadow(0 0 14px rgba(0,0,0,.9)) drop-shadow(0 0 22px rgba(0,155,255,.35)); }
  .pv-lv-locktext { max-width: min(380px, 100%); text-wrap: balance; font-family: var(--font-secondary); font-size: .86rem; letter-spacing: .02em; text-transform: none; color: ${NEON}; font-weight: 700; line-height: 1.45; text-shadow: 0 0 10px rgba(0,0,0,.95); }
  @media (max-width: 700px) { .pv-lv-lockover { left: 66px; } } /* clear of the LEVEL labels */
  .pv-lv-top { padding-top: 6px; }
  .pv-lv-top::before { top: 12px; border-color: ${NEON}; background: ${NEON}; }
  .pv-lv-top .pv-lv-n { color: ${NEON}; }
  .pv-lv-top .pv-lv-name { font-weight: 800; color: #fff; margin: 0 0 8px; }
  .pv-bonus-block .pv-num { border-color: rgba(0,155,255,0.45); }
  .pv-bonus-block .pv-num small { color: ${NEON}; }
  /* The Body Mastery Call card pulses blue until it's opened, then stays lit (Lee, 2026-12-27). */
  @keyframes pv-call-glow { from { box-shadow: 0 0 0 1px rgba(0,155,255,.45), 0 0 8px rgba(0,155,255,.2); } to { box-shadow: 0 0 0 1.5px ${NEON}, 0 0 26px 3px rgba(0,155,255,.6); } }
  .pv-call-block { border-color: ${NEON}; animation: pv-call-glow 1.3s ease-in-out infinite alternate; }
  .pv-call-block[open] { animation: none; box-shadow: 0 0 0 1px ${NEON}, 0 0 18px rgba(0,155,255,.35); }
  .pv-group { background: rgba(255,255,255,.025); }
  .pv-body > .pv-group { margin: 0 -6px; }
  .pv-words p, .pv-words li, .pv-goal div, .pv-head-title div { white-space: normal; }
  .pv-locked { display: flex; align-items: center; gap: 14px; padding: 16px; border-radius: 16px; border: 1px dashed var(--pra-border); background: rgba(255,255,255,0.015); }
  .pv-locked .pv-num { opacity: .7; }
  .pv-lock-ico { width: 22px; height: 22px; flex-shrink: 0; color: var(--pra-dim); }
  .pv-locked-title { font-weight: 700; color: #bdbdc6; }
  .pv-countdown { font-family: var(--font-secondary); font-size: .78rem; letter-spacing: .06em; color: var(--pra-blue); margin-top: 3px; }
  .pv-side { display: flex; flex-direction: column; gap: 10px; }
  .pv-side-title { padding: 0 2px; }
  .pv-bump .pv-head { padding: 12px 14px; }
  .pv-addons { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; padding-top: 18px; border-top: 2px solid ${NEON}; }
  .pv-addons-title { font-family: var(--font-secondary); font-size: .8rem; letter-spacing: .22em; text-transform: uppercase; color: ${NEON}; text-align: center; }
  .pv-bump { border: 1px solid rgba(0,155,255,0.45); border-left: 4px solid ${NEON}; }
  .pv-addon-chip { display: inline-block; padding: 2px 8px; border-radius: 999px; background: ${NEON}; color: #fff; font-family: var(--font-secondary); font-size: .58rem; letter-spacing: .14em; font-weight: 700; }
  .pv-bump-intro { font-size: .84rem; font-weight: 400; color: var(--pra-dim); line-height: 1.5; }
  .pv-bump-move { border-top: 1px solid var(--pra-border); padding-top: 12px; position: relative; }
  .pv-bump-media { position: relative; }
  .pv-bump-move p:empty, .pv-bump-intro:empty { display: none; }
  .pv-bump-move video { display: block; width: 100%; max-height: 240px; object-fit: contain; background: #000; border-radius: 10px; }
  .pv-bump-move h4 { margin: 10px 0 4px; font-size: .92rem; }
  .pv-bump-move p { margin: 0 0 4px; font-size: .84rem; font-weight: 400; line-height: 1.5; color: #d6d6dc; }
  .pv-bump-move p.why { color: var(--pra-dim); }
  .pv-bump-img { display: block; width: 100%; border-radius: 10px; margin-top: 8px; }
  .pv-empty { text-align: center; color: var(--pra-dim); padding: 40px 10px; font-size: .9rem; }
  /* Interval timer */
  .pv-timer { border: 1px solid var(--pra-border); border-radius: 16px; padding: 14px 14px 16px; background: radial-gradient(circle at 50% 40%, rgba(255,255,255,0.035), transparent 70%); text-align: center; }
  .pv-timer-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .pv-timer-spec { font-size: .74rem; color: var(--pra-dim); font-weight: 600; }
  .pv-timer-ring { position: relative; width: min(250px, 72vw); aspect-ratio: 1; margin: 12px auto 10px; }
  .pv-timer-ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
  .pv-timer-ring circle { fill: none; stroke-width: 7; }
  .pv-timer-ring .bg { stroke: var(--pra-border); }
  .pv-timer-ring .fg { stroke: #fff; stroke-linecap: round; transition: stroke .3s; }
  .pv-timer[data-phase="work"] .fg { stroke: ${NEON}; filter: drop-shadow(0 0 6px rgba(0,155,255,0.55)); }
  .pv-timer[data-phase="rest"] .fg { stroke: var(--pra-blue); filter: drop-shadow(0 0 6px var(--pra-blue-glow)); }
  .pv-timer-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .pv-timer-phase { font-family: var(--font-secondary); font-size: .8rem; letter-spacing: .26em; color: var(--pra-dim); }
  .pv-timer[data-phase="work"] .pv-timer-phase { color: ${NEON}; }
  .pv-timer[data-phase="rest"] .pv-timer-phase { color: var(--pra-blue); }
  .pv-timer-clock { font-family: var(--font-secondary); font-size: clamp(3rem, 15cqi, 4.2rem); line-height: 1.05; color: #fff; font-variant-numeric: tabular-nums; }
  .pv-timer-round { font-size: .76rem; color: var(--pra-dim); font-weight: 700; letter-spacing: .08em; }
  .pv-timer-controls { display: flex; justify-content: center; gap: 10px; }
  .pv-timer-controls button { min-width: 110px; }
  .pv-timer-done { font-size: .82rem; color: var(--pra-dim); margin-top: 8px; min-height: 1.2em; }
  /* Floating timer (Lee, 2026-11-17): just a 60-second circle with play, reset and sound icons. No box. Draggable. */
  .pv-ftimer { position: fixed; right: 12px; bottom: 90px; z-index: 900; width: 76px; text-align: center; touch-action: none; user-select: none; cursor: grab; filter: drop-shadow(0 2px 6px rgba(0,0,0,.75)); }
  .pv-ftimer.dragging { cursor: grabbing; }
  .pv-ft-ring { position: relative; width: 64px; height: 64px; margin: 0 auto; border-radius: 50%; background: rgba(0,0,0,.35); }
  .pv-ft-ring svg { width: 100%; height: 100%; transform: rotate(-90deg); display: block; }
  .pv-ft-ring circle { fill: none; stroke-width: 6; }
  .pv-ft-ring .bg { stroke: rgba(255,255,255,.22); }
  .pv-ft-ring .fg { stroke: ${NEON}; stroke-linecap: round; }
  .pv-ft-clock { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-family: var(--font-secondary); font-size: 1rem; color: #fff; font-variant-numeric: tabular-nums; pointer-events: none; }
  .pv-ft-icons { display: flex; justify-content: center; gap: 4px; margin-top: 4px; }
  .pv-ft-icons button { width: 22px; height: 22px; padding: 0; border: 0; background: none; color: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
  .pv-ft-icons button svg { width: 18px; height: 18px; }
  .pv-ft-icons button[data-ft="play"] svg { width: 20px; height: 20px; color: ${NEON}; }
  .pv-ft-icons button[data-ft="sound"].off { opacity: .55; }
  /* Compact versions inside the coach Flow canvas */
  .pv-compact { font-size: .8rem; line-height: 1.45; color: #d6d6dc; }
  .pv-compact b { color: #fff; }
  .pv-compact-cta { border-left: 3px solid ${NEON}; padding-left: 8px; }
  .pv-feature { margin: 0 0 14px; }
  .pv-feature .pv-step { margin: 0; }
  .pv-section-badge { text-align: center; font-family: var(--font-secondary); font-size: 1.1rem; color: ${NEON}; padding: 6px 0; letter-spacing: .08em; text-transform: uppercase; }`;
  // Glow and pulse on scrolls, taps and accordions: pra-hits.js, shared with the website funnels.
  const HITS_SRC = document.currentScript && document.currentScript.src.replace(/program-view\.js.*$/, 'pra-hits.js');
  if (HITS_SRC && !window.PRAHits && !document.getElementById('pra-hits-js')) {
    const h = document.createElement('script'); h.id = 'pra-hits-js'; h.src = HITS_SRC; document.head.appendChild(h);
  }
  function injectCss() {
    if (document.getElementById('pv-css')) return;
    const st = document.createElement('style');
    st.id = 'pv-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  // "23h 12m" style countdown.
  function fmtCountdown(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${pad2(sec)}s`;
    return `${sec}s`;
  }
  function fmtWhen(iso) {
    try { return new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return iso; }
  }
  function lockedText(template, iso, now) {
    return String(template || 'Unlocks in {time}').replace(/\{time\}/g, fmtCountdown(Date.parse(iso) - now));
  }
  function ctaHref(step, settings, dayNumber) {
    const base = (settings && settings.ctaUrl) || step.url || '';
    if (!base) return '';
    try {
      const u = new URL(base, location.href);
      u.searchParams.set('src', step.srcTag || ('program-day' + (dayNumber || '')));
      return u.toString();
    } catch { return base; }
  }

  // Plain text with light structure: a short ALL-CAPS line opens a labeled
  // paragraph, "• " / "- " lines become a bullet list.
  // In the app chat-header.js does the links; the website pages don't load it, so
  // [Label](https://...) and plain https:// addresses become links here.
  const LINK_RE = /\[([^\]\n]{1,60})\]\((https?:\/\/[^\s)<]+)\)|(https?:\/\/(?:(?!&quot;|&#39;)[^\s<])*(?!&quot;|&#39;)[^\s<.,!?;:)\]])/g;
  const link = (h) => (window.PRALinkify ? window.PRALinkify(h) : String(h || '').replace(LINK_RE, (m, label, u, plain) => `<a href="${u || plain}" target="_blank" rel="noopener noreferrer" class="bubble-link">${label || plain}</a>`));
  function textHtml(content, title) {
    const paras = String(content || '').replace(/\r/g, '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
    const out = paras.map(p => {
      const lines = p.split('\n');
      let label = '';
      if (lines.length > 1 && lines[0].length <= 40 && /^[A-Z0-9][A-Z0-9 '&+\-–—:,.()/!?]*$/.test(lines[0])) label = lines.shift();
      const bullets = lines.every(l => /^\s*[•\-]\s+/.test(l));
      const xs = lines.every(l => /^\s*✕\s*/.test(l));
      const body = xs
        ? '<ul class="pv-x">' + lines.map(l => `<li>${link(esc(l.replace(/^\s*✕\s*/, '')))}</li>`).join('') + '</ul>'
        : bullets
        ? '<ul>' + lines.map(l => `<li>${link(esc(l.replace(/^\s*[•\-]\s+/, '')))}</li>`).join('') + '</ul>'
        : `<p>${lines.map(l => link(esc(l))).join('<br>')}</p>`;
      return (label ? `<span class="pv-label">${esc(label)}</span>` : '') + body;
    }).join('');
    return `<div class="pv-text">${title ? `<div class="pv-text-title">${esc(title)}</div>` : ''}${out}</div>`;
  }
  const textInner = (content) => textHtml(content).replace(/^<div class="pv-text">|<\/div>$/g, '');
  // A text step: its title line and its words, plain or styled.
  function textStepHtml(s) {
    const p = 's|' + s.id + '|';
    const title = s.title || (s.rich && s.rich.title) ? `<div class="pv-text-title"${ed(p + 'title', 'Title')}>${rich(s, 'title', esc(s.title))}</div>` : '';
    return `<div class="pv-text">${title}<div class="pv-words"${ed(p + 'content', 'Write here', true)}>${rich(s, 'content', textInner(s.content))}</div></div>`;
  }

  function timerHtml(s) {
    const rounds = Math.max(1, Number(s.rounds) || 1), work = Math.max(1, Number(s.workSeconds) || 60), rest = Math.max(0, Number(s.restSeconds) || 0);
    const total = rounds * work + (rounds - 1) * rest;
    const spec = `${rounds} × ${work}s${rest ? ` · ${rest}s rest` : ''} · ~${Math.round(total / 60)} min`;
    return `<div class="pv-timer" data-pv-timer data-rounds="${rounds}" data-work="${work}" data-rest="${rest}" data-phase="ready">
      <div class="pv-timer-top"><span class="pv-label"${ed('p||labels.timer')}>${labelHtml('timer', 'Interval Timer')}</span><span class="pv-timer-spec">${esc(spec)}</span></div>
      <div class="pv-timer-ring"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="54"/><circle class="fg" cx="60" cy="60" r="54" stroke-dasharray="339.29" stroke-dashoffset="0"/></svg>
        <div class="pv-timer-center"><div class="pv-timer-phase">READY</div><div class="pv-timer-clock">${Math.floor(work / 60)}:${pad2(work % 60)}</div><div class="pv-timer-round">ROUND 1 / ${rounds}</div></div></div>
      <div class="pv-timer-controls"><button type="button" class="pra-btn" data-act="toggle">Start</button><button type="button" class="pra-btn pra-btn-ghost" data-act="reset">Reset</button></div>
      <div class="pv-timer-done"></div>
    </div>`;
  }

  // "Get the app" buttons (Programs Editor > App buttons). Web only: inside
  // the iPhone/Android app they already have it.
  function appButtonsHtml(ab) {
    if (!ab || ab.enabled === false) return '';
    if (/[?&]app=1(&|$)/.test(location.search)) return ''; // the website page shown inside the app (access.html)
    try { if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return ''; } catch {}
    const ICONS = {
      ios: '<svg viewBox="0 0 24 24" fill="none"><rect x="7" y="2.5" width="10" height="19" rx="2.4" stroke="currentColor" stroke-width="1.6"/><path d="M10.5 18.5h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
      android: '<svg viewBox="0 0 24 24" fill="none"><rect x="6" y="9" width="12" height="10" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M8.5 9a3.5 3.5 0 0 1 7 0M9 5.5 7.8 4M15 5.5l1.2-1.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
      desktop: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4.5" width="18" height="12" rx="1.8" stroke="currentColor" stroke-width="1.6"/><path d="M9 20h6M12 16.5V20" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    };
    const btns = [['ios', ab.iosLabel, ab.iosUrl], ['android', ab.androidLabel, ab.androidUrl]]
      .filter(([, , url]) => url)
      .map(([k, label, url]) => (EDIT ? `<span class="pv-app-btn">${ICONS[k]}<span${ed('p||appButtons.' + k + 'Label')}>${rich({ rich: LABELS_RICH }, 'appButtons.' + k + 'Label', esc(label || k))}</span></span>` : `<a class="pv-app-btn" href="${esc(url)}" target="_blank" rel="noopener">${ICONS[k]}<span>${rich({ rich: LABELS_RICH }, 'appButtons.' + k + 'Label', esc(label || k))}</span></a>`)).join('');
    if (!btns) return '';
    return `<div class="pv-app"><div class="pv-label"${ed('p||appButtons.heading')}>${rich({ rich: LABELS_RICH }, 'appButtons.heading', esc(ab.heading || 'Get the app'))}</div><div class="pv-app-row">${btns}</div></div>`;
  }
  // Every YouTube step is our own player (pra-video.js). The top one shows its first 5 seconds
  // as a silent loop, the rest their regular thumbnail; a tap plays with sound (Lee 2026-12-18).
  function youtubeHtml(s, compact) {
    const id = encodeURIComponent(s.youtubeId || '');
    if (compact) return `<div class="step-type">YouTube</div><img class="pv-yt-thumb" src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt=""/><div class="pv-compact" style="margin-top:6px"><b>${esc(s.title || '')}</b></div>`;
    return `<div class="pv-yt" data-yt="${id}"></div>
      ${s.title || EDIT ? `<div class="pv-yt-title"${ed('s|' + s.id + '|title', 'Video title')}>${rich(s, 'title', esc(s.title || ''))}</div>` : ''}${s.intro || EDIT ? `<div class="pv-text"><p${ed('s|' + s.id + '|intro', 'Text under the video')}>${rich(s, 'intro', esc(s.intro || ''))}</p></div>` : ''}`;
  }

  function ctaHtml(s, settings, dayNumber, compact) {
    const href = ctaHref(s, settings, dayNumber);
    if (compact) return `<div class="step-type">Button</div><div class="pv-compact pv-compact-cta">${esc(s.agitate || s.problem || '')}<br><b>${esc(s.buttonText || 'Book your free Fast Track Call')} →</b></div>`;
    const p = s._path || 's|' + s.id + '|', words = rich(s, 'buttonText', esc(s.buttonText || 'Book your free Fast Track Call'));
    return `<div class="pv-cta">
      ${s.agitate || EDIT ? `<p${ed(p + 'agitate', 'First line')}>${rich(s, 'agitate', esc(s.agitate || ''))}</p>` : ''}${s.solve || EDIT ? `<p class="pv-cta-solve"${ed(p + 'solve', 'Second line')}>${rich(s, 'solve', esc(s.solve || ''))}</p>` : ''}
      ${EDIT ? `<span class="pv-cta-btn"><span${ed(p + 'buttonText', 'Button')}>${words}</span> <span aria-hidden="true">→</span></span>` : !href ? '' : callPath(href)
        ? `<button type="button" class="pv-cta-btn" data-call-open="${esc(callPath(href))}" aria-expanded="false">${words} <span class="pv-cta-arrow" aria-hidden="true">→</span></button>`
        : `<a class="pv-cta-btn" href="${esc(href)}" target="_blank" rel="noopener">${words} <span aria-hidden="true">→</span></a>`}
    </div>`;
  }

  // ── "Book My ..." opens the website's call page right here (Lee, 2026-12-27) ──
  // A button that links to one of our Framer call / booking pages opens that
  // page's content under it, full width, in the protocol's own look. The server
  // reads the live page (framer_call_page.js), so a Framer edit shows here.
  function callPath(href) {
    try {
      const u = new URL(href, location.href), path = u.pathname.replace(/\/+$/, '').toLowerCase();
      return /(^|\.)pacificrimathletics\.com$/.test(u.hostname) && /^\/[a-z0-9-]+-(call|booking)$/.test(path) ? path : '';
    } catch { return ''; }
  }
  const callUrl = (path) => new URL('/api/chat/call-page?path=' + encodeURIComponent(path), self || location.href).href;
  function callBlockHtml(b, i, path) {
    const lines = (t) => esc(t).replace(/\n/g, '<br>');
    if (b.t === 'h') { const L = String(b.text).split('\n'); return `<div class="pv-call-h">${L.map((x, k) => (k && k === L.length - 1 ? `<span>${esc(x)}</span>` : esc(x))).join('<br>')}</div>`; }
    if (b.t === 'label') return `<div class="pv-label pv-call-label">${lines(b.text)}</div>`;
    if (b.t === 'cap') return `<div class="pv-call-cap">${lines(b.text)}</div>`;
    if (b.t === 'p') return `<div class="pv-text"><p>${lines(b.text)}</p></div>`;
    if (b.t === 'yt') return `<div class="pv-yt" data-call-yt="${esc(b.id)}"></div>`;
    if (b.t === 'img') return `<img class="pv-call-img" loading="lazy" src="${esc(b.src)}"${b.w && b.h ? ` width="${Number(b.w)}" height="${Number(b.h)}"` : ''} alt="${esc(b.alt || '')}"/>`;
    if (b.t === 'cal') return `<div class="pv-call-cal" data-url="${esc(b.url)}" data-seconds="${Number(b.seconds) || 0}" data-path="${esc(path)}">${b.seconds ? `<button type="button" class="pv-cta-btn pv-call-wait" disabled>${esc(b.wait || 'Next Step Loads After Video')}</button>` : ''}</div>`;
    return '';
  }
  // Same rule as the page: the calendar shows once the video's length has passed.
  function mountCalendar(box) {
    const secs = Number(box.dataset.seconds) || 0, key = 'pra_cal_' + box.dataset.path;
    let start = Date.now();
    if (secs) try { const was = Number(localStorage.getItem(key)); if (was > 0 && was <= start) start = was; else localStorage.setItem(key, String(start)); } catch {}
    const show = () => {
      if (!box.isConnected) return;
      const vid = /(?:^|; )crm_vid=([^;]*)/.exec(document.cookie);
      const f = document.createElement('iframe');
      f.title = 'Pick your time';
      f.src = box.dataset.url + (vid ? (box.dataset.url.includes('?') ? '&' : '?') + 'vid=' + vid[1] : '');
      window.addEventListener('message', function on(e) {
        if (!f.isConnected) return window.removeEventListener('message', on);
        if (e.source === f.contentWindow && e.data && e.data.type === 'bk-resize' && e.data.height) f.style.height = (Number(e.data.height) + 30) + 'px';
      });
      box.replaceChildren(f);
      // The booking page keeps an empty margin around its card (24px, or 2px once it is
      // 640px or narrower); hang that outside so the card lines up with the videos.
      const fit = () => { const w = box.clientWidth, m = w + 48 > 640 ? 24 : 2; if (w) { f.style.width = (w + 2 * m) + 'px'; f.style.margin = `-${m}px`; } };
      fit();
      if ('ResizeObserver' in window) new ResizeObserver(fit).observe(box);
    };
    const left = secs * 1000 - (Date.now() - start);
    if (left > 0) setTimeout(show, left); else show();
  }
  async function fillCall(panel, path) {
    if (panel.dataset.loading) return;
    panel.dataset.loading = '1';
    panel.innerHTML = '<div class="pv-text pv-call-note">Loading…</div>';
    try {
      const r = await fetch(callUrl(path));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const page = await r.json();
      if (!panel.isConnected) return;
      panel.innerHTML = page.blocks.map((b, i) => callBlockHtml(b, i, path)).join('');
      panel.dataset.ready = '1';
      panel.querySelectorAll('.pv-call-cal').forEach(mountCalendar);
      const boxes = [...panel.querySelectorAll('[data-call-yt]')];
      await loadPlayer();
      panel._players = boxes.map((b, i) => PRAVideo.mount(b, b.dataset.callYt, { preview: i === 0, hero: false }));
      if (panel.hidden) panel._players.forEach(v => v.pause());
    } catch (e) {
      if (panel.dataset.ready) return;
      panel.innerHTML = `<div class="pv-text pv-call-note">This didn't load. <a class="bubble-link" href="https://www.pacificrimathletics.com${esc(path)}" target="_blank" rel="noopener">Open the page</a></div>`;
    } finally { delete panel.dataset.loading; }
  }
  function toggleCall(btn, open) {
    const box = btn.closest('.pv-cta');
    let panel = box.nextElementSibling;
    if (!panel || !panel.classList.contains('pv-call')) {
      panel = document.createElement('div');
      panel.className = 'pv-call'; panel.hidden = true;
      box.after(panel);
    }
    btn.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
    if (open && !panel.dataset.ready) fillCall(panel, btn.dataset.callOpen);
    if (!open) (panel._players || []).forEach(v => { try { v.pause(); } catch {} });
  }
  // The bonus call card (only a video, text and the call button) IS the call page:
  // opening it shows that page's content, no second video and no button (Lee, 2026-12-27).
  function callDayPath(d, settings) {
    if (!d.bonus || !d.steps.length || !d.steps.every(s => ['youtube', 'text', 'cta'].includes(s.type))) return '';
    const c = d.steps.find(s => s.type === 'cta');
    return c ? callPath(ctaHref(c, settings, d.dayNumber)) : '';
  }
  document.addEventListener('toggle', (e) => {
    const panel = e.target.matches && e.target.matches('details.pv-block') && e.target.querySelector('[data-call-day]');
    if (!panel) return;
    if (e.target.open) { if (!panel.dataset.ready) fillCall(panel, panel.dataset.callDay); }
    else (panel._players || []).forEach(v => { try { v.pause(); } catch {} });
  }, true);
  document.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('[data-call-open]');
    if (btn) toggleCall(btn, btn.getAttribute('aria-expanded') !== 'true');
  });

  // Shared with training-protocol.html's renderStepContent for the step
  // types it doesn't know (compact = the coach Flow canvas card).
  function stepHtml(s, opts = {}) {
    injectCss(); // the Flow canvas uses these cards before any program view renders
    const compact = !!opts.compact;
    if (s.type === 'timer') {
      if (compact) return `<div class="step-type">Timer</div><div class="pv-compact"><b>${Number(s.rounds) || 1} rounds</b> · ${Number(s.workSeconds) || 0}s work / ${Number(s.restSeconds) || 0}s rest</div>`;
      return timerHtml(s);
    }
    if (s.type === 'cta') return ctaHtml(s, opts.settings, opts.dayNumber, compact);
    if (s.type === 'youtube') return youtubeHtml(s, compact);
    if (s.type === 'group') return `<div class="pv-section-badge">${esc([s.numLabel, s.num].filter(Boolean).join(' '))}<br>${esc(s.title || 'Accordion')}</div>`;
    if (s.type === 'section') return `<div class="pv-section-badge">${esc(s.title || s.content || 'Section')}</div>`;
    if (s.type === 'levels') {
      if (compact) return `<div class="step-type">Levels</div><div class="pv-compact">${esc(s.title || 'Path')}<br><b>Levels 1-${levelCount(s)} locked · Level ${levelCount(s) + 1}: ${esc(s.finalName || '')}</b></div>`;
      return levelsHtml(s);
    }
    return '';
  }
  // The path to the pinnacle move (Lee, 2026-12-15): Levels 1-9 locked (blurred
  // move name + padlock, about half a page), then the top level with its video.
  const BLUR_MOVES = ['Hollow Body Hold', 'Tuck Balance', 'Straddle Shift', 'Pike Lean Press', 'Negative Press', 'Half Lever', 'Wall Shoulder Press', 'Bent Arm Balance', 'Straddle Lean'];
  function levelCount(s) { return Math.max(1, Math.min(12, Number(s.lockedCount) || 9)); }
  const LOCK_TEXT = "And to get to even higher Levels of Strength &amp; Skill, 1&nbsp;on&nbsp;1 customized Coaching is recommended for 1.&nbsp;your safety and 2.&nbsp;to Fast Track your progress to heights you didn't realize were possible.  Like the example here.";
  function levelsHtml(s) {
    const n = levelCount(s), p = s._path || 's|' + s.id + '|', names = s.levelNames || [], nums = s.levelLabels || [];
    // One big treasure chest over every blurred level (Lee, 2026-12-28; was a
    // padlock), his words with his capitalization. All of it is editable.
    const num = (i) => `<span class="pv-lv-n"${ed(p + 'levelLabels.' + i)}>${rich(s, 'levelLabels.' + i, esc(nums[i] || 'LEVEL ' + (i + 1)))}</span>`;
    const rows = `<div class="pv-lv-locked">${Array.from({ length: n }, (_, i) => `<div class="pv-lv">${num(i)}<span class="pv-lv-move"${EDIT ? '' : ' aria-hidden="true"'}${ed(p + 'levelNames.' + i, 'Move name')}>${rich(s, 'levelNames.' + i, esc(names[i] || BLUR_MOVES[i % BLUR_MOVES.length]))}</span></div>`).join('')}<div class="pv-lv-lockover">${CHEST_SVG}<div class="pv-lv-locktext"${ed(p + 'lockText', 'Text under the chest')}>${rich(s, 'lockText', s.lockText ? esc(s.lockText) : LOCK_TEXT)}</div></div></div>`;
    const vid = s.driveFileId ? `<video data-src="${mediaUrl(s.driveFileId)}#t=0.5" controls loop autoplay muted preload="metadata" playsinline></video>` : '';
    const top = `<div class="pv-lv-top"><div class="pv-lv">${num(n)}</div><div class="pv-lv-name"${ed(p + 'finalName', 'Pinnacle move')}>${rich(s, 'finalName', esc(s.finalName || ''))}</div>${EDIT ? `<div class="pv-lv-video">${tools('levels', s)}${vid}</div>` : vid}</div>`;
    return `<div class="pv-levels">${s.title || EDIT ? `<div class="pv-label pv-levels-title"${ed(p + 'title', 'The path to…')}>${rich(s, 'title', esc(s.title || ''))}</div>` : ''}${tools('levelcount', s)}${rows}${top}</div>`;
  }

  function programStepHtml(s, ctx) {
    const askBtn = ctx.canAsk && (s.type === 'video' || s.type === 'image') ? `<button type="button" class="pv-ask" data-ask="${esc(s.id)}">Ask a question</button>` : '';
    const at = ` data-step-id="${esc(s.id)}"${key('s:' + s.id)}`, tb = tools('step', s);
    if (s.type === 'video') {
      const label = s.moveLabel || s.name || '';
      return `<div class="pv-step"${at}>${tb}${label || askBtn || EDIT ? `<div class="pv-step-label${s.bigLabel ? ' pv-step-title' : ''}"><span class="${s.bigLabel ? 'pv-big-title' : 'pv-label'}"${ed('s|' + s.id + '|moveLabel', 'Move name')}>${rich(s, 'moveLabel', esc(label))}</span>${askBtn}</div>` : ''}
        ${s.sound ? `<video data-sound data-src="${mediaUrl(s.driveFileId)}#t=0.5" controls preload="metadata" playsinline></video>` : `<video data-src="${mediaUrl(s.driveFileId)}#t=0.5" controls loop autoplay muted preload="metadata" playsinline></video>`}</div>`;
    }
    if (s.type === 'image') {
      return `<div class="pv-step"${at}>${tb}${askBtn ? `<div class="pv-step-label"><span></span>${askBtn}</div>` : ''}<img loading="lazy" src="${mediaUrl(s.driveFileId)}" alt="${esc(s.alt || s.caption || '')}"/></div>`;
    }
    // A move's name as a big centered title (step.heading, Holiday Training -- Lee, 2026-12-22).
    if (s.type === 'text' && s.heading) return `<div class="pv-step ${s.heading === 'section' ? 'pv-section-title' : 'pv-move-title'}"${at}>${tb}<div${ed('s|' + s.id + '|content', 'Title')}>${rich(s, 'content', esc(s.content || ''))}</div></div>`;
    if (s.type === 'text') return `<div class="pv-step"${at}>${tb}${textStepHtml(s)}</div>`;
    if (['timer', 'cta', 'youtube', 'levels'].includes(s.type)) return `<div class="pv-step"${at}>${tb}${stepHtml(s, { settings: ctx.settings, dayNumber: ctx.dayNumber, autoplay: ctx.autoplay })}</div>`;
    return '';
  }
  // A card's steps. A "group" step is an accordion inside the card (Lee, 2026-12-31:
  // "Move 1".."Move 21", Bonus 2A..2D): what follows it, up to the next group, is inside it.
  function bodyHtml(steps, ctx) {
    let out = '', open = false;
    (steps || []).forEach(s => {
      if (s.type !== 'group') { out += programStepHtml(s, ctx); return; }
      if (open) out += '</div></details>';
      open = true;
      const p = 's|' + s.id + '|';
      out += `<details class="pv-block pv-group" data-step-id="${esc(s.id)}"${key('s:' + s.id)}><summary class="pv-head"><div class="pv-num"><b${ed(p + 'num', '#')}>${rich(s, 'num', esc(s.num || ''))}</b><small${ed(p + 'numLabel', 'LABEL')}>${rich(s, 'numLabel', esc(s.numLabel || ''))}</small></div><div class="pv-head-text"><div class="pv-head-title"${ed(p + 'title', 'Title')}>${rich(s, 'title', esc(s.title || ''))}</div>${s.category || EDIT ? `<div class="pv-chips"><span class="pv-chip"${ed(p + 'category', 'Tag')}>${rich(s, 'category', esc(s.category || ''))}</span></div>` : ''}</div><span class="pv-caret">▾</span></summary>${tools('group', s)}<div class="pv-body">`;
    });
    return out + (open ? '</div></details>' : '');
  }

  function numBox(n, label = 'DAY', o, f = 'numLabel') {
    const p = o && o.id ? 's|' + o.id + '|' : '';
    return `<div class="pv-num"><b${p ? ed(p + 'num') : ''}>${rich(o, 'num', esc((o && o.num) || pad2(n)))}</b><small${p ? ed(p + f) : ''}>${rich(o, f, esc((o && o[f]) || label))}</small></div>`;
  }
  const LOCK_SVG = '<svg class="pv-lock-ico" viewBox="0 0 24 24" fill="none"><rect x="5" y="10.5" width="14" height="10" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  const CHEST_SVG = '<svg class="pv-chest-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"><path d="M3 11V9.5A4.5 4.5 0 0 1 7.5 5h9A4.5 4.5 0 0 1 21 9.5V11"/><path d="M3 11h18v8.5H3z"/><path d="M6.5 5.1V11M17.5 5.1V11M6.5 11v8.5M17.5 11v8.5"/><rect x="10" y="9.4" width="4" height="4.6" rx=".8" fill="#0b0d10"/><path d="M12 11.3v1"/></svg>';
  const CHAT_SVG = '<svg viewBox="0 0 24 24" fill="none"><path d="M4 5.5h16v10H9l-5 4v-14Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';

  const every = (st) => `${st.waitAmount} ${Number(st.waitAmount) === 1 ? String(st.waitUnit).replace(/s$/, '') : st.waitUnit}`;
  function render(container, data, opts = {}) {
    EDIT = opts.edit || null; // render() draws in one go, so this can't leak into another view
    try { return draw(container, data, opts); } finally { EDIT = null; }
  }
  function draw(container, data, opts) {
    injectCss();
    if (!EDIT) stopTickers(container);
    const pr = data.program;
    LABELS = (pr.settings && pr.settings.labels) || {}; LABELS_RICH = (pr.settings && pr.settings.rich) || {};
    const chip = (o, f, text, ph) => `<span class="pv-chip"${ed('s|' + o.id + '|' + f, ph)}>${rich(o, f, esc(text))}</span>`;
    const staff = !!pr.staffView || !!opts.preview;
    const now = Date.now();
    const unlocked = pr.days.filter(d => d.unlocked && !d.bonus);
    const newest = unlocked.length ? unlocked[unlocked.length - 1].dayNumber : 0;
    const ctxBase = { settings: pr.settings, canAsk: !!opts.canAsk };
    // A daily routine (e.g. the Bodyweight Strength Protocol: 21 moves, all open
    // from Day 1) sets dayLabel "Move" and dayOrder "asc": cards read "Move 1..21"
    // in order, with no "Today" card. Dripped courses keep newest-first.
    const L = (pr.settings && pr.settings.dayLabel) || 'Day';
    // Any protocol with every day open reads Day 1 first (Lee, 2026-12-18).
    const asc = !!(pr.settings && (pr.settings.dayOrder === 'asc' || pr.settings.dripEnabled === false));

    const dayBlock = (d) => {
      if (!d.unlocked && !staff) {
        return `<div class="pv-locked">${numBox(d.dayNumber)}<div class="pv-head-text"><div class="pv-locked-title">${esc(d.title || L + ' ' + d.dayNumber)}</div>
          <div class="pv-countdown" data-unlocks="${esc(d.unlocksAt)}" data-template="${esc(pr.settings.lockedText)}">${esc(lockedText(pr.settings.lockedText, d.unlocksAt, now))}</div></div>${LOCK_SVG}</div>`;
      }
      const isToday = !staff && !asc && !d.bonus && d.dayNumber === newest;
      const chips = [d.category ? chip(d, 'category', d.category) : EDIT ? chip(d, 'category', '', 'Tag') : '',
        isToday ? '<span class="pv-chip today">Today</span>' : '',
        staff && !opts.preview ? (d.unlocked ? '<span class="pv-chip on">Unlocked</span>' : `<span class="pv-chip off">Opens ${esc(fmtWhen(d.unlocksAt))}</span>`) : ''].join('');
      const callDay = callDayPath(d, pr.settings);
      const body = callDay ? `<div class="pv-call" data-call-day="${esc(callDay)}"></div>` : bodyHtml(d.steps, { ...ctxBase, dayNumber: d.dayNumber });
      // One open panel, no accordion (settings.openPanel, e.g. Holiday Training -- Lee, 2026-12-22).
      if (pr.settings && pr.settings.openPanel) {
        return `<div class="pv-block pv-open-block" id="pv-day-${d.dayNumber}"${key('d:' + d.id)}><div class="pv-head"><div class="pv-head-text"><div class="pv-head-title"${ed('s|' + d.id + '|title')}>${rich(d, 'title', esc(d.title || L + ' ' + d.dayNumber))}</div><div class="pv-chips">${chips}</div></div></div>
        <div class="pv-body" data-day="${esc(d.dayNumber)}"${EDIT ? ` data-head="${esc(d.id)}"` : ''}>${body}${tools('add', d)}</div></div>`;
      }
      return `<details class="pv-block${isToday ? ' pv-today-block' : ''}${d.bonus ? ' pv-bonus-block' : ''}${callDay ? ' pv-call-block' : ''}" id="pv-day-${d.dayNumber}"${key('d:' + d.id)}>
        <summary class="pv-head">${d.bonus ? numBox(d.bonusIndex || 1, 'BONUS', d, 'chip') : numBox(d.dayNumber, 'DAY', d)}<div class="pv-head-text"><div class="pv-head-title"${ed('s|' + d.id + '|title')}>${rich(d, 'title', esc(d.title || L + ' ' + d.dayNumber))}</div><div class="pv-chips">${chips}</div></div><span class="pv-caret">▾</span></summary>
        ${tools('day', d)}<div class="pv-body" data-day="${esc(d.dayNumber)}"${EDIT ? ` data-head="${esc(d.id)}"` : ''}>${body}${callDay ? '' : tools('add', d)}</div></details>`;
    };
    // The Start video sits above every accordion, always visible (Lee, 2026-12-02):
    // the first section's first step when it is a video or YouTube step.
    const sections = (pr.sections || []).filter(s => s.steps.length);
    const lead = sections[0] && ['youtube', 'video'].includes(sections[0].steps[0].type) ? sections[0].steps[0] : null;
    const featureHtml = lead ? `<div class="pv-feature">${programStepHtml(lead, { ...ctxBase, dayNumber: 0, autoplay: true })}</div>` : '';
    const sectionBlock = (sec, i) => {
      const rest = i === 0 && lead ? sec.steps.slice(1) : sec.steps;
      if (!rest.length && !staff) return '';
      const body = bodyHtml(rest, { ...ctxBase, dayNumber: 0 }) + (sec.id ? tools('add', sec) : '');
      const secIdx = i;
      const startOpen = i === 0 && /^start here$/i.test(String(sec.title || 'Start here').trim());
      const own = !!sec.id;
      return `<details class="pv-block"${startOpen ? ' open' : ''}${key('sec:' + (sec.id || i))}><summary class="pv-head">${numBox(i + 1, 'START', own ? sec : null)}<div class="pv-head-text"><div class="pv-head-title"${own ? ed('s|' + sec.id + '|title') : ''}>${rich(sec, 'title', esc(sec.title || 'Start here'))}</div><div class="pv-chips">${own ? chip(sec, 'chip', sec.chip || 'Watch before Day 1') : `<span class="pv-chip">${esc(sec.chip || 'Watch before Day 1')}</span>`}</div></div><span class="pv-caret">▾</span></summary>
        <div class="pv-body" data-section="${secIdx}"${EDIT && own ? ` data-head="${esc(sec.id)}"` : ''}${i === 0 && lead ? ` data-lead="${esc(lead.id)}"` : ''}>${body}</div></details>`;
    };

    // Every card starts closed except Start here (Lee, 2026-12-28). All days open, or staff: Day 1 first.
    // Dripped courses: newest day on top, next locked day above it.
    // Bonus days sit under the program days, in template order, always open.
    const bonusDays = pr.days.filter(d => d.bonus).sort((a, b) => a.dayNumber - b.dayNumber).map((d, i) => ({ ...d, bonusIndex: i + 1 }));
    const days = staff || asc ? pr.days.filter(d => !d.bonus).slice().sort((a, b) => a.dayNumber - b.dayNumber) : pr.days.filter(d => !d.bonus).slice().sort((a, b) => b.dayNumber - a.dayNumber);
    const lockedFirst = staff ? [] : days.filter(d => !d.unlocked);
    const openDays = staff ? days : days.filter(d => d.unlocked);

    const pct = pr.totalDays ? Math.round((pr.unlockedCount / pr.totalDays) * 100) : 0;
    let note = '';
    if (EDIT) note = '';
    else if (opts.preview) {
      note = `Template preview: every day shown. Drip is <b>${pr.settings.dripEnabled ? 'on' : 'off'}</b>${pr.settings.dripEnabled ? `, a new day every ${esc(every(pr.settings))}` : ''}.`;
    } else if (pr.staffView) {
      const next = pr.days.find(d => !d.unlocked);
      note = `Coach view: you see every day. Drip is <b>${pr.settings.dripEnabled ? 'on' : 'off'}</b>${pr.settings.dripEnabled ? ` (a new day every ${esc(every(pr.settings))})` : ''}.
        Started ${pr.startedAt ? esc(fmtWhen(pr.startedAt)) : 'not yet'} · <b>Day ${pr.unlockedCount} of ${pr.totalDays}</b> unlocked for them${next ? ` · Day ${next.dayNumber} opens ${esc(fmtWhen(next.unlocksAt))}` : ''}.
        Add-ons owned: <b>${(data.ownedBumps || []).length ? esc(data.ownedBumps.join(', ')) : 'none'}</b>.`;
    }
    const bumps = pr.bumps || [];
    const side = bumps.length ? `<section class="pv-addons"><div class="pv-addons-title"${ed('p||labels.addons')}>${labelHtml('addons', staff ? 'Add-ons' : 'Your add-ons')}</div>
      ${bumps.map(b => `<details class="pv-block pv-bump" data-bump="${esc(b.key)}"${key('b:' + b.key)}><summary class="pv-head"><div class="pv-head-text"><div class="pv-head-title" data-bump-field="title"${ed('b|' + b.key + '|title')}>${rich(b, 'title', esc(b.title))}</div><div class="pv-chips"><span class="pv-addon-chip"${ed('p||labels.addonChip')}>${labelHtml('addonChip', 'ADD-ON')}</span></div>
        ${staff && !opts.preview ? `<div class="pv-chips"><span class="pv-chip ${b.owned ? 'on' : 'off'}">${b.owned ? 'Owned by student' : 'Not owned by student'}</span></div>` : ''}</div><span class="pv-caret">▾</span></summary>
        <div class="pv-body">${b.intro || staff ? `<div class="pv-bump-intro" data-bump-field="intro"${ed('b|' + b.key + '|intro', 'Add an intro', 'lines')}>${rich(b, 'intro', esc(b.intro || '').replace(/\n/g, '<br>'))}</div>` : ''}
        ${(b.moves || []).map((m, mi) => {
          const mp = 'm|' + b.key + '#' + mi + '|';
          const lab = (name, text) => `<span class="pv-label"${ed('p||labels.' + name)}>${labelHtml(name, text)}</span>`;
          const para = (f, ph, cls) => `<p${cls ? ` class="${cls}"` : ''} data-move-field="${f}"${ed(mp + f, ph, 'lines')}>${rich(m, f, esc(m[f] || '').replace(/\n/g, '<br>'))}</p>`;
          return `<div class="pv-bump-move" data-mi="${mi}">${tools('move', { key: b.key, mi, m })}${m.clip || m.driveFileId ? `<div class="pv-bump-media"><video data-src="${mediaUrl(m.clip || m.driveFileId)}#t=0.5" controls loop autoplay muted preload="metadata" playsinline></video></div>` : ''}
          <h4 data-move-field="move"${ed(mp + 'move', 'Move name')}>${rich(m, 'move', esc(m.move || ''))}</h4>${m.how || staff ? lab('how', 'How') + para('how', 'Add how') : ''}${m.dose || staff ? lab('dose', 'Dose') + para('dose', 'Add dose') : ''}${(m.diagnosis || []).length || staff ? `${lab('diagnosis', 'Diagnosis')}<ul class="pv-x" data-diag-list>${(m.diagnosis || []).map((x, di) => `<li data-diag-i="${di}"${ed(mp + 'diagnosis.' + di, 'Fault to check')}>${rich(m, 'diagnosis.' + di, esc(String(x).replace(/^\s*✕\s*/, '')))}</li>`).join('')}</ul>${tools('diag', { key: b.key, mi })}` : ''}${m.why || staff ? lab('bumpWhy', (pr.settings && pr.settings.bumpWhyLabel) || 'How it builds your handstand') + para('why', 'Add why', 'why') : ''}${['handstandImage', 'image'].filter(f => m[f]).map(f => `<div class="pv-bump-media pv-bump-imgwrap" data-img-field="${f}">${tools('moveimg', { key: b.key, mi, f })}<img class="pv-bump-img" loading="lazy" src="${mediaUrl(m[f])}" alt="${esc(m.move || '')}${f === 'image' ? ' anatomy' : ': how it builds your handstand'}"/></div>`).join('')}</div>`;
        }).join('')}${tools('addmove', { key: b.key })}${b.levels && (b.levels.driveFileId || EDIT) ? `<div class="pv-step">${levelsHtml(EDIT ? { ...b.levels, _path: 'bl|' + b.key + '|', _bump: b.key } : b.levels)}</div>` : ''}${b.cta ? `<div class="pv-step">${ctaHtml(EDIT ? { ...b.cta, _path: 'bc|' + b.key + '|' } : b.cta, pr.settings, 0, false)}</div>` : ''}</div></details>`).join('')}</section>` : '';

    // A re-render (an edit or delete in Low Ticket / Page View, an unlock) keeps the
    // same blocks open and the same scroll position instead of jumping back (Lee, 2026-11-17).
    const blockKey = (d) => d.dataset.stepId || d.id || (d.dataset.bump ? 'bump:' + d.dataset.bump : '') || (d.querySelector(':scope > .pv-body[data-section]') ? 'sec:' + d.querySelector(':scope > .pv-body[data-section]').dataset.section : '');
    // Only for the same protocol: another one picked in the dropdown opens fresh.
    const viewKey = String(pr.templateId || pr.name || '');
    const hadView = !!container.querySelector('.pv') && container.dataset.pvKey === viewKey;
    container.dataset.pvKey = viewKey;
    const prevOpen = hadView ? new Map([...container.querySelectorAll('details.pv-block')].map(d => [blockKey(d), d.open]).filter(([k]) => k)) : null;
    const ctaKey = (b) => { const h = b.closest('[data-step-id], [data-bump]'); return h ? h.dataset.stepId || 'bump:' + h.dataset.bump : ''; };
    const openCalls = new Set([...container.querySelectorAll('[data-call-open][aria-expanded="true"]')].map(ctaKey));
    let scroller = container.parentElement;
    while (scroller && scroller !== document.body && !(scroller.scrollHeight > scroller.clientHeight && /(auto|scroll)/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    if (scroller === document.body) scroller = null;
    const prevScroll = hadView ? { win: window.scrollY, el: scroller ? scroller.scrollTop : 0 } : null;
    const html = `<div class="pv">
      <div class="pv-hero">
        <div class="pv-kicker"${ed('p||kicker')}>${rich({ rich: LABELS_RICH }, 'kicker', esc((pr.settings && pr.settings.kicker) || 'Powerbatics'))}</div>
        <div class="pv-title"${ed('p||displayTitle')}>${rich({ rich: LABELS_RICH }, 'displayTitle', esc((pr.settings && pr.settings.displayTitle) || String(pr.name || '').replace(/^Powerbatics\s+/i, '')))}</div>
        ${pr.goal || staff ? `<div class="pv-goal"${ed('p||goal', 'Add a goal line')}>${rich({ rich: LABELS_RICH }, 'goal', esc(pr.goal || ''))}</div>` : ''}
        ${opts.preview ? '' : pr.settings && pr.settings.dripEnabled === false ? `<div class="pv-progress"><div class="pv-progress-row"><span class="pv-label">${pr.totalDays} ${esc(L.toLowerCase())}${pr.totalDays === 1 ? '' : 's'} · all open</span></div></div>` : `<div class="pv-progress"><div class="pv-progress-bar"><span style="width:${pct}%"></span></div><div class="pv-progress-row"><span class="pv-label">${esc(L)} ${pr.unlockedCount} of ${pr.totalDays}</span><span class="pv-label">${pct}%</span></div></div>`}
        ${opts.onOpenChat ? `<button type="button" class="pv-chat-btn" data-open-chat>${CHAT_SVG}${esc(opts.chatLabel || 'Open your group chat')}</button>` : ''}
        ${appButtonsHtml(pr.settings && pr.settings.appButtons)}
      </div>
      ${note ? `<div class="pv-note">${note}</div>` : ''}
      <div class="pv-layout">
        <div class="pv-main">
          ${EDIT && lead ? `<div class="pv-feature-wrap">${featureHtml}</div>` : featureHtml}
          ${sections.map(sectionBlock).join('')}
          ${lockedFirst.map(dayBlock).join('')}
          ${openDays.map(dayBlock).join('')}
          ${tools('addday', {})}
          ${bonusDays.map(dayBlock).join('')}
          ${tools('addbonus', {})}
          ${!pr.days.length ? '<div class="pv-empty">No days yet.</div>' : ''}
          ${side}
        </div>
      </div>
    </div>`;
    if (EDIT) { swapIn(container, html); hydrate(container, opts); return; }
    container.innerHTML = html;

    if (prevOpen) {
      container.querySelectorAll('details.pv-block').forEach(d => { const k = blockKey(d); if (prevOpen.has(k)) d.open = prevOpen.get(k); });
      container.querySelectorAll('[data-call-open]').forEach(b => { if (openCalls.has(ctaKey(b))) toggleCall(b, true); });
      window.scrollTo(0, prevScroll.win);
      if (scroller) scroller.scrollTop = prevScroll.el;
      requestAnimationFrame(() => { window.scrollTo(0, prevScroll.win); if (scroller) scroller.scrollTop = prevScroll.el; });
    }
    // Floating 60-second timer: one per page on <body>, so a re-render keeps a running countdown.
    if (pr.days.length) showFloatingTimer();
    // Lazy-load like the app (Lee, 2026-12-23): the website pages (Framer
    // PRAProgram) pass no observeVideo and used to load every video at once --
    // 42 on Foundation, so on a phone most never started.
    hydrate(container, opts);
    startCountdowns(container, opts.onUnlock);
  }
  // The editor's redraw: only cards and steps whose own HTML changed are swapped,
  // everything else (playing videos, open cards) stays the element it was.
  function swapIn(container, html) {
    const t = document.createElement('template');
    t.innerHTML = html;
    const next = t.content.firstElementChild, was = container._pvHtml || new Map(), now = new Map(), live = new Map();
    next.querySelectorAll('[data-k]').forEach(el => now.set(el.dataset.k, el.outerHTML));
    const old = container.firstElementChild;
    if (old) old.querySelectorAll('[data-k]').forEach(el => live.set(el.dataset.k, el));
    const visit = (root) => {
      [...root.children].forEach(el => {
        const k = el.dataset.k, o = k && live.get(k);
        if (o && !o.contains(root) && was.get(k) === now.get(k)) { el.replaceWith(o); return; }
        if (o && el.tagName === 'DETAILS') el.open = o.open;
        visit(el);
      });
    };
    visit(next);
    container._pvHtml = now;
    if (old) old.replaceWith(next); else container.appendChild(next);
  }
  // Wires what is new on the page (a redraw in the editor keeps wired elements).
  function hydrate(container, opts) {
    container.querySelectorAll('video[data-src]').forEach(v => (opts.observeVideo ? opts.observeVideo(v) : lazyVideo(v)));
    container.querySelectorAll('video:not([data-sound])').forEach(v => { v.muted = true; }); // starts muted; the player's sound button turns it on
    container.querySelectorAll('[data-ask]').forEach(b => { b.onclick = () => opts.onAsk && opts.onAsk(b.dataset.ask); });
    const chatBtn = container.querySelector('[data-open-chat]');
    if (chatBtn) chatBtn.onclick = () => opts.onOpenChat();
    mountTimers(container);
    wireAutoYoutube(container);
    container.querySelectorAll('[data-call-day]').forEach(p => { const d = p.closest('details'); if (d && d.open && !p.dataset.ready) fillCall(p, p.dataset.callDay); });
  }

  // ── YouTube videos: our own player (pra-video.js), same as the website ──
  // A video without a previews/<id>.mp4 clip yet plays by itself, silent, as before.
  let prvReady = null;
  function loadPlayer() {
    if (window.PRAVideo) return Promise.resolve();
    if (!prvReady) prvReady = new Promise((res, rej) => {
      const sc = document.createElement('script');
      sc.src = PLAYER_SRC; sc.onload = res;
      sc.onerror = () => { prvReady = null; sc.remove(); rej(new Error('player did not load')); };
      document.head.appendChild(sc);
    });
    return prvReady;
  }
  // Only the top video moves (its first 5 seconds); the rest show their regular thumbnail (Lee, 2026-12-18).
  // Exception: the protocol videos (Day 1, Body Mastery Call, VSL) always move, wherever they sit (Lee, 2026-12-21).
  const ALWAYS_MOVE = new Set(['ZVtzp2-fDvM', 'eJspY4HTTPQ', 'c80_JJQv8R4', 'GlqTotL1eMY', 'QgTy4ilXgoY']);
  function wireAutoYoutube(container) {
    const all = [...container.querySelectorAll('[data-yt]')], first = all[0];
    const boxes = all.filter(b => !b._pvYt);
    if (!boxes.length) return;
    boxes.forEach(b => { b._pvYt = true; });
    loadPlayer().then(() => boxes.forEach(b => { const top = b === first; if (container.contains(b)) PRAVideo.mount(b, b.dataset.yt, { preview: top || ALWAYS_MOVE.has(b.dataset.yt), auto: top && !PRAVideo.hasPreview(b.dataset.yt), hero: top && /-access\/?$/.test(location.pathname) }); }))
      .catch(() => boxes.forEach(b => { b.innerHTML = `<iframe style="position:absolute;inset:0;width:100%;height:100%;border:0" src="https://www.youtube-nocookie.com/embed/${b.dataset.yt}?rel=0&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`; }));
  }

  // ── Locked-day countdowns ─────────────────────────────────────────────
  const tickers = new WeakMap();
  function stopTickers(container) { const t = tickers.get(container); if (t) clearInterval(t); tickers.delete(container); }
  function startCountdowns(container, onUnlock) {
    const els = [...container.querySelectorAll('[data-unlocks]')];
    if (!els.length) return;
    let fired = false;
    const tick = () => {
      const now = Date.now();
      els.forEach(el => { el.textContent = lockedText(el.dataset.template, el.dataset.unlocks, now); });
      if (!fired && els.some(el => Date.parse(el.dataset.unlocks) <= now)) {
        fired = true;
        stopTickers(container);
        if (onUnlock) setTimeout(onUnlock, 1500);
      }
    };
    tick();
    tickers.set(container, setInterval(tick, 1000));
  }

  // ── Interval timer ─────────────────────────────────────────────────────
  let audioCtx = null;
  let timerSound = false; try { timerSound = localStorage.getItem('pvTimerSound') === '1'; } catch {}
  function beep(freq, dur, when = 0, vol = 0.25) {
    if (!timerSound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t0 = audioCtx.currentTime + when;
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(audioCtx.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch {}
  }
  const allTimers = new Set();
  function mountTimers(root) {
    root.querySelectorAll('[data-pv-timer]').forEach(el => { if (!el._pvTimer) el._pvTimer = createTimer(el); });
  }
  function createTimer(el) {
    const rounds = Number(el.dataset.rounds), work = Number(el.dataset.work), rest = Number(el.dataset.rest);
    const phases = [{ kind: 'prep', secs: 5, round: 1 }];
    for (let r = 1; r <= rounds; r++) {
      phases.push({ kind: 'work', secs: work, round: r });
      if (rest && r < rounds) phases.push({ kind: 'rest', secs: rest, round: r + 1 });
    }
    const $ = (sel) => el.querySelector(sel);
    const fg = $('.fg'), CIRC = 339.29;
    let idx = 0, running = false, endsAt = 0, leftMs = phases[0].secs * 1000, lastWhole = null, raf = null, iv = null, wakeLock = null, done = false;
    const api = { pause, isRunning: () => running };
    allTimers.add(api);

    function paint(ms) {
      const ph = phases[idx];
      const secsLeft = Math.ceil(ms / 1000);
      el.dataset.phase = done ? 'done' : (running || idx > 0 || ms < ph.secs * 1000) ? ph.kind : 'ready';
      $('.pv-timer-phase').textContent = done ? 'DONE' : el.dataset.phase === 'ready' ? 'READY' : ph.kind === 'prep' ? 'GET READY' : ph.kind === 'work' ? 'WORK' : 'REST';
      const shown = done ? 0 : el.dataset.phase === 'ready' ? work : secsLeft;
      $('.pv-timer-clock').textContent = `${Math.floor(shown / 60)}:${pad2(shown % 60)}`;
      $('.pv-timer-round').textContent = `ROUND ${done ? rounds : ph.round} / ${rounds}`;
      const frac = done ? 1 : el.dataset.phase === 'ready' ? 0 : 1 - ms / (ph.secs * 1000);
      fg.setAttribute('stroke-dashoffset', String(CIRC * frac));
    }
    function loop() {
      if (!running) return;
      if (!el.isConnected) { running = false; cancelAnimationFrame(raf); clearInterval(iv); unlockScreen(); allTimers.delete(api); return; }
      let ms = endsAt - Date.now();
      while (ms <= 0 && running) {
        idx++;
        if (idx >= phases.length) { finish(); return; }
        endsAt += phases[idx].secs * 1000;
        ms = endsAt - Date.now();
        const k = phases[idx].kind;
        if (k === 'work') { beep(1320, 0.4); } else { beep(660, 0.45); }
        lastWhole = null;
      }
      const whole = Math.ceil(ms / 1000);
      if (whole !== lastWhole) {
        if (whole <= 3 && whole >= 1 && lastWhole !== null) beep(880, 0.09);
        lastWhole = whole;
      }
      paint(ms);
      raf = requestAnimationFrame(loop);
    }
    async function lockScreen() {
      try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch {}
    }
    function unlockScreen() { try { wakeLock && wakeLock.release(); } catch {} wakeLock = null; }
    function start() {
      allTimers.forEach(t => { if (t !== api) t.pause(); });
      if (done) reset();
      running = true;
      endsAt = Date.now() + leftMs;
      $('[data-act="toggle"]').textContent = 'Pause';
      $('.pv-timer-done').textContent = '';
      beep(880, 0.06, 0, 0.12); // also unlocks audio on iOS (user gesture)
      lockScreen();
      cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
      clearInterval(iv); iv = setInterval(loop, 250); // keeps going when rAF is throttled
    }
    function pause() {
      if (!running) return;
      running = false;
      leftMs = Math.max(0, endsAt - Date.now());
      cancelAnimationFrame(raf); clearInterval(iv);
      $('[data-act="toggle"]').textContent = 'Resume';
      unlockScreen();
      paint(leftMs);
    }
    function reset() {
      running = false; done = false; idx = 0; leftMs = phases[0].secs * 1000; lastWhole = null;
      cancelAnimationFrame(raf); clearInterval(iv); unlockScreen();
      $('[data-act="toggle"]').textContent = 'Start';
      $('.pv-timer-done').textContent = '';
      paint(leftMs);
    }
    function finish() {
      running = false; done = true;
      cancelAnimationFrame(raf); clearInterval(iv); unlockScreen();
      beep(1320, 0.18); beep(1320, 0.18, 0.25); beep(1760, 0.5, 0.5);
      $('[data-act="toggle"]').textContent = 'Again';
      $('.pv-timer-done').textContent = `${rounds} rounds done. Nice work.`;
      paint(0);
    }
    $('[data-act="toggle"]').onclick = () => (running ? pause() : start());
    $('[data-act="reset"]').onclick = reset;
    const sb = document.createElement('button'); sb.type = 'button'; sb.className = $('[data-act="reset"]').className; sb.dataset.act = 'sound';
    const paintSound = () => { sb.textContent = timerSound ? 'Sound on' : 'Sound off'; };
    sb.onclick = () => { timerSound = !timerSound; try { localStorage.setItem('pvTimerSound', timerSound ? '1' : '0'); } catch {} document.querySelectorAll('[data-act="sound"]').forEach(b => { b.textContent = timerSound ? 'Sound on' : 'Sound off'; }); };
    paintSound(); $('[data-act="reset"]').after(sb);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && running) { lockScreen(); loop(); } });
    paint(leftMs);
    return api;
  }

  // The floating timer: one 60-second countdown. Play/pause, reset, sound. Drag it
  // anywhere; its spot is remembered.
  const FT_ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5.5" width="4" height="13" rx="1"/><rect x="13.5" y="5.5" width="4" height="13" rx="1"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg>',
    sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
    mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
  };
  function floatingTimer() {
    const SECS = 60, CIRC = 2 * Math.PI * 28;
    const el = document.createElement('div');
    el.className = 'pv-ftimer';
    el.innerHTML = `<div class="pv-ft-ring"><svg viewBox="0 0 64 64"><circle class="bg" cx="32" cy="32" r="28"/><circle class="fg" cx="32" cy="32" r="28" stroke-dasharray="${CIRC.toFixed(2)}" stroke-dashoffset="0"/></svg><div class="pv-ft-clock">1:00</div></div>
      <div class="pv-ft-icons"><button type="button" data-ft="reset" aria-label="Reset">${FT_ICON.reset}</button><button type="button" data-ft="play" aria-label="Start">${FT_ICON.play}</button><button type="button" data-ft="sound" aria-label="Sound">${FT_ICON.sound}</button></div>`;
    const fg = el.querySelector('.fg'), clock = el.querySelector('.pv-ft-clock'), playBtn = el.querySelector('[data-ft="play"]'), soundBtn = el.querySelector('[data-ft="sound"]');
    let left = SECS * 1000, endsAt = 0, running = false, iv = null, lastWhole = null, wake = null;
    const paint = () => {
      const secs = Math.ceil(left / 1000);
      clock.textContent = `${Math.floor(secs / 60)}:${pad2(secs % 60)}`;
      fg.setAttribute('stroke-dashoffset', String(CIRC * (1 - left / (SECS * 1000))));
      playBtn.innerHTML = running ? FT_ICON.pause : FT_ICON.play;
    };
    const paintSound = () => { soundBtn.innerHTML = timerSound ? FT_ICON.sound : FT_ICON.mute; soundBtn.classList.toggle('off', !timerSound); };
    const tick = () => {
      left = Math.max(0, endsAt - Date.now());
      const whole = Math.ceil(left / 1000);
      if (whole !== lastWhole) { if (whole <= 3 && whole >= 1) beep(880, 0.09); lastWhole = whole; }
      if (left <= 0) { stop(); beep(1320, 0.18); beep(1320, 0.18, 0.25); beep(1760, 0.5, 0.5); left = 0; }
      paint();
    };
    const lock = async () => { try { if ('wakeLock' in navigator && !wake) wake = await navigator.wakeLock.request('screen'); } catch {} };
    const unlock = () => { try { wake && wake.release(); } catch {} wake = null; };
    function start() { if (left <= 0) left = SECS * 1000; running = true; endsAt = Date.now() + left; lastWhole = null; beep(880, 0.06, 0, 0.12); lock(); clearInterval(iv); iv = setInterval(tick, 200); paint(); }
    function stop() { running = false; clearInterval(iv); unlock(); paint(); }
    playBtn.onclick = () => { if (running) { left = Math.max(0, endsAt - Date.now()); stop(); } else start(); };
    el.querySelector('[data-ft="reset"]').onclick = () => { stop(); left = SECS * 1000; paint(); };
    soundBtn.onclick = () => { timerSound = !timerSound; try { localStorage.setItem('pvTimerSound', timerSound ? '1' : '0'); } catch {} paintSound(); };
    try { const p = JSON.parse(localStorage.getItem('pvFloatTimerPos') || 'null'); if (p && p.x >= 0 && p.y >= 0 && p.x < window.innerWidth - 40 && p.y < window.innerHeight - 40) Object.assign(el.style, { left: p.x + 'px', top: p.y + 'px', right: 'auto', bottom: 'auto' }); } catch {}
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = el.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      el.classList.add('dragging'); el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const x = Math.min(window.innerWidth - el.offsetWidth - 4, Math.max(4, e.clientX - drag.dx));
      const y = Math.min(window.innerHeight - el.offsetHeight - 4, Math.max(4, e.clientY - drag.dy));
      Object.assign(el.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' });
    });
    const end = () => {
      if (!drag) return; drag = null; el.classList.remove('dragging');
      try { localStorage.setItem('pvFloatTimerPos', JSON.stringify({ x: parseInt(el.style.left, 10), y: parseInt(el.style.top, 10) })); } catch {}
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && running) { lock(); tick(); } });
    paint(); paintSound();
    return el;
  }

  // The floating timer on every training page (Lee, 2026-12-22): programs, Flow, Page, Katas, Warmup.
  // Default lazy loader (pages that don't pass observeVideo): a video gets its
  // src only when it comes near the screen (inside a closed day it never
  // does), plays muted while in view, pauses when scrolled away.
  let lazyIO = null;
  function lazyVideo(v) {
    if (!('IntersectionObserver' in window)) { v.src = v.dataset.src; return; }
    lazyIO = lazyIO || new IntersectionObserver((entries) => entries.forEach(e => {
      const el = e.target;
      if (e.isIntersecting) {
        if (el.dataset.src) {
          el.src = el.dataset.src; delete el.dataset.src;
          if (el.autoplay) el.addEventListener('loadeddata', () => el.play().catch(() => {}), { once: true });
        } else if (el.autoplay && el.paused && !el.dataset.userPaused) el.play().catch(() => {});
      } else if (!el.paused && el.autoplay) el.pause();
    }), { rootMargin: '300px 0px' });
    v.addEventListener('pause', () => { if (lazyIO && v.isConnected && v.getBoundingClientRect().bottom > 0 && v.getBoundingClientRect().top < innerHeight) v.dataset.userPaused = '1'; });
    v.addEventListener('play', () => { delete v.dataset.userPaused; });
    lazyIO.observe(v);
    lazyPending.add(v);
    if (!lazyHooked) {
      // Backup for browsers that hold the observer back (in-app webviews):
      // the same check on scroll, resize and a day opening.
      lazyHooked = true;
      let t = 0; const later = () => { clearTimeout(t); t = setTimeout(lazyCheck, 120); };
      addEventListener('scroll', later, { passive: true, capture: true });
      addEventListener('resize', later);
      document.addEventListener('toggle', later, true);
    }
    setTimeout(lazyCheck, 300);
  }
  const lazyPending = new Set(); let lazyHooked = false;
  function lazyCheck() {
    lazyPending.forEach(v => {
      if (!v.isConnected || !v.dataset.src) { lazyPending.delete(v); return; }
      const r = v.getBoundingClientRect();
      if (r.width && r.height && r.bottom > -300 && r.top < innerHeight + 300) {
        v.src = v.dataset.src; delete v.dataset.src; lazyPending.delete(v);
        if (v.autoplay) v.addEventListener('loadeddata', () => v.play().catch(() => {}), { once: true });
      }
    });
  }

  function showFloatingTimer() {
    injectCss();
    let el = document.querySelector('.pv-ftimer');
    if (!el) { el = floatingTimer(); document.body.appendChild(el); }
    el.style.display = '';
    return el;
  }
  function hideFloatingTimer() { const el = document.querySelector('.pv-ftimer'); if (el) el.style.display = 'none'; }

  window.PRAProgram = { cleanRich, textInner, loadFonts, fonts: Object.keys(WEB_FONTS), blurMoves: BLUR_MOVES, levelCount, render, stepHtml, mountTimers, textHtml, fmtCountdown, showFloatingTimer, hideFloatingTimer };
})();
