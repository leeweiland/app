// protocol-editor.js -- the visual editor for low-ticket programs (Lee, 2026-12-31).
// Runs inside training-protocol.html when a coach opens Low Ticket. The page is
// drawn by program-view.js exactly as students see it; here every text is typed
// into right where it is, with a toolbar for fonts, sizes and colors, and the
// view zooms and pans. Nothing waits on the server: edits go into the page's own
// `steps` / `tplDraft` (a draft) and only Save publishes them.
//
// A text's address is "<kind>|<id>|<field>":
//   s| step      p| the program itself      b| add-on      m| add-on#move
//   bl| add-on levels      bc| add-on button
// Its words live in obj[field]; styled words also as HTML in obj.rich[field].
(function () {
  const BLUE = '#009bff';
  const FONTS = [['Century Gothic', "'Century Gothic', Poppins, sans-serif"], ...PRAProgram.fonts.map(f => [f, `'${f}', sans-serif`])];
  const COLORS = ['#ffffff', '#e9e9ee', '#a7adb5', '#6b7280', '#000000', BLUE, '#7cc8ff', '#00d18f', '#ffd43b', '#ff9f1c', '#ff3b3b', '#ff5fa2'];
  const ICON = {
    img: '<svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="14" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M5 17l4-4.5 3 3 2.5-3L19 17" stroke="#009bff" stroke-width="1.7" stroke-linejoin="round"/></svg>',
    left: '<svg viewBox="0 0 16 16"><path d="M2 3h12M2 6.5h7M2 10h12M2 13.5h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    center: '<svg viewBox="0 0 16 16"><path d="M2 3h12M4.5 6.5h7M2 10h12M4.5 13.5h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    right: '<svg viewBox="0 0 16 16"><path d="M2 3h12M7 6.5h7M2 10h12M7 13.5h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    ul: '<svg viewBox="0 0 16 16"><circle cx="2.6" cy="4" r="1.5" fill="#009bff"/><circle cx="2.6" cy="11.5" r="1.5" fill="#009bff"/><path d="M6.5 4h8M6.5 11.5h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    xs: '<svg viewBox="0 0 16 16"><path d="M1 2.5l3 3M4 2.5l-3 3M1 10l3 3M4 10l-3 3" stroke="#ff3b3b" stroke-width="1.5" stroke-linecap="round"/><path d="M7 4h7.5M7 11.5h7.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    link: '<svg viewBox="0 0 16 16" fill="none"><path d="M6.5 9.5l3-3M7 4.5l1.6-1.6a2.8 2.8 0 0 1 4 4L11 8.5M9 11.5l-1.6 1.6a2.8 2.8 0 0 1-4-4L5 7.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  };
  const STYLE_CSS = `
  .pve { position: relative; text-align: left; }
  .pve-bar { display: flex; align-items: center; gap: 4px; padding: 6px 8px; border: 1px solid var(--pra-border); border-radius: 12px; background: var(--pra-panel); overflow-x: auto; scrollbar-width: none; }
  .pve-bar::-webkit-scrollbar { display: none; }
  .pve-bar > * { flex-shrink: 0; }
  .pve-b { height: 30px; min-width: 30px; padding: 0 8px; border: 1px solid transparent; border-radius: 8px; background: none; color: #fff; font: inherit; font-size: .78rem; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
  .pve-b:hover { background: rgba(255,255,255,.07); }
  .pve-b.on { background: rgba(0,155,255,.22); border-color: rgba(0,155,255,.6); }
  .pve-b svg { width: 15px; height: 15px; fill: none; }
  .pve-pick { border-color: var(--pra-border); max-width: 150px; }
  .pve-bar [data-t=font] { width: 132px; justify-content: space-between; }
  .pve-pick span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pve-size { width: 42px; height: 30px; text-align: center; border: 1px solid var(--pra-border); border-radius: 8px; background: rgba(255,255,255,.04); color: #fff; font: inherit; font-size: .78rem; padding: 0; }
  .pve-sep { width: 1px; height: 20px; background: var(--pra-border); margin: 0 4px; }
  .pve-sw { width: 16px; height: 16px; border-radius: 4px; border: 1px solid rgba(255,255,255,.35); }
  .pve-zoom { position: absolute; left: 12px; bottom: 12px; z-index: 20; display: flex; align-items: center; gap: 2px; padding: 3px; border: 1px solid var(--pra-border); border-radius: 10px; background: rgba(12,15,18,.92); }
  .pve-gap { flex: 1 0 8px !important; }
  .pve-view { position: relative; overflow: auto; margin-top: 8px; border: 1px solid var(--pra-border); border-radius: 14px; background: #050607; touch-action: pan-x pan-y; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: #333b44 transparent; overflow-anchor: none; }
  .pve-sizer { position: relative; overflow: hidden; }
  .pve-stage { position: absolute; top: 0; left: 0; transform-origin: 0 0; padding: 0 14px 20px; box-sizing: border-box; container-type: inline-size; }
  .pve-stage .pv-app { display: block; }
  .pve-stage .inplace-drag, .pve-stage .inplace-drag:active, .pve-stage .editable-card { cursor: default; }
  .pve-stage .pv-step, .pve-stage .pv-group, .pve-stage .pv-bump-move { position: relative; }
  .pve-stage [data-ed] { outline: none; border-radius: 4px; white-space: pre-wrap; min-width: 12px; transition: box-shadow .1s; -webkit-user-select: text; user-select: text; }
  .pve-stage [data-ed]:hover { box-shadow: 0 0 0 1px rgba(0,155,255,.45); }
  .pve-stage [data-ed]:focus { box-shadow: 0 0 0 1.5px ${BLUE}; }
  .pve-stage [data-ed]:empty::before { content: attr(data-ph); opacity: .4; }
  .pve-stage .pv-words[data-ed]:empty { min-height: 1.6em; }
  .pve-stage .pv-bump-move p:empty, .pve-stage .pv-bump-intro:empty { display: block; }
  .pve-stage .inplace-tools { opacity: 0; transition: opacity .12s; z-index: 6; }
  .pve-stage .pv-step:hover > .inplace-tools, .pve-stage .pv-bump-move:hover > .inplace-tools, .pve-stage .pv-lv-video:hover > .inplace-tools, .pve-stage .pv-bump-imgwrap:hover > .inplace-tools { opacity: 1; }
  @media (hover: none) { .pve-stage .inplace-tools { opacity: 1; } }
  .pve-stage .inplace-video { gap: 5px; }
  .pve-plus { width: 28px; height: 28px; border-radius: 8px; border: 1px solid rgba(0,155,255,.55); background: rgba(0,0,0,.6); color: #fff; font: inherit; font-size: 1rem; line-height: 1; padding: 0; }
  .pve-row { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 16px 10px; }
  .pve-row button, .pve-add { border: 1px solid var(--pra-border); background: rgba(255,255,255,.03); color: var(--pra-dim); border-radius: 8px; padding: 4px 10px; font: inherit; font-size: .72rem; }
  .pve-row button:hover, .pve-add:hover { color: #fff; border-color: ${BLUE}; }
  .pve-add { display: block; width: 100%; padding: 9px; border-style: dashed; }
  .pv-levels .pve-row { padding: 0 0 6px; margin-left: -26px; }
  .pv-lv-video { position: relative; min-height: 44px; }
  .pve-stage .pv-lv-move { user-select: text; min-height: 1.4em; }
  .pve-stage .pv-lv-locktext { pointer-events: auto; }
  .pve-stage .pv-lv-locked:has(.pv-lv-move:focus) .pv-lv-move, .pve-names .pv-lv-move { color: #fff; text-shadow: none; }
  .pve-stage .pv-lv-lockover { transition: opacity .12s; }
  .pve-stage .pv-lv-locked:has(.pv-lv-move:focus) .pv-lv-lockover, .pve-names .pv-lv-lockover { opacity: .1; }
  .pve-names .pv-lv-locktext { pointer-events: none; }
  .pve-pop { position: fixed; z-index: 4000; padding: 10px; border-radius: 12px; border: 1px solid var(--pra-border); background: #14181d; box-shadow: 0 14px 40px rgba(0,0,0,.6); color: #fff; max-height: 60vh; overflow: auto; }
  .pve-pop .pve-opt { display: block; width: 100%; min-width: 170px; text-align: left; padding: 7px 10px; border: 0; border-radius: 8px; background: none; color: #fff; font-size: .95rem; }
  .pve-pop .pve-opt:hover, .pve-pop .pve-opt.on { background: rgba(0,155,255,.2); }
  .pve-cols { display: grid; grid-template-columns: repeat(6, 26px); gap: 6px; }
  .pve-cols button { width: 26px; height: 26px; border-radius: 6px; border: 1px solid rgba(255,255,255,.3); padding: 0; }
  .pve-pop-row { display: flex; gap: 8px; align-items: center; margin-top: 10px; font-size: .78rem; }
  .pve-pop input[type=color] { width: 38px; height: 28px; padding: 0; border: 0; background: none; }
  .pve-pop input[type=text], .pve-pop input[type=url] { height: 30px; width: 210px; border: 1px solid var(--pra-border); border-radius: 8px; background: rgba(255,255,255,.05); color: #fff; padding: 0 8px; font: inherit; font-size: .8rem; }
  .pve-pop input.hex { width: 84px; }
  /* Google Drive browser (video panel): folders left, videos right */
  .vp-drive { display: grid; grid-template-columns: 270px minmax(0, 1fr); gap: 14px; min-height: 0; flex: 1; }
  .vp-folders, .vp-files { min-height: 0; overflow: auto; }
  .vp-folders { border-right: 1px solid var(--pra-border); padding-right: 8px; }
  .vp-folder { display: flex; gap: 9px; align-items: flex-start; width: 100%; padding: 8px; border: 0; border-radius: 9px; background: none; color: #fff; font: inherit; font-size: .82rem; text-align: left; }
  .vp-folder:hover { background: rgba(0,155,255,.14); }
  .vp-folder svg { width: 18px; height: 18px; flex-shrink: 0; color: ${BLUE}; margin-top: 1px; }
  .vp-folder small, .video-result small { display: block; color: var(--pra-dim); font-size: .68rem; margin-top: 2px; }
  .vp-crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 0 0 10px; font-size: .8rem; flex-shrink: 0; }
  .vp-crumbs button { border: 0; background: none; color: ${BLUE}; font: inherit; padding: 2px 4px; }
  .vp-crumbs b { padding: 2px 4px; }
  .vp-head { font-family: var(--font-secondary); font-size: .66rem; letter-spacing: .14em; text-transform: uppercase; color: var(--pra-dim); margin: 0 0 8px; }
  .vp-files .video-result-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .vp-files .video-result-name { white-space: normal; }
  .vp-drive .vp-grid { display: grid; gap: 10px; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); }
  @media (max-width: 700px) { .vp-drive { grid-template-columns: 1fr; overflow: auto; } .vp-folders, .vp-files { overflow: visible; } .vp-folders { border: 0; padding: 0; max-height: 34vh; overflow: auto; } }`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  function css() { if (document.getElementById('pve-css')) return; const st = document.createElement('style'); st.id = 'pve-css'; st.textContent = STYLE_CSS; document.head.appendChild(st); }

  let box = null, stage = null, view = null, sizer = null, bar = null, openId = null, baseSettings = {}, info = {};
  let z = 1, W = 0;

  // ── The draft ───────────────────────────────────────────────────────────
  const record = () => (editingTemplate && editingTemplate.record) || {};
  function settingsNow() {
    const base = { ...baseSettings, ...(record().settings || {}) }, d = tplDraft.settings || {};
    return { ...base, ...d, appButtons: { ...(baseSettings.appButtons || {}), ...(base.appButtons || {}), ...(d.appButtons || {}) } };
  }
  const bumpsNow = () => tplDraft.bumps || record().bumps || {};
  function draft(part) { // a copy of labels / rich / appButtons to write into
    if (!tplDraft.settings) tplDraft.settings = {};
    const d = tplDraft.settings;
    if (part && !d[part]) d[part] = part === 'appButtons' ? {} : { ...(settingsNow()[part] || {}) };
    return part ? d[part] : d;
  }
  const bumpDraft = (k) => { const all = bumpsDraftObj(); return all[k] || (all[k] = { moves: [] }); };
  // What a text address points at: read / write its words and their styled version.
  function ref(path) {
    const [k, id, f] = path.split('|');
    if (k === 'p') {
      const [a, b] = f.split('.');
      return { set(plain, html) {
        if (f === 'goal') tplDraft.goal = plain;
        else if (b) draft(a)[b] = plain; else draft()[f] = plain;
        const r = draft('rich'); if (html) r[f] = html; else delete r[f];
      } };
    }
    const obj = k === 's' ? steps.find(s => s.id === id)
      : k === 'b' ? bumpDraft(id)
      : k === 'bl' ? (bumpDraft(id).levels || (bumpDraft(id).levels = {}))
      : k === 'bc' ? (bumpDraft(id).cta || (bumpDraft(id).cta = {}))
      : k === 'm' ? (bumpDraft(id.split('#')[0]).moves || [])[Number(id.split('#')[1])] : null;
    if (!obj) return null;
    return { obj, set(plain, html) {
      const [a, i] = f.split('.');
      if (i != null) { if (!Array.isArray(obj[a])) obj[a] = []; for (let n = obj[a].length; n < Number(i); n++) obj[a][n] = ''; obj[a][Number(i)] = a === 'diagnosis' ? '✕ ' + plain : plain; }
      else if (plain || f === 'content') obj[f] = plain; else delete obj[f];
      if (f === 'moveLabel') obj.moveLabelManual = true;
      if (html) (obj.rich || (obj.rich = {}))[f] = html;
      else if (obj.rich) { delete obj.rich[f]; if (!Object.keys(obj.rich).length) delete obj.rich; }
    } };
  }
  function dropIndex(obj, field, i) { // remove one line of a list, its styling with it
    obj[field].splice(i, 1);
    if (!obj.rich) return;
    const next = {};
    Object.entries(obj.rich).forEach(([k, v]) => { const [a, n] = k.split('.'); if (a !== field) next[k] = v; else if (Number(n) !== i) next[a + '.' + (Number(n) > i ? n - 1 : n)] = v; });
    obj.rich = next;
  }

  // ── Undo: whole drafts, one per burst of typing or change ───────────────
  let past = [], future = [], burst = 0;
  const state = () => JSON.stringify({ steps, settings: tplDraft.settings, goal: tplDraft.goal, bumps: tplDraft.bumps });
  function buttons() { document.getElementById('undoBtn').disabled = !past.length; document.getElementById('redoBtn').disabled = !future.length; }
  function snapshot() { past.push(state()); if (past.length > 60) past.shift(); future = []; endBurst(); buttons(); }
  function endBurst() { clearTimeout(burst); burst = 0; }
  function typing() { if (!burst) { snapshot(); } clearTimeout(burst); burst = setTimeout(endBurst, 700); }
  function restore(from, to) {
    if (!from.length) return;
    endBurst(); to.push(state());
    const s = JSON.parse(from.pop());
    steps = s.steps; tplDraft.settings = s.settings || null; tplDraft.goal = s.goal; tplDraft.bumps = s.bumps;
    if (document.activeElement && stage.contains(document.activeElement)) document.activeElement.blur();
    markTemplateDirty(); refresh(); buttons();
  }
  const undoEdit = () => restore(past, future), redoEdit = () => restore(future, past);

  // ── Drawing ─────────────────────────────────────────────────────────────
  // The same split chat_backend.js buildProgramView makes, from the draft here.
  function program() {
    const sections = [], days = []; let cur = null;
    linearStepOrder(steps).filter(s => s.type !== 'placeholder').forEach(s => {
      const own = { id: s.id, num: s.num, numLabel: s.numLabel, rich: s.rich };
      if (s.type === 'day') { cur = { ...own, dayNumber: Number(s.dayNumber) || days.length + 1, title: s.title || '', category: s.category || '', unlocked: true, ...(s.bonus ? { bonus: true, chip: s.chip || 'BONUS' } : {}), steps: [] }; days.push(cur); return; }
      if (s.type === 'section') { cur = { ...own, title: s.title || s.content || '', chip: s.chip || '', steps: [] }; sections.push(cur); return; }
      if (!cur) { cur = { title: '', steps: [] }; sections.push(cur); }
      cur.steps.push(s);
    });
    const main = days.filter(d => !d.bonus).length;
    return { program: {
      templateId: openId, name: record().name || info.name, goal: tplDraft.goal ?? record().goal ?? '', settings: settingsNow(), staffView: true,
      totalDays: main, unlockedCount: main, sections, days,
      bumps: Object.entries(bumpsNow()).map(([key, b]) => ({ ...b, key, title: b.title || key, moves: b.moves || [] })),
    } };
  }
  function refresh() {
    if (!stage) return;
    PRAProgram.render(stage, program(), { preview: true, edit: { tools }, observeVideo: (v) => { if (!v._pve) { v._pve = 1; stepVideoLazyObserver.observe(v); } } });
    shapes(); sortables(); size();
  }
  // Each clip's shape is remembered, so nothing jumps under the mouse while videos load.
  let ratios = {}; try { ratios = JSON.parse(localStorage.getItem('pra-clip-shapes') || '{}'); } catch {}
  const clipId = (v) => ((v.dataset.src || v.currentSrc || v.src || '').match(/media\/([\w-]+)/) || [])[1];
  function shapes() { stage.querySelectorAll('video').forEach(v => { v.style.aspectRatio = ratios[clipId(v)] || 16 / 9; }); }
  function learnShape(v) {
    const id = clipId(v), r = v.videoWidth && +(v.videoWidth / v.videoHeight).toFixed(4);
    if (!id || !r || ratios[id] === r) return;
    ratios[id] = r; v.style.aspectRatio = r; try { localStorage.setItem('pra-clip-shapes', JSON.stringify(ratios)); } catch {}
  }
  const btn = (act, label, title, cls = '') => `<button type="button" class="${cls}" data-act="${act}" title="${title || label}">${label}</button>`;
  const videoBtn = (has) => `<button type="button" class="inplace-video" data-act="video" title="${has ? 'Change video' : 'Add a video'}">${VIDEO_BTN_SVG}<span>${has ? 'Video' : 'Add video'}</span></button>`;
  const xBtn = (title, act = 'x') => X_BTN(title).replace('class="inplace-x"', `class="inplace-x" data-act="${act}"`);
  function tools(what, s) {
    if (what === 'step') {
      const lead = s.type === 'video' || s.type === 'youtube' ? videoBtn(true)
        : s.type === 'image' ? `<button type="button" class="inplace-video" data-act="image" title="Change picture">${ICON.img}<span>Picture</span></button>`
        : s.type === 'cta' ? '<button type="button" class="inplace-video" data-act="edit" title="Where the button goes"><span>Link</span></button>'
        : s.type === 'timer' ? '<button type="button" class="inplace-video" data-act="edit" title="Rounds and seconds"><span>Times</span></button>' : '';
      return `<div class="inplace-tools" contenteditable="false">${lead}<button type="button" class="pve-plus" data-act="add" title="Add something under this">+</button>${DRAG_HANDLE_HTML}${xBtn('Delete')}</div>`;
    }
    if (what === 'group') return `<div class="pve-row">${btn('up', 'Move up')}${btn('down', 'Move down')}${btn('addgroup', '+ Accordion', 'Add another accordion under this one')}${btn('add', '+ Add inside')}${btn('x', 'Delete', 'Delete this accordion and what is in it')}</div>`;
    if (what === 'day') return `<div class="pve-row" data-day-tools="${esc(s.id)}">${btn('dayup', 'Move up')}${btn('daydown', 'Move down')}${btn('dayx', 'Delete', 'Delete this whole card')}</div>`;
    if (what === 'add') return `<button type="button" class="pve-add" data-act="addend" data-head-id="${esc(s.id)}">+ Add to this card</button>`;
    if (what === 'addday') return '<button type="button" class="pve-add" data-act="newday">+ Add a day</button>';
    if (what === 'addbonus') return '<button type="button" class="pve-add" data-act="newbonus">+ Add a bonus</button>';
    if (what === 'levels') return `<div class="inplace-tools" data-levels="${esc(s._bump ? 'b:' + s._bump : s.id)}">${videoBtn(!!s.driveFileId)}${s.driveFileId ? xBtn('Remove this video', 'lvx') : ''}</div>`;
    if (what === 'levelcount') return `<div class="pve-row" data-levels="${esc(s._bump ? 'b:' + s._bump : s.id)}">${btn('lvless', '−', 'One level less')}${btn('lvmore', '+', 'One more level')}${btn('lvnames', 'Show level names', 'See and type the hidden names')}</div>`;
    if (what === 'move') return `<div class="inplace-tools">${videoBtn(!!(s.m.clip || s.m.driveFileId))}${xBtn('Delete this move')}</div>`;
    if (what === 'moveimg') return `<div class="inplace-tools"><button type="button" class="inplace-video" data-act="moveimg" title="Change picture">${ICON.img}<span>Picture</span></button>${xBtn('Remove this picture', 'moveimgx')}</div>`;
    if (what === 'diag') return `<div class="pve-row" style="padding:4px 0 0">${btn('diag', '+ Add line')}</div>`;
    if (what === 'addmove') return '<button type="button" class="pve-add" data-act="newmove">+ Add move</button>';
    return '';
  }

  // ── Words in, words out ─────────────────────────────────────────────────
  const oneLine = (t) => String(t).replace(/\u00a0/g, ' ').replace(/\s*\n\s*/g, ' ').trim();
  function plainOf(node) { // inline HTML -> text, links as [label](address)
    let out = '';
    node.childNodes.forEach(n => {
      if (n.nodeType === 3) out += n.data;
      else if (n.nodeName === 'BR') out += '\n';
      else if (n.nodeName === 'A' && n.getAttribute('href')) { const t = plainOf(n), h = n.getAttribute('href'); out += t === h || /[[\]\n]/.test(t) || !/^https?:/.test(h) ? t : `[${t}](${h})`; }
      else out += plainOf(n);
    });
    return out.replace(/\u00a0/g, ' ');
  }
  const isLabel = (n) => n.nodeType === 1 && n.classList.contains('pv-label');
  const isBlock = (n) => n.nodeType === 1 && (/^(P|DIV|UL)$/.test(n.tagName) || isLabel(n));
  // Loose words at the top of a text go into a paragraph of their own.
  function tidy(el) {
    let run = null;
    [...el.childNodes].forEach(n => {
      if (isBlock(n)) { run = null; return; }
      if (n.nodeType === 3 && !n.data.trim() && !run) return;
      if (!run) { run = document.createElement('p'); el.insertBefore(run, n); }
      run.appendChild(n);
    });
  }
  function read(el) {
    const mode = el.dataset.multi, c = el.cloneNode(true);
    if (mode === '1') {
      tidy(c);
      while (c.lastChild && !c.lastChild.textContent.trim()) c.lastChild.remove();
      let plain = '', afterLabel = false;
      [...c.children].forEach(b => {
        const lab = isLabel(b);
        const t = b.tagName === 'UL' ? [...b.children].map(li => (b.classList.contains('pv-x') ? '✕ ' : '• ') + plainOf(li).replace(/\s*\n\s*/g, ' ').trim()).join('\n') : plainOf(b).replace(/^\n+|\s+$/g, '');
        plain += (plain ? (afterLabel ? '\n' : '\n\n') : '') + t; afterLabel = lab;
      });
      return { plain, html: same(c.innerHTML, PRAProgram.textInner(plain)) ? '' : PRAProgram.cleanRich(c.innerHTML) };
    }
    while (c.lastChild && (c.lastChild.nodeName === 'BR' || (c.lastChild.nodeType === 3 && !c.lastChild.data))) c.lastChild.remove();
    const plain = mode ? plainOf(c).replace(/\n{3,}/g, '\n\n').trim() : oneLine(plainOf(c));
    const html = PRAProgram.cleanRich(c.innerHTML);
    return { plain, html: /<(?!br|\/)/i.test(html) || (!mode && /<br/i.test(html)) ? html : '' };
  }
  const canon = (h) => PRAProgram.cleanRich(h).replace(/<\/?a\b[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').replace(/ (?=<\/?(p|li|ul|span|br))/g, '');
  const same = (a, b) => canon(a) === canon(b);
  function commit(el) {
    const r = el && el.isConnected && ref(el.dataset.ed);
    if (!r) return;
    const v = read(el);
    r.set(v.plain, v.html);
    // This card no longer matches what was drawn: the next redraw must not reuse it.
    if (stage._pvHtml) for (let k = el.closest('[data-k]'); k; k = k.parentElement.closest('[data-k]')) stage._pvHtml.set(k.dataset.k, '');
    if (!tplDirty) markTemplateDirty(); else tplRev++;
    size();
  }

  // ── Toolbar ─────────────────────────────────────────────────────────────
  let act = null, range = null; // the text being edited, and its selection
  function keepRange() {
    const sel = getSelection();
    if (!sel.rangeCount || !stage) return;
    const n = sel.anchorNode, el = n && (n.nodeType === 1 ? n : n.parentElement)?.closest('[data-ed]');
    if (!el || !stage.contains(el)) return;
    act = el; range = sel.getRangeAt(0).cloneRange(); showState();
  }
  function useRange() {
    const now = getSelection();
    if (now.rangeCount && stage.contains(now.anchorNode)) keepRange(); // selectionchange can still be on its way
    if (!act || !act.isConnected) return false;
    if (document.activeElement !== act) act.focus({ preventScroll: true });
    if (range && act.contains(range.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(range); }
    return true;
  }
  function blocks() { // the paragraphs the selection touches
    if (act.dataset.multi !== '1') return [];
    if ([...act.childNodes].some(n => !isBlock(n) && (n.nodeType !== 3 || n.data.trim()))) tidy(act);
    const all = [...act.children].filter(isBlock), r = getSelection().rangeCount && getSelection().getRangeAt(0);
    const hit = r ? all.filter(b => r.intersectsNode(b)) : all;
    return hit.length ? hit : all;
  }
  // Runs one change on the selection; with only a caret, on its paragraph (or the whole short text).
  function onWords(fn) {
    if (!useRange()) return;
    snapshot();
    const sel = getSelection(), caret = sel.isCollapsed;
    if (caret) {
      const b = blocks()[0] || act, r = document.createRange();
      r.selectNodeContents(b.tagName === 'UL' ? sel.anchorNode.parentElement.closest('li') || b : b); sel.removeAllRanges(); sel.addRange(r);
    }
    muteBurst = true; document.execCommand('styleWithCSS', false, true); fn(); muteBurst = false;
    if (caret) getSelection().collapseToEnd();
    commit(act); keepRange();
  }
  let muteBurst = false;
  const exec = (cmd, val) => onWords(() => document.execCommand(cmd, false, val));
  function setSize(px) {
    px = Math.max(6, Math.min(200, Math.round(px)));
    onWords(() => {
      document.execCommand('fontSize', false, '7');
      act.querySelectorAll('[style*="xxx-large"], font[size="7"]').forEach(n => { if (n.nodeName === 'FONT') { const s = document.createElement('span'); s.append(...n.childNodes); n.replaceWith(s); n = s; } n.style.fontSize = px + 'px'; });
    });
  }
  function onBlocks(fn) {
    if (!useRange()) return;
    snapshot();
    let list = blocks();
    if (!list.length) { // a short text: one block around it
      let d = act.children.length === 1 && act.firstChild.nodeName === 'DIV' ? act.firstChild : null;
      if (!d) { d = document.createElement('div'); d.append(...act.childNodes); act.appendChild(d); }
      list = [d];
    }
    fn(list); commit(act);
  }
  function list(x) {
    if (!act || act.dataset.multi !== '1') return;
    onBlocks(bs => {
      bs = bs.filter(b => !isLabel(b));
      const off = bs.every(b => b.tagName === 'UL' && b.classList.contains('pv-x') === x);
      let last = null;
      bs.forEach(b => {
        if (off) { b.replaceWith(...[...b.children].map(li => { const p = document.createElement('p'); p.append(...li.childNodes); return (last = p); })); return; }
        if (b.tagName === 'UL') { b.className = x ? 'pv-x' : ''; last = b; return; }
        const ul = document.createElement('ul'); if (x) ul.className = 'pv-x';
        let li = document.createElement('li'); ul.appendChild(li);
        [...b.childNodes].forEach(n => { if (n.nodeName === 'BR') { li = document.createElement('li'); ul.appendChild(li); } else li.appendChild(n); });
        [...ul.children].forEach(l => { if (!l.textContent && ul.children.length > 1) l.remove(); });
        b.replaceWith(ul); last = ul;
      });
      if (last) { const s = getSelection(); s.selectAllChildren(last); s.collapseToEnd(); }
    });
  }
  const STYLES = [
    ['Normal', null], ['Label', 'label'],
    ['Heading', { fontFamily: "'Century Gothic', Poppins, sans-serif", fontSize: '22px', fontWeight: '800', color: '#ffffff', lineHeight: '1.25' }],
    ['Big title', { fontFamily: 'Aldrich, sans-serif', fontSize: '28px', fontWeight: '400', color: '#ffffff', lineHeight: '1.2', textTransform: 'uppercase' }],
    ['Blue callout', { fontSize: '16px', fontWeight: '700', color: BLUE }],
    ['Small print', { fontSize: '12px', color: '#a7adb5' }],
  ];
  function setStyle(st) {
    onBlocks(bs => bs.forEach(b => {
      if (b.tagName === 'UL') { b.removeAttribute('style'); if (st && st !== 'label') Object.assign(b.style, st); return; }
      const label = st === 'label' && act.dataset.multi === '1';
      const n = document.createElement(label ? 'span' : b.parentElement === act && act.dataset.multi === '1' ? 'p' : 'div');
      if (label) n.className = 'pv-label';
      b.querySelectorAll('span[style]').forEach(s => s.replaceWith(...s.childNodes));
      n.append(...b.childNodes);
      if (st && st !== 'label') Object.assign(n.style, st);
      if (n.tagName === 'DIV' && !n.getAttribute('style')) b.replaceWith(...n.childNodes); else b.replaceWith(n);
    }));
  }
  function clearStyle() {
    if (!act || !act.isConnected) return;
    snapshot();
    const v = read(act), r = ref(act.dataset.ed);
    act.innerHTML = act.dataset.multi === '1' ? PRAProgram.textInner(v.plain) : esc(v.plain).replace(/\n/g, '<br>');
    if (r) commit(act);
  }
  const hex = (c) => { const m = String(c).match(/\d+(\.\d+)?/g); return m && !(m[3] === '0') ? '#' + m.slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join('') : ''; };
  function showState() {
    if (!act || !bar) return;
    const n = range && range.startContainer, at = n ? (n.nodeType === 1 ? n : n.parentElement) : act, c = getComputedStyle(at);
    const fam = c.fontFamily.replace(/['"]/g, '').split(',')[0].trim();
    bar.querySelector('[data-t=font] span').textContent = fam;
    const si = bar.querySelector('.pve-size'); if (document.activeElement !== si) si.value = Math.round(parseFloat(c.fontSize));
    bar.querySelector('[data-t=color] i').style.background = c.color === 'rgba(0, 0, 0, 0)' ? '#fff' : c.color;
    const on = (t, v) => bar.querySelector(`[data-t=${t}]`).classList.toggle('on', !!v);
    on('bold', Number(c.fontWeight) >= 600); on('italic', c.fontStyle === 'italic'); on('underline', document.queryCommandState('underline'));
    on('left', false); on('center', c.textAlign === 'center'); on('right', c.textAlign === 'right');
    const ul = at.closest('ul'); on('ul', ul && !ul.classList.contains('pv-x')); on('xs', ul && ul.classList.contains('pv-x'));
  }
  // Small popups under a toolbar button. They never take the caret out of the text.
  let pop = null;
  function closePop() { if (pop) { pop.remove(); pop = null; } }
  function openPop(anchor, html) {
    const again = pop && pop._for === anchor; closePop(); if (again) return null;
    pop = document.createElement('div'); pop.className = 'pve-pop'; pop._for = anchor; pop.innerHTML = html;
    document.body.appendChild(pop);
    const a = anchor.getBoundingClientRect();
    pop.style.top = (a.bottom + 6 + pop.offsetHeight < innerHeight ? a.bottom + 6 : Math.max(8, a.top - 6 - pop.offsetHeight)) + 'px'; pop.style.left = Math.max(8, Math.min(a.left, innerWidth - pop.offsetWidth - 8)) + 'px';
    pop.addEventListener('mousedown', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
    return pop;
  }
  function colorPop(anchor, cmd) {
    const p = openPop(anchor, `<div class="pve-cols">${COLORS.map(c => `<button type="button" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>
      <div class="pve-pop-row"><input type="color" value="${BLUE}"/><input type="text" class="hex" maxlength="7" placeholder="#009bff"/>${cmd === 'hiliteColor' ? '<button type="button" class="pve-b pve-pick" data-c="transparent">None</button>' : ''}</div>`);
    if (!p) return;
    p.querySelectorAll('[data-c]').forEach(b => { b.onclick = () => { exec(cmd, b.dataset.c); closePop(); }; });
    let first = true; // dragging in the color box is one undo step
    p.querySelector('[type=color]').oninput = (e) => { if (!first) past.pop(); first = false; exec(cmd, e.target.value); };
    p.querySelector('.hex').onkeydown = (e) => { if (e.key === 'Enter') { const v = '#' + e.target.value.replace('#', ''); if (/^#([0-9a-f]{3}){1,2}$/i.test(v)) { exec(cmd, v); closePop(); } } };
  }
  function optPop(anchor, opts, pick) { // [label, value, css]
    const p = openPop(anchor, opts.map(([l, , st], i) => `<button type="button" class="pve-opt" data-i="${i}" style="${esc(st || '')}">${esc(l)}</button>`).join(''));
    if (p) p.querySelectorAll('.pve-opt').forEach(b => { b.onclick = () => { closePop(); pick(opts[b.dataset.i][1]); }; });
  }
  function toolbar() {
    const b = (t, h, title) => `<button type="button" class="pve-b" data-t="${t}" title="${title}">${h}</button>`;
    const el = document.createElement('div');
    el.className = 'pve-bar';
    el.innerHTML = `<button type="button" class="pve-b pve-pick" data-t="style" title="Text style"><span>Style</span>▾</button>
      <button type="button" class="pve-b pve-pick" data-t="font" title="Font"><span>Font</span>▾</button>
      ${b('smaller', '−', 'Smaller')}<input class="pve-size" inputmode="numeric" title="Size"/>${b('bigger', '+', 'Bigger')}
      <span class="pve-sep"></span>${b('bold', '<b>B</b>', 'Bold')}${b('italic', '<i>I</i>', 'Italic')}${b('underline', '<u>U</u>', 'Underline')}
      <button type="button" class="pve-b" data-t="color" title="Color">A<i class="pve-sw" style="background:#fff"></i></button>${b('hilite', '<span style="background:#ffd43b;color:#000;padding:0 4px;border-radius:3px">A</span>', 'Highlight')}
      <span class="pve-sep"></span>${b('left', ICON.left, 'Left')}${b('center', ICON.center, 'Center')}${b('right', ICON.right, 'Right')}${b('line', '↕', 'Line spacing')}
      ${b('ul', ICON.ul, 'Bullets')}${b('xs', ICON.xs, 'Red X list')}${b('link', ICON.link, 'Link')}${b('clear', 'Clear', 'Back to the normal look')}
      <span class="pve-gap"></span>${b('fold', 'Close all', 'Close every card')}${b('unfold', 'Open all', 'Open every card')}`;
    const zoom = document.createElement('div');
    zoom.className = 'pve-zoom';
    zoom.innerHTML = `${b('zout', '−', 'Zoom out')}<button type="button" class="pve-b" data-t="zoom" title="Zoom" style="min-width:52px">100%</button>${b('zin', '+', 'Zoom in')}${b('fit', 'Fit', 'See the whole protocol')}`;
    zoom.addEventListener('mousedown', e => e.preventDefault());
    box.querySelector('.pve').appendChild(zoom);
    el.addEventListener('mousedown', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
    const cur = () => (range ? Math.round(parseFloat(getComputedStyle(range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement).fontSize)) : 16);
    const align = (v) => onBlocks(bs => bs.forEach(x => { x.style.textAlign = v; }));
    const center = () => { const r = view.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const does = {
      style: (a) => optPop(a, STYLES.map(([l, s]) => [l, s, s === 'label' ? `font-family:Aldrich;color:${BLUE};letter-spacing:.14em;text-transform:uppercase;font-size:12px` : s ? Object.entries(s).filter(([k]) => k !== 'lineHeight').map(([k, v]) => k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()) + ':' + v).join(';') : '']), setStyle),
      font: (a) => { PRAProgram.loadFonts(PRAProgram.fonts); optPop(a, FONTS.map(([l, v]) => [l, v, 'font-family:' + v]), v => exec('fontName', v)); },
      smaller: () => setSize(cur() - 1), bigger: () => setSize(cur() + 1),
      bold: () => exec('bold'), italic: () => exec('italic'), underline: () => exec('underline'),
      color: (a) => colorPop(a, 'foreColor'), hilite: (a) => colorPop(a, 'hiliteColor'),
      left: () => align('left'), center: () => align('center'), right: () => align('right'),
      line: (a) => optPop(a, ['1', '1.2', '1.4', '1.6', '1.8', '2', '2.5'].map(v => [v, v]), v => onBlocks(bs => bs.forEach(x => { x.style.lineHeight = v; }))),
      ul: () => list(false), xs: () => list(true), clear: clearStyle,
      link: (a) => {
        const p = openPop(a, '<div class="pve-pop-row" style="margin:0"><input type="url" placeholder="https://…"/><button type="button" class="pve-b pve-pick" data-ok>Add</button><button type="button" class="pve-b pve-pick" data-off>Remove</button></div>');
        if (!p) return;
        const i = p.querySelector('input'), go = () => { let v = i.value.trim(); if (v && !/^(https?:|mailto:)/i.test(v)) v = 'https://' + v; if (v) exec('createLink', v); closePop(); };
        const n = range && (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement).closest('a'); if (n) i.value = n.getAttribute('href') || '';
        p.querySelector('[data-ok]').onclick = go; p.querySelector('[data-off]').onclick = () => { exec('unlink'); closePop(); };
        i.onkeydown = e => { if (e.key === 'Enter') go(); }; i.focus();
      },
      fold: () => foldAll(false), unfold: () => foldAll(true),
      zout: () => zoomTo(z / 1.25, ...center()), zin: () => zoomTo(z * 1.25, ...center()), fit,
      zoom: (a) => optPop(a, [['25%', .25], ['50%', .5], ['75%', .75], ['100%', 1], ['150%', 1.5], ['200%', 2]], v => zoomTo(v, ...center())),
    };
    [el, zoom].forEach(n => n.addEventListener('click', e => { const t = e.target.closest('[data-t]'); if (t) { if (!['style', 'font', 'color', 'hilite', 'line', 'link', 'zoom'].includes(t.dataset.t)) closePop(); does[t.dataset.t](t); } }));
    const si = el.querySelector('.pve-size');
    si.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); si.blur(); } };
    si.onchange = () => { const v = parseFloat(si.value); if (v) setSize(v); };
    return el;
  }
  function foldAll(open) { stage.querySelectorAll('details.pv-block').forEach(d => { d.open = open; }); size(); }

  // ── Zoom and pan ────────────────────────────────────────────────────────
  // The page sits scaled inside a scrolling box, so panning is plain scrolling.
  const padX = () => view.clientWidth * .6, padY = () => view.clientHeight * .6;
  function size() {
    if (!view) return;
    const h = stage.offsetHeight;
    sizer.style.width = W * z + 2 * padX() + 'px'; sizer.style.height = h * z + 12 + padY() + 'px';
    stage.style.transform = `translate(${padX()}px, 12px) scale(${z})`;
  }
  function zoomTo(next, cx, cy) {
    next = Math.max(.04, Math.min(4, next));
    const r = view.getBoundingClientRect(), px = cx - r.left, py = cy - r.top;
    const x = (view.scrollLeft + px - padX()) / z, y = (view.scrollTop + py - 12) / z;
    z = next; size();
    view.scrollLeft = x * z + padX() - px; view.scrollTop = y * z + 12 - py;
    box.querySelector('[data-t=zoom]').textContent = Math.round(z * 100) + '%';
  }
  function fit() {
    const r = view.getBoundingClientRect();
    zoomTo(Math.min(1, (r.height - 24) / stage.offsetHeight, r.width / Math.min(W, 740)), r.left, r.top);
    view.scrollLeft = padX() - (view.clientWidth - W * z) / 2; view.scrollTop = 0;
  }
  function layout() {
    if (!view || !view.isConnected || !view.offsetParent) return;
    const mid = W ? (view.scrollLeft + view.clientWidth / 2 - padX()) / (W * z) : .5;
    const nav = document.getElementById('chat-app-bottom-bar'), end = nav && nav.offsetHeight ? nav.getBoundingClientRect().top : innerHeight;
    view.style.height = Math.max(340, end - view.getBoundingClientRect().top - 8) + 'px';
    W = Math.max(320, view.clientWidth); stage.style.width = W + 'px';
    size(); view.scrollLeft = mid * W * z + padX() - view.clientWidth / 2;
  }
  function wireView() {
    let trackpad = false, lastWheel = 0;
    view.addEventListener('wheel', e => {
      e.preventDefault(); closePop();
      if (e.timeStamp - lastWheel > 250) trackpad = !(e.wheelDeltaY && Math.abs(e.wheelDeltaY) % 120 === 0 && !e.deltaX);
      lastWheel = e.timeStamp;
      if (e.ctrlKey || e.metaKey) zoomTo(z * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * .01), e.clientX, e.clientY);
      else if (e.shiftKey || trackpad) { const side = Math.abs(e.deltaX) > Math.abs(e.deltaY) * .5 && !e.shiftKey; view.scrollTop += e.shiftKey ? e.deltaY || e.deltaX : e.deltaY; if (side) view.scrollLeft += e.deltaX; }
      else zoomTo(z * (e.deltaY < 0 ? 1.12 : 1 / 1.12), e.clientX, e.clientY);
    }, { passive: false });
    // Drag anywhere that isn't a text or a control; middle button or Space + drag anywhere.
    let space = false, moved = false;
    addEventListener('keydown', e => { if (e.code === 'Space' && !typingIn(e.target)) { space = true; if (view && view.offsetParent && e.target === document.body) e.preventDefault(); } });
    addEventListener('keyup', e => { if (e.code === 'Space') space = false; });
    view.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') return;
      moved = false;
      const free = !e.target.closest('[data-ed], button, a, input, video, iframe, .inplace-tools, .pv-timer, .pra-vp, .pv-yt');
      if (!(e.button === 1 || (e.button === 0 && (space || free)))) return;
      const r = view.getBoundingClientRect();
      if (e.clientX > r.left + view.clientWidth || e.clientY > r.top + view.clientHeight) return; // the scrollbars
      if (e.button === 1 || space) e.preventDefault();
      const x = e.clientX, y = e.clientY, sx = view.scrollLeft, sy = view.scrollTop;
      const move = ev => {
        if (!moved && Math.hypot(ev.clientX - x, ev.clientY - y) < 4) return;
        if (!moved) { moved = true; getSelection().removeAllRanges(); document.body.style.userSelect = 'none'; }
        ev.preventDefault(); view.scrollLeft = sx - (ev.clientX - x); view.scrollTop = sy - (ev.clientY - y);
      };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); document.body.style.userSelect = ''; setTimeout(() => { moved = false; }, 0); };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    }, true);
    view.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
    view.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); } }, true);
    let pinch = null;
    const two = (t) => ({ d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
    view.addEventListener('touchstart', e => { pinch = e.touches.length === 2 ? { ...two(e.touches), z } : null; }, { passive: true });
    view.addEventListener('touchmove', e => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault(); const n = two(e.touches);
      zoomTo(pinch.z * n.d / pinch.d, n.x, n.y); view.scrollLeft -= n.x - pinch.x; view.scrollTop -= n.y - pinch.y; pinch.x = n.x; pinch.y = n.y;
    }, { passive: false });
    ['gesturestart', 'gesturechange'].forEach(t => view.addEventListener(t, e => e.preventDefault()));
  }
  const typingIn = (t) => !!(t && t.closest && t.closest('input, textarea, [contenteditable="true"]'));

  // ── Changing what is on the page ────────────────────────────────────────
  const heads = () => linearStepOrder(steps).filter(s => s.type === 'day' || s.type === 'section');
  function change(fn) { snapshot(); fn(); markTemplateDirty(); refresh(); }
  function headOf(id) { let c = steps.find(s => s.id === id), n = 0; while (c && c.type !== 'day' && c.type !== 'section' && n++ < 1000) c = steps.find(s => s.id === c.parentId); return c; }
  function insideGroup(id) { // an accordion and everything in it
    const ch = chainBelow(headOf(id).id), i = ch.findIndex(s => s.id === id); let j = i + 1;
    while (j < ch.length && ch[j].type !== 'group') j++;
    return { ch, i, j };
  }
  function insertAfter(id, step) {
    const next = steps.find(s => s.parentId === id && s.isBranchRoot);
    steps.push({ id: newId(), ...step, parentId: id, isBranchRoot: true });
    if (next) next.parentId = steps[steps.length - 1].id;
    return steps[steps.length - 1];
  }
  const TYPES = [
    ['Text', () => ({ type: 'text', content: '' })], ['Video', 'video'], ['Picture', 'image'],
    ['Levels (treasure chest)', () => ({ type: 'levels', title: 'The path to the …', lockedCount: 9, finalName: 'Pinnacle move' })],
    ['Button', () => ({ type: 'cta', agitate: '', solve: '', buttonText: 'Book My Body Mastery Call', url: ctaUrl(), srcTag: 'protocol' })],
    ['Accordion', () => ({ type: 'group', title: 'New accordion', num: '', numLabel: '' })],
    ['Timer', () => ({ type: 'timer', rounds: 5, workSeconds: 60, restSeconds: 30 })], ['YouTube video', 'youtube'],
  ];
  const ctaUrl = () => (steps.find(s => s.type === 'cta' && s.url) || {}).url || '';
  function addMenu(anchor, afterId) {
    PRAMenu.open(anchor, { items: TYPES.map(([label], i) => ({ value: String(i), label })), onPick: it => {
      const t = TYPES[Number(it.value)][1];
      const put = (step) => { let made; change(() => { made = insertAfter(afterId, step); }); focusStep(made.id); };
      if (typeof t === 'function') put(t());
      else if (t === 'image') openImagePanel({ apply: id => put({ type: 'image', driveFileId: id }) });
      else openVideoPanel({ apply: c => put(c.youtubeId ? { type: 'youtube', youtubeId: c.youtubeId, title: c.title || '' } : { type: 'video', driveFileId: c.driveFileId, name: c.name || 'Video' }) }, t === 'youtube' ? 'youtube' : undefined);
    } });
  }
  function focusStep(id) {
    const el = stage.querySelector(`[data-step-id="${CSS.escape(id)}"]`);
    if (!el) return;
    if (el.tagName === 'DETAILS') el.open = true;
    const t = el.querySelector('[data-ed]'); if (t) t.focus();
    el.scrollIntoView({ block: 'nearest' });
  }
  function newCard(bonus) {
    let made;
    change(() => {
      const hs = heads(), days = hs.filter(h => h.type === 'day'), n = days.filter(d => !!d.bonus === bonus).length + 1;
      made = { id: newId(), type: 'day', title: bonus ? 'New bonus' : 'New day', category: '', dayNumber: 1e6, ...(bonus ? { bonus: true, chip: 'BONUS' } : { dayNumber: n }), parentId: hs.length ? hs[hs.length - 1].id : null, isBranchRoot: false };
      steps.push(made); renumber();
    });
    const d = stage.querySelector(`[data-k="d:${CSS.escape(made.id)}"]`);
    if (d) { d.open = true; d.querySelector('.pv-head-title').focus(); }
  }
  // Days count 1, 2, 3… and the bonuses carry on after them.
  function renumber() {
    const days = steps.filter(s => s.type === 'day').sort((a, b) => a.dayNumber - b.dayNumber);
    [...days.filter(d => !d.bonus), ...days.filter(d => d.bonus)].forEach((d, i) => { d.dayNumber = i + 1; });
  }
  function moveCard(id, by) {
    const d = steps.find(s => s.id === id), peers = steps.filter(s => s.type === 'day' && !s.bonus === !d.bonus).sort((a, b) => a.dayNumber - b.dayNumber);
    const o = peers[peers.indexOf(d) + by]; if (!o) return;
    change(() => { const n = d.dayNumber; d.dayNumber = o.dayNumber; o.dayNumber = n; });
  }
  function deleteCard(id) {
    change(() => {
      const gone = new Set([id]);
      for (let grew = true; grew;) { grew = false; steps.forEach(s => { if (!gone.has(s.id) && gone.has(s.parentId) && s.type !== 'day' && s.type !== 'section') { gone.add(s.id); grew = true; } }); }
      const d = steps.find(s => s.id === id);
      steps.forEach(s => { if (!gone.has(s.id) && gone.has(s.parentId)) { s.parentId = d.parentId; s.isBranchRoot = d.isBranchRoot; } });
      steps = steps.filter(s => !gone.has(s.id)); renumber();
    });
  }
  const levelsObj = (key) => key.startsWith('b:') ? (bumpDraft(key.slice(2)).levels || (bumpDraft(key.slice(2)).levels = {})) : steps.find(s => s.id === key);
  function click(e) {
    const ed = e.target.closest('[data-ed]');
    if (ed) { if (ed.closest('summary')) e.preventDefault(); return; }
    const b = e.target.closest('[data-act]');
    if (!b || !stage.contains(b) || b.closest('.pv-timer')) return;
    e.preventDefault(); e.stopPropagation();
    const a = b.dataset.act, card = b.closest('[data-step-id]'), id = card && card.dataset.stepId, st = id && steps.find(s => s.id === id);
    const lv = b.closest('[data-levels]'), mv = b.closest('[data-mi]'), bk = b.closest('[data-bump]')?.dataset.bump, dayId = b.closest('[data-day-tools]')?.dataset.dayTools;
    const move = () => bumpDraft(bk).moves[Number(mv.dataset.mi)];
    if (a === 'video') {
      if (lv) openVideoPanel({ noYoutube: true, apply: c => change(() => { levelsObj(lv.dataset.levels).driveFileId = c.driveFileId; }) });
      else if (mv) openVideoPanel({ noYoutube: true, apply: c => change(() => { const m = move(); if ('driveFileId' in m && !('clip' in m)) m.driveFileId = c.driveFileId; else { m.clip = c.driveFileId; delete m.driveFileId; } }) });
      else openVideoPanel(id);
    }
    else if (a === 'lvx') change(() => { delete levelsObj(lv.dataset.levels).driveFileId; });
    else if (a === 'lvless' || a === 'lvmore') change(() => { const o = levelsObj(lv.dataset.levels); o.lockedCount = Math.max(1, Math.min(12, PRAProgram.levelCount(o) + (a === 'lvmore' ? 1 : -1))); });
    else if (a === 'lvnames') { const on = b.closest('.pv-levels').classList.toggle('pve-names'); b.textContent = on ? 'Show the chest' : 'Show level names'; }
    else if (a === 'image') openImagePanel({ apply: f => change(() => { st.driveFileId = f; }) });
    else if (a === 'moveimg') { const f = b.closest('[data-img-field]').dataset.imgField; openImagePanel({ apply: x => change(() => { move()[f] = x; }) }); }
    else if (a === 'moveimgx') change(() => { delete move()[b.closest('[data-img-field]').dataset.imgField]; });
    else if (a === 'edit') { pendingInlineCard = null; openStepEditor(st); }
    else if (a === 'add') addMenu(b, st.type === 'group' ? (() => { const g = insideGroup(id); return g.ch[g.j - 1].id; })() : id);
    else if (a === 'addend') { const ch = chainBelow(b.dataset.headId); addMenu(b, ch.length ? ch[ch.length - 1].id : b.dataset.headId); }
    else if (a === 'addgroup') { let n; const g = insideGroup(id); change(() => { n = insertAfter(g.ch[g.j - 1].id, { type: 'group', title: 'New accordion', num: /^\d+$/.test(st.num || '') ? String(Number(st.num) + 1).padStart(st.num.length, '0') : '', numLabel: st.numLabel || '' }); }); focusStep(n.id); }
    else if (a === 'up' || a === 'down') {
      const { ch, i, j } = insideGroup(id), ids = ch.map(s => s.id), part = ids.slice(i, j);
      const gs = ch.map((s, k) => (s.type === 'group' ? k : -1)).filter(k => k >= 0), at = gs.indexOf(i);
      if (a === 'up' ? at < 1 : at === gs.length - 1) return;
      const rest = ids.filter(x => !part.includes(x)), to = a === 'up' ? gs[at - 1] : (gs[at + 2] ?? ids.length) - part.length;
      change(() => { rest.splice(to, 0, ...part); rechain(headOf(id).id, rest); });
    }
    else if (a === 'x') {
      if (mv) change(() => { bumpDraft(bk).moves.splice(Number(mv.dataset.mi), 1); });
      else if (st.type === 'group') change(() => { const { ch, i, j } = insideGroup(id), h = headOf(id).id, gone = ch.slice(i, j).map(s => s.id); rechain(h, ch.map(s => s.id).filter(x => !gone.includes(x))); steps = steps.filter(s => !gone.includes(s.id)); });
      else deleteStepInPlace(id);
    }
    else if (a === 'dayup' || a === 'daydown') moveCard(dayId, a === 'dayup' ? -1 : 1);
    else if (a === 'dayx') deleteCard(dayId);
    else if (a === 'newday' || a === 'newbonus') newCard(a === 'newbonus');
    else if (a === 'newmove') change(() => { const o = bumpDraft(bk); if (!Array.isArray(o.moves)) o.moves = []; o.moves.push({ move: 'New move', clip: '', how: '', why: '' }); });
    else if (a === 'diag') addDiag(bk, Number(b.closest('[data-mi]').dataset.mi));
  }
  function addDiag(key, mi) {
    change(() => { const m = bumpDraft(key).moves[mi]; if (!Array.isArray(m.diagnosis)) m.diagnosis = []; m.diagnosis.push('✕ '); });
    const li = [...stage.querySelectorAll(`[data-bump="${CSS.escape(key)}"] [data-mi="${mi}"] [data-diag-i]`)].pop(); if (li) li.focus();
  }
  function sortables() {
    if (!window.Sortable) return;
    stage.querySelectorAll('.pv-body[data-head], .pv-group > .pv-body').forEach(b => {
      if (b._pveSort) return;
      b._pveSort = Sortable.create(b, {
        handle: '.inplace-drag', draggable: '.pv-step', animation: 120, group: 'pve',
        onEnd: ev => {
          if (ev.from === ev.to && ev.oldIndex === ev.newIndex) return;
          const outer = [...new Set([ev.from, ev.to].map(x => x.closest('.pv-body[data-head]')))];
          const chain = new Set(outer.flatMap(o => chainBelow(o.dataset.head).map(s => s.id)));
          stage._pvHtml.clear(); // the drag moved real elements: redraw these cards from the draft
          change(() => outer.forEach(o => rechain(o.dataset.head, [o.dataset.lead, ...[...o.querySelectorAll('[data-step-id]')].map(x => x.dataset.stepId)].filter(x => x && chain.has(x)))));
        },
      });
    });
  }

  // ── Typing ──────────────────────────────────────────────────────────────
  function wireTyping() {
    stage.addEventListener('beforeinput', e => { if (e.target.closest('[data-ed]') && !muteBurst) typing(); });
    stage.addEventListener('input', e => { const el = e.target.closest('[data-ed]'); if (el && !muteBurst) commit(el); });
    stage.addEventListener('keydown', e => {
      const el = e.target.closest('[data-ed]');
      if (!el) return;
      if (e.key === 'Escape') { el.blur(); return; }
      if (e.key !== 'Enter' || e.isComposing) return;
      const mode = el.dataset.multi;
      if (!mode) {
        e.preventDefault();
        if (el.dataset.diagI != null) addDiag(el.closest('[data-bump]').dataset.bump, Number(el.closest('[data-mi]').dataset.mi));
        else el.blur();
      } else if (mode === 'lines') { e.preventDefault(); document.execCommand('insertLineBreak'); }
      else {
        const n = getSelection().anchorNode, lab = n && (n.nodeType === 1 ? n : n.parentElement).closest('.pv-label');
        if (!lab || e.shiftKey) return; // new paragraph / bullet: the browser's own
        e.preventDefault(); typing();
        const p = document.createElement('p'); p.innerHTML = '<br>'; lab.after(p);
        getSelection().collapse(p, 0); commit(el);
      }
    });
    // Space inside a card's title types a space; it must not open or close the card.
    stage.addEventListener('keyup', e => { if (e.key === ' ' && e.target.closest('summary [data-ed]')) e.preventDefault(); });
    stage.addEventListener('paste', e => {
      const el = e.target.closest('[data-ed]'); if (!el) return;
      e.preventDefault();
      const t = e.clipboardData.getData('text/plain').replace(/\r/g, '');
      if (!el.dataset.multi) document.execCommand('insertText', false, t.replace(/\s*\n\s*/g, ' '));
      else if (el.dataset.multi === '1' && /\n/.test(t)) document.execCommand('insertHTML', false, PRAProgram.textInner(t));
      else document.execCommand('insertText', false, t);
    });
    stage.addEventListener('drop', e => { if (e.target.closest('[data-ed]')) e.preventDefault(); });
    stage.addEventListener('focusin', e => { const el = e.target.closest('[data-ed]'); if (el) { act = el; document.execCommand('defaultParagraphSeparator', false, 'p'); } });
    stage.addEventListener('focusout', e => {
      endBurst();
      const el = e.target.closest('[data-ed]'); if (!el) return;
      if (!el.textContent.trim() && !el.querySelector('img')) el.innerHTML = '';
      if (el.dataset.diagI != null && !el.textContent.trim()) { // an emptied fault line goes away
        const key = el.closest('[data-bump]').dataset.bump, mi = Number(el.closest('[data-mi]').dataset.mi), i = Number(el.dataset.diagI);
        setTimeout(() => { const m = bumpDraft(key).moves[mi]; if (m && m.diagnosis && !String(m.diagnosis[i] || '').replace('✕', '').trim() && i < m.diagnosis.length) { dropIndex(m, 'diagnosis', i); markTemplateDirty(); refresh(); } });
      }
    });
    stage.addEventListener('click', click);
    stage.addEventListener('toggle', () => size(), true);
    stage.addEventListener('loadedmetadata', e => learnShape(e.target), true);
  }

  // ── Opening ─────────────────────────────────────────────────────────────
  const isOpen = (id) => !!stage && stage.isConnected && openId === id;
  function open(container, id, programInfo) {
    css(); closePop();
    box = container; openId = id; info = programInfo; baseSettings = programInfo.settings || {};
    past = []; future = []; act = range = null; z = 1; W = 0;
    box.innerHTML = '<div class="pve"><div class="pve-view"><div class="pve-sizer"><div class="pve-stage"></div></div></div></div>';
    view = box.querySelector('.pve-view'); sizer = box.querySelector('.pve-sizer'); stage = box.querySelector('.pve-stage');
    bar = toolbar(); view.before(bar);
    wireView(); wireTyping(); refresh(); layout(); buttons();
    view.scrollLeft = padX() - (view.clientWidth - W) / 2; view.scrollTop = 0;
    new ResizeObserver(size).observe(stage);
    new ResizeObserver(layout).observe(box);
  }
  addEventListener('resize', layout);
  document.addEventListener('selectionchange', keepRange);
  document.addEventListener('mousedown', e => { if (pop && !pop.contains(e.target) && !pop._for.contains(e.target)) closePop(); }, true);
  document.addEventListener('keydown', e => {
    if (!view || !view.offsetParent || !(e.ctrlKey || e.metaKey)) return;
    const r = view.getBoundingClientRect(), c = [r.left + r.width / 2, r.top + r.height / 2];
    if (e.key === 's') { e.preventDefault(); publishTemplateDraft(); }
    else if (e.key === '0') { e.preventDefault(); zoomTo(1, ...c); }
    else if (e.key === '=' || e.key === '+') { e.preventDefault(); zoomTo(z * 1.25, ...c); }
    else if (e.key === '-') { e.preventDefault(); zoomTo(z / 1.25, ...c); }
  });

  // ── Google Drive browser in the video panel ─────────────────────────────
  const FOLDER_SVG = '<svg viewBox="0 0 24 24" fill="none"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
  let drive = null, driveRun = 0;
  function mountDrive() {
    if (drive) return drive;
    css();
    const body = document.querySelector('#videoModal .vp-body[data-body="drive"]');
    body.innerHTML = '<input class="pra-input" placeholder="Search folders and videos…" autocomplete="off" style="margin-bottom:10px;flex-shrink:0"/><div class="vp-crumbs"></div><div class="vp-drive"><div class="vp-folders"></div><div class="vp-files"></div></div>';
    const input = body.querySelector('input'); let t = 0;
    input.oninput = () => { clearTimeout(t); t = setTimeout(() => load(input.value.trim() ? { q: input.value.trim() } : { folder: folderNow() }), 250); };
    drive = { body, input, crumbs: body.querySelector('.vp-crumbs'), folders: body.querySelector('.vp-folders'), files: body.querySelector('.vp-files') };
    body.addEventListener('click', e => {
      const f = e.target.closest('[data-folder]'), v = e.target.closest('.video-result');
      if (f) { input.value = ''; try { localStorage.setItem('pra-drive-folder', f.dataset.folder); } catch {} load({ folder: f.dataset.folder }); }
      else if (v) applyVideoChoice({ driveFileId: v.dataset.id, name: v.dataset.name });
    });
    return drive;
  }
  const folderNow = () => { try { return localStorage.getItem('pra-drive-folder') || ''; } catch { return ''; } };
  const near = (p) => { const a = p.split(' / '); return (a.length > 2 ? '… / ' : '') + a.slice(-2).join(' / '); };
  async function load(want, token) {
    const run = ++driveRun, d = mountDrive();
    if (!token) { d.folders.innerHTML = d.files.innerHTML = '<div class="pra-muted" style="font-size:.82rem">Loading…</div>'; if (want.q) d.crumbs.innerHTML = `<b>Results for “${esc(want.q)}”</b>`; }
    const r = await fetch('/api/chat/training-protocol/drive-browse?' + new URLSearchParams({ ...want, ...(token ? { pageToken: token } : {}) })).catch(() => null);
    const x = r ? await r.json().catch(() => ({})) : {};
    if (run !== driveRun) return;
    if (!r || !r.ok) {
      if (want.folder) { try { localStorage.removeItem('pra-drive-folder'); } catch {} return load({ folder: '' }); }
      d.folders.innerHTML = ''; d.files.innerHTML = `<div class="pra-muted" style="font-size:.82rem">${esc(x.error || 'Google Drive did not answer.')}</div>`; return;
    }
    const cards = x.files.map(f => `<div class="video-result" data-id="${esc(f.id)}" data-name="${esc(f.name)}" title="${esc(f.name)}"><div class="video-result-thumb"><img loading="lazy" src="/api/chat/media/${esc(f.id)}?thumb=1" alt="" onerror="this.remove()"/><div class="play-icon">▶</div></div><div class="video-result-name">${esc(f.name)}</div>${f.path ? `<small title="${esc(f.path)}">${esc(near(f.path))}</small>` : ''}</div>`).join('');
    if (!token) {
      if (!want.q) d.crumbs.innerHTML = ['<button type="button" data-folder="">Google Drive</button>', ...x.path.map((p, i) => (i === x.path.length - 1 ? `<b>${esc(p.name)}</b>` : `<button type="button" data-folder="${esc(p.id)}">${esc(p.name)}</button>`))].join('<span class="pra-muted">/</span>');
      d.folders.innerHTML = `<div class="vp-head">Folders</div>${x.folders.map(f => `<button type="button" class="vp-folder" data-folder="${esc(f.id)}">${FOLDER_SVG}<span>${esc(f.name)}${f.path || f.library || f.shared ? `<small title="${esc(f.path || '')}">${esc(f.path ? near(f.path) : f.library ? 'Video library' : 'Shared with me')}</small>` : ''}</span></button>`).join('') || '<div class="pra-muted" style="font-size:.8rem">No folders here.</div>'}`;
      d.files.innerHTML = `<div class="vp-head">Videos</div><div class="vp-grid">${cards || '<div class="pra-muted" style="font-size:.8rem">No videos here.</div>'}</div>`;
      d.files.scrollTop = d.folders.scrollTop = 0;
    } else d.files.querySelector('.vp-grid').insertAdjacentHTML('beforeend', cards);
    if (x.nextPageToken) {
      const end = document.createElement('div'); end.style.height = '1px'; d.files.appendChild(end);
      const io = new IntersectionObserver(en => { if (en.some(i => i.isIntersecting)) { io.disconnect(); end.remove(); if (run === driveRun) load(want, x.nextPageToken); } }); io.observe(end);
    }
  }
  const showDrive = () => { mountDrive(); if (!drive.files.firstChild) load({ folder: folderNow() }); };

  window.PVEditor = { open, isOpen, refresh, snapshot, undo: undoEdit, redo: redoEdit, layout, showDrive };
})();
