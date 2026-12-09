// ── FlipSide Group Call (webinar) ─────────────────────────────────────────
// Lee 2026-12-08. Loaded by chat.html after its own script, so it uses that
// page's globals (me, isStaffMe, escapeHtml, bulkSelected, activeConvoId,
// refreshThread, callMediaOptions, isPhoneCallDevice).
//
// One Daily room, our own UI. Shared settings live in Daily's meeting
// session state (written by staff, read by everyone, late joiners too):
//   layout   'gallery' | 'speaker'
//   speaker  'host' | 'auto' (whoever talks) | <userId>
//   audio    'open' (everyone unmuted) | 'muted' (muted, can unmute) | 'locked' (muted, can't unmute)
//   cams     'on' | 'off'
//   chatOn   true | false   (off: students can't see or type; staff still can)
//   talkers  [userId]       (allowed to talk while audio is locked)
//   coHosts  [userId]
// One-off commands go by app-message: mute / allow / remove / end / chat.
// Raised hands are each person's own Daily userData ({ hand: ms }).
// The recording follows the shared layout: gallery = grid, speaker = big
// speaker + strip at the bottom. Expanding the strip into a full gallery on
// your own screen never changes the recording.
(function () {
  const GCAPI = '/api/chat/group-calls';
  const PAGE_DESKTOP = 25, PAGE_PHONE = 6;
  const DEFAULT_STATE = { layout: 'speaker', speaker: 'host', audio: 'muted', cams: 'on', chatOn: true, talkers: [], coHosts: [] };
  const ICON = {
    mic: '<path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Z" stroke="currentColor" stroke-width="1.7"/><path d="M6 11a6 6 0 0 0 12 0M12 19v2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    micOff: '<path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Z" stroke="currentColor" stroke-width="1.7"/><path d="M6 11a6 6 0 0 0 12 0M12 19v2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M4 4l16 16" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
    cam: '<rect x="2.5" y="6.5" width="13" height="11" rx="2.4" stroke="currentColor" stroke-width="1.7"/><path d="M15.5 10.3l5-2.9v9.2l-5-2.9" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    camOff: '<rect x="2.5" y="6.5" width="13" height="11" rx="2.4" stroke="currentColor" stroke-width="1.7"/><path d="M15.5 10.3l5-2.9v9.2l-5-2.9" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M3 3l18 18" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
    hand: '<path d="M8 11V5.5a1.5 1.5 0 0 1 3 0V10m0-5.5V4a1.5 1.5 0 0 1 3 0v6m0-4.5a1.5 1.5 0 0 1 3 0V12m0-3.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.2a6 6 0 0 1-4.6-2.2L4.6 15.5a1.6 1.6 0 0 1 2.4-2.1L8 14.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    chat: '<path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17.5H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    people: '<circle cx="9" cy="8.5" r="3.2" stroke="currentColor" stroke-width="1.7"/><path d="M3 19.5c.6-3.2 3-5 6-5s5.4 1.8 6 5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="17" cy="9.5" r="2.4" stroke="currentColor" stroke-width="1.6"/><path d="M16.5 14.6c2.3.2 4 1.7 4.5 4.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    share: '<rect x="2.5" y="4" width="19" height="13" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M8 21h8M12 17v4M12 13.5V7.5m-3 3 3-3 3 3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" stroke="currentColor" stroke-width="1.7"/>',
    unlock: '<rect x="5" y="10.5" width="14" height="10" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M8 10.5V8a4 4 0 0 1 7.6-1.7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    switchCam: '<path d="M4 8a8 8 0 0 1 13.5-4.5L20 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M20 3v4h-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 16a8 8 0 0 1-13.5 4.5L4 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M4 21v-4h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    min: '<path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
    end: '<path d="M4 14c5.5-4.7 10.5-4.7 16 0" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path d="M9 14.3l-1.4 3.4a1 1 0 0 0 .5 1.3c1 .4 2.6.8 3.9.8s2.9-.4 3.9-.8a1 1 0 0 0 .5-1.3L15 14.3" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>',
    gallery: '<rect x="3" y="3.5" width="8" height="7" rx="1.5" stroke="currentColor" stroke-width="1.7"/><rect x="13" y="3.5" width="8" height="7" rx="1.5" stroke="currentColor" stroke-width="1.7"/><rect x="3" y="13.5" width="8" height="7" rx="1.5" stroke="currentColor" stroke-width="1.7"/><rect x="13" y="13.5" width="8" height="7" rx="1.5" stroke="currentColor" stroke-width="1.7"/>',
    speaker: '<rect x="3" y="3" width="18" height="12" rx="1.8" stroke="currentColor" stroke-width="1.7"/><rect x="3" y="17" width="5" height="4" rx="1" stroke="currentColor" stroke-width="1.5"/><rect x="9.5" y="17" width="5" height="4" rx="1" stroke="currentColor" stroke-width="1.5"/><rect x="16" y="17" width="5" height="4" rx="1" stroke="currentColor" stroke-width="1.5"/>',
    expand: '<path d="M6 15l6-6 6 6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
    more: '<circle cx="5" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="19" cy="12" r="1.7" fill="currentColor"/>',
    group: '<circle cx="12" cy="8" r="3" stroke="currentColor" stroke-width="1.7"/><circle cx="5" cy="10" r="2.2" stroke="currentColor" stroke-width="1.5"/><circle cx="19" cy="10" r="2.2" stroke="currentColor" stroke-width="1.5"/><path d="M6.5 19.5c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8M1.5 17.5c.4-1.9 1.7-3 3.5-3M22.5 17.5c-.4-1.9-1.7-3-3.5-3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  };
  const svg = (k, s = 20) => `<svg viewBox="0 0 24 24" fill="none" width="${s}" height="${s}">${ICON[k]}</svg>`;
  const esc = (s) => (window.escapeHtml ? window.escapeHtml(s) : String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const isPhone = () => window.matchMedia('(max-width: 760px)').matches;

  // ── Styles ──
  const css = document.createElement('style');
  css.textContent = `
  .gc-screen { position: fixed; inset: 0; z-index: 10000; display: none; flex-direction: column; background: #07070b; color: #fff; font-family: var(--font-primary, "Century Gothic", Poppins, sans-serif); }
  .gc-screen.show { display: flex; }
  .gc-top { display: flex; align-items: center; gap: 10px; padding: max(10px, env(safe-area-inset-top)) 14px 8px; flex-shrink: 0; }
  .gc-title { font-size: 1rem; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gc-sub { color: var(--pra-dim, #8b929c); font-size: .76rem; white-space: nowrap; }
  .gc-rec { display: none; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px; background: rgba(255,59,48,.16); border: 1px solid rgba(255,59,48,.6); color: #ff5c52; font-size: .7rem; font-weight: 800; letter-spacing: .08em; }
  .gc-rec.on { display: inline-flex; }
  .gc-rec i { width: 8px; height: 8px; border-radius: 50%; background: #ff3b30; animation: gcBlink 1.4s infinite; }
  @keyframes gcBlink { 50% { opacity: .25; } }
  .gc-pill { padding: 3px 9px; border-radius: 999px; border: 1px solid #2b2d36; color: #aab; font-size: .7rem; white-space: nowrap; }
  .gc-body { flex: 1; display: flex; min-height: 0; }
  .gc-stage { flex: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; padding: 0 8px; gap: 6px; }
  .gc-main { flex: 1; min-height: 0; position: relative; display: flex; }
  .gc-grid { flex: 1; display: grid; gap: 6px; min-height: 0; align-content: center; }
  .gc-tile { position: relative; background: #14141b; border-radius: 12px; overflow: hidden; display: flex; align-items: center; justify-content: center; min-height: 0; min-width: 0; aspect-ratio: 16 / 9; border: 2px solid transparent; }
  .gc-grid .gc-tile { width: 100%; }
  .gc-tile.talking { border-color: #22c55e; }
  .gc-tile video { width: 100%; height: 100%; object-fit: cover; background: #000; }
  .gc-tile.screen video, .gc-big .gc-tile video { object-fit: contain; }
  .gc-tile .gc-av { display: none; width: 30%; max-width: 84px; aspect-ratio: 1; border-radius: 50%; background: rgba(0,155,255,.16); color: #009bff; align-items: center; justify-content: center; font-size: 1.4rem; font-weight: 800; }
  .gc-tile.novid video { display: none; }
  .gc-tile.novid .gc-av { display: flex; }
  .gc-name { position: absolute; left: 6px; bottom: 6px; max-width: calc(100% - 12px); display: flex; align-items: center; gap: 4px; font-size: .72rem; background: rgba(0,0,0,.6); padding: 2px 8px; border-radius: 999px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .gc-name svg { flex-shrink: 0; }
  .gc-name .gc-muted { color: #ff5c52; display: inline-flex; }
  .gc-handflag { position: absolute; top: 6px; left: 6px; display: none; padding: 3px 7px; border-radius: 999px; background: #ffb020; color: #111; }
  .gc-tile.hand .gc-handflag { display: inline-flex; }
  .gc-tmenu { position: absolute; top: 6px; right: 6px; width: 30px; height: 30px; border-radius: 50%; border: none; background: rgba(0,0,0,.6); color: #fff; display: none; align-items: center; justify-content: center; cursor: pointer; }
  .gc-screen.host .gc-tile:hover .gc-tmenu, .gc-screen.host.touch .gc-tile .gc-tmenu { display: flex; }
  .gc-big { flex: 1; display: flex; min-height: 0; }
  .gc-big .gc-tile { flex: 1; aspect-ratio: auto; }
  .gc-speakerchip { position: absolute; top: 8px; left: 8px; z-index: 2; display: none; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; background: rgba(0,0,0,.65); border: 1px solid #39b2ff; color: #fff; font: inherit; font-size: .78rem; cursor: pointer; }
  .gc-screen.host .gc-speakerchip.show { display: inline-flex; }
  .gc-strip { flex-shrink: 0; display: flex; align-items: center; gap: 6px; }
  .gc-strip-row { flex: 1; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: thin; min-width: 0; }
  .gc-strip-row .gc-tile { flex: 0 0 auto; height: 86px; width: auto; }
  .gc-strip-btn, .gc-pagebtn { flex-shrink: 0; display: flex; align-items: center; gap: 6px; padding: 8px 12px; border-radius: 10px; border: 1px solid #2b2d36; background: #14141b; color: #cfd3da; font: inherit; font-size: .74rem; cursor: pointer; }
  .gc-strip-btn:hover, .gc-pagebtn:hover:not(:disabled) { border-color: #009bff; color: #fff; }
  .gc-pagebtn:disabled { opacity: .35; cursor: default; }
  .gc-pager { display: none; justify-content: center; align-items: center; gap: 10px; font-size: .74rem; color: #8b929c; flex-shrink: 0; }
  .gc-pager.show { display: flex; }
  .gc-side { width: 330px; flex-shrink: 0; display: none; flex-direction: column; border-left: 1px solid #1f2029; background: #0c0c12; min-height: 0; }
  .gc-side.show { display: flex; }
  .gc-side-tabs { display: flex; align-items: center; gap: 4px; padding: 8px; border-bottom: 1px solid #1f2029; }
  .gc-side-tabs button { flex: 1; padding: 8px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: #8b929c; font: inherit; font-size: .78rem; font-weight: 700; cursor: pointer; }
  .gc-side-tabs button.on { background: #16161e; border-color: #2b2d36; color: #fff; }
  .gc-side-tabs .gc-side-x { flex: 0 0 auto; padding: 6px 10px; font-size: 1.1rem; }
  .gc-chatsw { display: none; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 12px; border-bottom: 1px solid #1f2029; font-size: .76rem; color: #cfd3da; }
  .gc-screen.host .gc-chatsw { display: flex; }
  .gc-switch { position: relative; width: 40px; height: 22px; border-radius: 999px; border: none; background: #333642; cursor: pointer; flex-shrink: 0; transition: background .15s; }
  .gc-switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: left .15s; }
  .gc-switch.on { background: #009bff; }
  .gc-switch.on::after { left: 21px; }
  .gc-msgs { flex: 1; overflow-y: auto; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; min-height: 0; }
  .gc-msg { font-size: .82rem; line-height: 1.4; word-wrap: break-word; }
  .gc-msg b { color: #39b2ff; font-weight: 700; margin-right: 4px; }
  .gc-msg.staffonly b::after { content: ' (staff only)'; color: #ffb020; font-weight: 400; font-size: .7rem; }
  .gc-msgs-empty { color: #5f6370; font-size: .78rem; text-align: center; margin-top: 20px; }
  .gc-compose { display: flex; gap: 6px; padding: 8px; border-top: 1px solid #1f2029; padding-bottom: max(8px, env(safe-area-inset-bottom)); }
  .gc-compose input { flex: 1; min-width: 0; padding: 10px 12px; border-radius: 10px; border: 1px solid #2b2d36; background: #14141b; color: #fff; font: inherit; font-size: .86rem; }
  .gc-compose button { padding: 0 14px; border-radius: 10px; border: none; background: #009bff; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  .gc-people { flex: 1; overflow-y: auto; padding: 6px; min-height: 0; display: none; }
  .gc-people.show { display: block; }
  .gc-psearch { width: calc(100% - 4px); box-sizing: border-box; margin: 2px 2px 6px; padding: 8px 10px; border-radius: 8px; border: 1px solid #2b2d36; background: #14141b; color: #fff; font: inherit; font-size: .8rem; }
  .gc-prow { display: flex; align-items: center; gap: 8px; padding: 7px 8px; border-radius: 8px; font-size: .82rem; }
  .gc-prow:hover { background: #14141b; }
  .gc-prow .gc-pname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gc-prow .gc-ptag { font-size: .62rem; padding: 1px 6px; border-radius: 999px; border: 1px solid #2b2d36; color: #8b929c; }
  .gc-prow .gc-pmic { color: #8b929c; display: inline-flex; }
  .gc-prow .gc-pmic.off { color: #ff5c52; }
  .gc-prow .gc-phand { color: #ffb020; display: inline-flex; }
  .gc-prow button { padding: 4px 8px; border-radius: 7px; border: 1px solid #2b2d36; background: #14141b; color: #cfd3da; font: inherit; font-size: .7rem; cursor: pointer; }
  .gc-prow button.go { background: #22c55e; border-color: #22c55e; color: #fff; font-weight: 700; }
  .gc-hostbar { display: none; flex-wrap: wrap; justify-content: center; gap: 8px; padding: 8px 10px 0; flex-shrink: 0; }
  .gc-screen.host .gc-hostbar { display: flex; }
  .gc-seg { display: inline-flex; align-items: center; border: 1px solid #2b2d36; border-radius: 10px; overflow: hidden; background: #101017; }
  .gc-seg > span { padding: 0 10px; font-size: .66rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #6b7080; }
  .gc-seg button { padding: 8px 12px; border: none; border-left: 1px solid #22232c; background: transparent; color: #aeb3bf; font: inherit; font-size: .76rem; cursor: pointer; white-space: nowrap; }
  .gc-seg button.on { background: #009bff; color: #fff; font-weight: 700; }
  .gc-seg button.on.red { background: #ff3b30; }
  .gc-controls { display: flex; justify-content: center; align-items: flex-end; gap: 6px; padding: 10px 10px max(10px, env(safe-area-inset-bottom)); flex-shrink: 0; overflow-x: auto; }
  .gc-cbtn { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 62px; padding: 8px 6px 6px; border-radius: 12px; border: none; background: transparent; color: #e7e9ee; font: inherit; font-size: .66rem; cursor: pointer; flex-shrink: 0; }
  .gc-cbtn:hover:not(:disabled) { background: rgba(255,255,255,.07); }
  .gc-cbtn:disabled { opacity: .35; cursor: default; }
  .gc-cbtn.off { color: #ff5c52; }
  .gc-cbtn.on { color: #009bff; }
  .gc-cbtn.handup { color: #ffb020; }
  .gc-cbtn .gc-badge { position: absolute; top: 2px; right: 10px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px; background: #ffb020; color: #111; font-size: .62rem; font-weight: 800; display: none; align-items: center; justify-content: center; }
  .gc-cbtn .gc-badge.show { display: flex; }
  .gc-cbtn.end { background: #ff3b30; color: #fff; padding: 8px 14px 6px; }
  .gc-cbtn.end:hover { background: #ff5147; }
  .gc-toast { position: absolute; left: 50%; top: 112px; transform: translateX(-50%); z-index: 5; background: rgba(20,20,26,.96); border: 1px solid #2b2d36; padding: 9px 16px; border-radius: 999px; font-size: .8rem; pointer-events: none; opacity: 0; transition: opacity .2s; white-space: nowrap; max-width: 90vw; overflow: hidden; text-overflow: ellipsis; }
  .gc-toast.show { opacity: 1; }
  .gc-notice { position: absolute; inset: 0; z-index: 6; display: none; align-items: center; justify-content: center; background: rgba(0,0,0,.75); }
  .gc-notice.show { display: flex; }
  .gc-notice > div { background: #16161c; border: 1px solid #2b2d36; border-radius: 14px; padding: 18px 20px; max-width: 320px; text-align: center; }
  .gc-notice p { margin: 0 0 14px; font-size: .92rem; line-height: 1.4; }
  .gc-notice button { padding: 9px 18px; border-radius: 10px; border: none; background: #009bff; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  /* Minimized: small draggable window showing the speaker. */
  .gc-screen.minimized, .gc-screen.minimized * { -webkit-user-select: none; user-select: none; }
  .gc-screen.minimized { inset: auto; right: 14px; bottom: 14px; width: 240px; height: 170px; border-radius: 14px; overflow: hidden; z-index: 10002; box-shadow: 0 8px 28px rgba(0,0,0,.6); cursor: pointer; touch-action: none; border: 1px solid #2b2d36; }
  .gc-screen.minimized .gc-top, .gc-screen.minimized .gc-hostbar, .gc-screen.minimized .gc-side, .gc-screen.minimized .gc-strip, .gc-screen.minimized .gc-pager, .gc-screen.minimized .gc-speakerchip, .gc-screen.minimized .gc-toast { display: none !important; }
  .gc-screen.minimized .gc-stage { padding: 0; }
  .gc-screen.minimized .gc-tile { border-radius: 0; border: none; }
  .gc-screen.minimized .gc-controls { position: absolute; left: 0; right: 0; bottom: 0; padding: 6px; gap: 6px; background: linear-gradient(transparent, rgba(0,0,0,.7)); justify-content: flex-end; }
  .gc-screen.minimized .gc-cbtn { min-width: 0; padding: 6px; font-size: 0; }
  .gc-screen.minimized .gc-cbtn svg { width: 16px; height: 16px; }
  .gc-screen.minimized .gc-cbtn:not([data-k=min]):not([data-k=mic]):not([data-k=end]) { display: none; }
  .gc-screen.minimized .gc-cbtn[data-k=min] svg { transform: rotate(180deg); }
  .gc-screen.minimized .gc-cbtn .gc-badge { display: none; }
  @media (max-width: 760px) {
    .gc-side { position: absolute; left: 0; right: 0; bottom: 0; height: 58%; width: auto; border-left: none; border-top: 1px solid #2b2d36; border-radius: 16px 16px 0 0; z-index: 4; }
    .gc-body { position: relative; }
    .gc-controls { justify-content: flex-start; }
    .gc-cbtn { min-width: 54px; }
    .gc-hostbar { flex-wrap: nowrap; overflow-x: auto; justify-content: flex-start; }
    .gc-strip-row .gc-tile { height: 64px; }
  }
  /* Thread card */
  .bubble-row .bubble.gc-card, .bubble-row.mine .bubble.gc-card { background: linear-gradient(160deg, #11131b, #0b0c11) !important; color: #fff; }
  .bubble.gc-card { display: flex; flex-direction: column; gap: 6px; min-width: 230px; max-width: 300px; padding: 12px 14px; border: 1px solid #2b2d36; background: linear-gradient(160deg, #11131b, #0b0c11); }
  .gc-card-top { display: flex; align-items: center; gap: 6px; font-size: .64rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: #8b929c; }
  .gc-card.live .gc-card-top { color: #22c55e; }
  .gc-card.live .gc-card-top i { width: 8px; height: 8px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 8px #22c55e; animation: gcBlink 1.4s infinite; }
  .gc-card-title { font-size: 1rem; font-weight: 700; color: #fff; }
  .gc-card-sub { font-size: .76rem; color: #9aa0ab; }
  .gc-card-btns { display: flex; gap: 6px; margin-top: 4px; }
  .gc-card-btns button { flex: 1; padding: 10px; border-radius: 10px; border: 1px solid #2b2d36; background: #16161e; color: #cfd3da; font: inherit; font-size: .84rem; font-weight: 700; cursor: pointer; }
  .gc-card.live .gc-join-btn { background: #22c55e; border-color: #22c55e; color: #fff; box-shadow: 0 0 14px rgba(34,197,94,.6); }
  .gc-card .gc-start-btn { background: #009bff; border-color: #39b2ff; color: #fff; }
  /* Bulk-select Group Call popup */
  #bulkGroupCallBtn.vc-open { border-color: var(--pra-blue, #009bff); color: #fff; }
  .video-choice .gc-form { display: flex; flex-direction: column; gap: 8px; padding: 2px 2px 4px; }
  .video-choice .gc-form label { font-size: .7rem; color: #8b929c; font-weight: 700; }
  .video-choice .gc-form input { width: 100%; box-sizing: border-box; padding: 9px 10px; border-radius: 9px; border: 1px solid #2b2d36; background: #0d0e12; color: #fff; font-size: .84rem; color-scheme: dark; }
  .video-choice .gc-when { display: flex; gap: 6px; }
  .video-choice .gc-when button { flex: 1; flex-direction: row; justify-content: center; padding: 8px; border: 1px solid #2b2d36; background: #101017; color: #aeb3bf; font-size: .78rem; font-weight: 700; }
  .video-choice .gc-when button.on { background: #009bff; border-color: #39b2ff; color: #fff; }
  .video-choice .gc-go { align-items: center; background: #009bff; color: #fff; border: 1px solid #39b2ff; font-weight: 800; box-shadow: 0 0 14px rgba(0,155,255,.6); }
  .video-choice .gc-go:disabled { opacity: .5; }
  .video-choice .gc-err { color: #ff5c52; font-size: .72rem; min-height: 0; }
  `;
  document.head.appendChild(css);

  // ── Screen markup ──
  const root = document.createElement('div');
  root.className = 'gc-screen';
  root.id = 'gcScreen';
  root.innerHTML = `
    <div class="gc-top">
      <div style="min-width:0;flex:1"><div class="gc-title" id="gcTitle"></div><div class="gc-sub" id="gcSub"></div></div>
      <span class="gc-pill" id="gcLockPill" style="display:none">Locked</span>
      <span class="gc-rec" id="gcRec"><i></i>REC</span>
    </div>
    <div class="gc-hostbar" id="gcHostbar">
      <div class="gc-seg" data-seg="layout"><span>View</span><button data-v="gallery">Gallery</button><button data-v="speaker">Speaker</button></div>
      <div class="gc-seg" data-seg="audio"><span>Mics</span><button data-v="locked" class="red">Mute all</button><button data-v="muted">Let them unmute</button><button data-v="open">Unmute all</button></div>
      <div class="gc-seg" data-seg="cams"><span>Cameras</span><button data-v="on">On</button><button data-v="off" class="red">Off</button></div>
    </div>
    <div class="gc-body">
      <div class="gc-stage">
        <div class="gc-main" id="gcMain">
          <button class="gc-speakerchip" id="gcSpeakerChip" type="button"></button>
          <div class="gc-big" id="gcBig"></div>
          <div class="gc-grid" id="gcGrid" style="display:none"></div>
        </div>
        <div class="gc-pager" id="gcPager"><button class="gc-pagebtn" id="gcPrev">&larr; Prev</button><span id="gcPageLbl"></span><button class="gc-pagebtn" id="gcNext">Next &rarr;</button></div>
        <div class="gc-strip" id="gcStrip"><div class="gc-strip-row" id="gcStripRow"></div><button class="gc-strip-btn" id="gcExpandBtn" type="button"></button></div>
      </div>
      <div class="gc-side" id="gcSide">
        <div class="gc-side-tabs"><button data-tab="chat" class="on">Chat</button><button data-tab="people">People</button><button class="gc-side-x" id="gcSideX" title="Close">&times;</button></div>
        <div class="gc-chatsw" id="gcChatSw"><span>Everyone can see and type in chat</span><button class="gc-switch on" id="gcChatSwitch" type="button" aria-label="Chat on for everyone"></button></div>
        <div class="gc-msgs" id="gcMsgs"></div>
        <form class="gc-compose" id="gcCompose"><input id="gcInput" placeholder="Message everyone" maxlength="1000" autocomplete="off"/><button type="submit">Send</button></form>
        <div class="gc-people" id="gcPeople"><input class="gc-psearch" id="gcPSearch" placeholder="Search people"/><div id="gcPList"></div></div>
      </div>
    </div>
    <div class="gc-controls" id="gcControls"></div>
    <div class="gc-toast" id="gcToast"></div>
    <div class="gc-notice" id="gcNotice"><div><p id="gcNoticeText"></p><button id="gcNoticeOk">OK</button></div></div>
    <div id="gcAudio" style="display:none"></div>`;
  document.body.appendChild(root);
  const $ = (id) => document.getElementById(id);

  // ── State ──
  let call = null, daily = null, gcStaff = false, joined = false;
  let st = { ...DEFAULT_STATE };
  let applied = null;              // last state applied to my own mic/cam
  let micOn = true, camOn = true, camWanted = true, sharing = false;
  let page = 0, expanded = false, minimized = false, sideTab = 'chat', sideOpen = false;
  let chatMsgs = [], unreadChat = 0, activeSpeakerSid = null, recording = false, recFallback = false;
  let leaving = false, lastHands = new Set(), lastRecv = '';
  const tiles = new Map();         // key (sid or sid:screen) -> { el, video, av, nameEl, trackId }
  const audios = new Map();        // sid -> audio element
  const subs = new Map();          // sid -> last setSubscribedTracks json
  const isCoHost = () => (st.coHosts || []).includes(me?.id);
  const amHost = () => gcStaff || isCoHost();
  const myUid = () => me?.id;
  const parts = () => daily ? Object.values(daily.participants()) : [];
  const uidOf = (p) => p.user_id || p.session_id;
  const isOwnerP = (p) => !!p.owner;

  function toast(t) { const el = $('gcToast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 2400); }
  function notice(text) { return new Promise(res => { $('gcNoticeText').textContent = text; $('gcNotice').classList.add('show'); $('gcNoticeOk').onclick = () => { $('gcNotice').classList.remove('show'); res(); }; }); }
  const api = (path, body) => fetch(GCAPI + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Something went wrong'); return d; });
  const send = (msg, to) => { try { daily?.sendAppMessage({ gc: 1, ...msg }, to || '*'); } catch {} };

  // ── Shared state ──
  function readSession() { try { return daily?.meetingSessionState()?.data || null; } catch { return null; } }
  function setShared(patch) {
    if (!amHost()) return;
    st = { ...st, ...patch };
    try { daily.setMeetingSessionData(st, 'shallow-merge'); } catch (e) { console.error('[gc] session data', e); }
    send({ t: 'state', state: st });  // instant for everyone (session state syncs ~1/s)
    onState();
  }
  function takeState(data) {
    if (!data || typeof data !== 'object') return;
    st = { ...DEFAULT_STATE, ...st, ...data };
    onState();
  }
  function onState() {
    applyMyMedia();
    renderBars();
    renderChatPanel();
    layout();
    if (gcStaff && imRecorder()) syncRecordingLayout();
  }

  // Student mic/cam follow the host's settings. Changes are applied once,
  // on the switch, so a student can still unmute after "Can unmute".
  function applyMyMedia() {
    if (!daily || !joined) return;
    const prev = applied || {};
    const talker = (st.talkers || []).includes(myUid());
    if (!amHost() && applied === null) {
      // First look at the settings after joining.
      if (st.audio === 'open' && !micOn) setMic(true, true);
      if (st.audio !== 'open' && micOn) setMic(false, true);
      if (st.cams === 'off' && camOn) setCam(false, true);
    } else if (!amHost()) {
      if (st.audio === 'locked' && !talker && micOn) setMic(false, true);
      else if (st.audio === 'muted' && prev.audio !== 'muted' && prev.audio !== undefined && micOn) setMic(false, true);
      else if (st.audio === 'open' && prev.audio !== 'open' && prev.audio !== undefined && !micOn) setMic(true, true);
      if (st.cams === 'off' && camOn) setCam(false, true);
      else if (st.cams === 'on' && prev.cams === 'off' && camWanted && !camOn) setCam(true, true);
    }
    applied = { audio: st.audio, cams: st.cams };
  }
  function setMic(on) { micOn = on; try { daily?.setLocalAudio(on); } catch {} renderControls(); }
  function setCam(on, fromHost) { camOn = on; if (!fromHost) camWanted = on; try { daily?.setLocalVideo(on); } catch {} renderControls(); }
  const micLocked = () => !amHost() && st.audio === 'locked' && !(st.talkers || []).includes(myUid());
  const camLocked = () => !amHost() && st.cams === 'off';
  const chatVisible = () => amHost() || st.chatOn !== false;

  // ── Recording (one staff client runs it: the lowest owner session id) ──
  function imRecorder() {
    const owners = parts().filter(isOwnerP).map(p => p.session_id).sort();
    return owners.length && daily && owners[0] === daily.participants().local.session_id;
  }
  function speakerParticipant() {
    const ps = parts();
    const screen = ps.find(p => p.tracks?.screenVideo?.state === 'playable');
    if (screen) return { p: screen, screen: true };
    if (st.speaker === 'auto') {
      const a = ps.find(p => p.session_id === activeSpeakerSid);
      if (a) return { p: a };
    } else if (st.speaker && st.speaker !== 'host') {
      const u = ps.find(p => uidOf(p) === st.speaker);
      if (u) return { p: u };
    }
    const host = ps.find(p => uidOf(p) === call?.hostId) || ps.find(isOwnerP) || ps.find(p => !p.local) || ps[0];
    return host ? { p: host } : null;
  }
  function recLayout() {
    if (recFallback) return undefined;
    const params = { 'videoSettings.preferScreenshare': true, 'videoSettings.maxCamStreams': 20, 'videoSettings.omitPausedVideo': false };
    if (st.layout === 'gallery') return { preset: 'custom', composition_id: 'daily:baseline', composition_params: { ...params, mode: 'grid' } };
    const sp = speakerParticipant();
    const fixed = st.speaker !== 'auto' && sp;
    return { preset: 'custom', composition_id: 'daily:baseline', composition_params: {
      ...params, mode: 'dominant', 'videoSettings.dominant.position': 'bottom', 'videoSettings.dominant.numChiclets': 6,
      'videoSettings.dominant.followDomFlag': !fixed, 'videoSettings.preferredParticipantIds': fixed ? sp.p.session_id : '',
    } };
  }
  let lastRecJson = '';
  function maybeStartRecording() {
    if (!daily || !gcStaff || recording || !imRecorder() || parts().length < 2) return;
    recording = true;
    const lay = recLayout();
    lastRecJson = JSON.stringify(lay || null);
    try { daily.startRecording(lay ? { layout: lay } : {}); } catch (e) { recording = false; console.error('[gc] startRecording', e); }
  }
  function syncRecordingLayout() {
    if (!recording || recFallback) return;
    const lay = recLayout();
    const j = JSON.stringify(lay || null);
    if (j === lastRecJson) return;
    lastRecJson = j;
    try { daily.updateRecording({ layout: lay }); } catch (e) { console.error('[gc] updateRecording', e); }
  }

  // ── Tiles ──
  function tileFor(key, p, screen) {
    let t = tiles.get(key);
    if (!t) {
      const el = document.createElement('div');
      el.className = 'gc-tile' + (screen ? ' screen' : '');
      el.innerHTML = `<video autoplay playsinline muted></video><div class="gc-av"></div><div class="gc-handflag">${svg('hand', 14)}</div><div class="gc-name"></div>${screen ? '' : `<button class="gc-tmenu" type="button" title="Options">${svg('more', 16)}</button>`}`;
      t = { el, video: el.querySelector('video'), av: el.querySelector('.gc-av'), nameEl: el.querySelector('.gc-name'), trackId: null, sid: p.session_id };
      el.querySelector('.gc-tmenu')?.addEventListener('click', (e) => { e.stopPropagation(); personMenu(e.currentTarget, t.sid); });
      tiles.set(key, t);
    }
    const track = screen ? p.tracks?.screenVideo : p.tracks?.video;
    const live = track?.state === 'playable' && track.persistentTrack;
    const tid = live ? track.persistentTrack.id : null;
    if (tid !== t.trackId) { t.trackId = tid; t.video.srcObject = live ? new MediaStream([track.persistentTrack]) : null; }
    t.el.classList.toggle('novid', !live);
    if (p.local && !screen) t.video.style.transform = 'scaleX(-1)'; else t.video.style.transform = '';
    const name = (p.local ? 'You' : (p.user_name || 'Guest')) + (screen ? ' (screen)' : '');
    t.av.textContent = (p.user_name || '?').trim().slice(0, 1).toUpperCase();
    const audioOff = p.tracks?.audio?.state !== 'playable' && !(p.local && micOn);
    t.nameEl.innerHTML = `${!screen && audioOff ? `<span class="gc-muted">${svg('micOff', 12)}</span>` : ''}${esc(name)}`;
    t.el.classList.toggle('hand', !screen && !!p.userData?.hand);
    t.el.classList.toggle('talking', !screen && p.session_id === activeSpeakerSid && !audioOff);
    return t;
  }
  function place(container, t) {
    if (t.el.parentNode !== container || container.lastChild !== t.el) container.appendChild(t.el);
    if (t.video.srcObject && t.video.paused) t.video.play().catch(() => {});
  }
  function syncAudio() {
    const ps = parts();
    const seen = new Set();
    for (const p of ps) {
      if (p.local) continue;
      seen.add(p.session_id);
      const tr = p.tracks?.audio;
      let a = audios.get(p.session_id);
      if (!a) { a = document.createElement('audio'); a.autoplay = true; $('gcAudio').appendChild(a); audios.set(p.session_id, a); }
      const id = tr?.state === 'playable' && tr.persistentTrack ? tr.persistentTrack.id : null;
      if (a._tid !== id) { a._tid = id; a.srcObject = id ? new MediaStream([tr.persistentTrack]) : null; if (id) a.play().catch(() => {}); }
    }
    for (const [sid, a] of audios) if (!seen.has(sid)) { a.remove(); audios.delete(sid); }
  }

  // Lays out the stage and subscribes to only the videos on screen.
  function layout() {
    if (!daily || !joined) return;
    syncAudio();
    const ps = parts().sort((a, b) => (b.local - a.local) || ((b.owner ? 1 : 0) - (a.owner ? 1 : 0)) || String(a.user_name || '').localeCompare(String(b.user_name || '')));
    const visible = new Set();       // session ids whose camera video is shown
    const used = new Set();
    const big = $('gcBig'), grid = $('gcGrid'), strip = $('gcStripRow');
    const galleryMode = st.layout === 'gallery' || expanded;
    const showGrid = galleryMode && !minimized;
    const sp = speakerParticipant();

    if (!showGrid) {
      // Speaker (or minimized): the big tile + the strip.
      grid.style.display = 'none'; big.style.display = 'flex';
      $('gcPager').classList.remove('show');
      if (sp) {
        const key = sp.screen ? sp.p.session_id + ':screen' : sp.p.session_id;
        const t = tileFor(key, sp.p, sp.screen);
        big.replaceChildren(t.el); if (t.video.srcObject && t.video.paused) t.video.play().catch(() => {});
        used.add(key); if (!sp.screen) visible.add(sp.p.session_id);
      } else big.replaceChildren();
      const chip = $('gcSpeakerChip');
      chip.classList.toggle('show', amHost() && !minimized);
      chip.innerHTML = `Speaker: ${esc(st.speaker === 'auto' ? 'whoever talks' : st.speaker === 'host' ? 'host' : (parts().find(p => uidOf(p) === st.speaker)?.user_name || 'host'))} ${svg('min', 14)}`;
      $('gcStrip').style.display = minimized ? 'none' : 'flex';
      const others = ps.filter(p => !(sp && !sp.screen && p.session_id === sp.p.session_id));
      const rowTiles = [];
      for (const p of others) { const t = tileFor(p.session_id, p); used.add(p.session_id); rowTiles.push(t); }
      if (sp?.screen) { /* the sharer's camera also sits in the strip */ }
      strip.replaceChildren(...rowTiles.map(t => t.el));
      rowTiles.forEach(t => { if (t.video.srcObject && t.video.paused) t.video.play().catch(() => {}); });
      // Only the strip tiles actually scrolled into view get video.
      const sr = strip.getBoundingClientRect();
      rowTiles.forEach(t => { const r = t.el.getBoundingClientRect(); if (r.right > sr.left - 40 && r.left < sr.right + 40) visible.add(t.sid); });
      $('gcExpandBtn').innerHTML = `${svg('gallery', 16)} See everyone (${ps.length})`;
      $('gcExpandBtn').style.display = st.layout === 'speaker' ? '' : 'none';
    } else {
      big.style.display = 'none'; grid.style.display = 'grid';
      $('gcSpeakerChip').classList.remove('show');
      const per = isPhone() ? PAGE_PHONE : PAGE_DESKTOP;
      const items = [];
      for (const p of ps) {
        if (p.tracks?.screenVideo?.state === 'playable') items.push({ key: p.session_id + ':screen', p, screen: true });
        items.push({ key: p.session_id, p });
      }
      const pages = Math.max(1, Math.ceil(items.length / per));
      page = Math.min(page, pages - 1);
      const slice = items.slice(page * per, page * per + per);
      const n = slice.length;
      const main = $('gcMain').getBoundingClientRect();
      let best = 1, bestW = 0;
      for (let cols = 1; cols <= n; cols++) {
        const rows = Math.ceil(n / cols);
        const w = Math.min((main.width - (cols - 1) * 6) / cols, ((main.height - (rows - 1) * 6) / rows) * 16 / 9);
        if (w > bestW) { bestW = w; best = cols; }
      }
      grid.style.gridTemplateColumns = `repeat(${best}, minmax(0, ${Math.floor(bestW)}px))`;
      grid.style.justifyContent = 'center';
      const els = slice.map(it => { const t = tileFor(it.key, it.p, it.screen); used.add(it.key); if (!it.screen) visible.add(it.p.session_id); return t; });
      grid.replaceChildren(...els.map(t => t.el));
      els.forEach(t => { if (t.video.srcObject && t.video.paused) t.video.play().catch(() => {}); });
      $('gcPager').classList.toggle('show', pages > 1);
      $('gcPageLbl').textContent = `Page ${page + 1} of ${pages}`;
      $('gcPrev').disabled = page === 0; $('gcNext').disabled = page >= pages - 1;
      $('gcStrip').style.display = expanded && st.layout === 'speaker' ? 'flex' : 'none';
      $('gcStripRow').replaceChildren();
      $('gcExpandBtn').innerHTML = `${svg('speaker', 16)} Back to speaker`;
      $('gcExpandBtn').style.display = '';
    }
    for (const [k, t] of tiles) if (!used.has(k)) { t.el.remove(); if (!parts().some(p => k.startsWith(p.session_id))) tiles.delete(k); }
    // Subscriptions: audio for everyone, video only where it's on screen,
    // shared screens always. Small tiles take the low video layer.
    const recv = {};
    for (const p of parts()) {
      if (p.local) continue;
      const want = { audio: true, video: visible.has(p.session_id), screenVideo: true, screenAudio: true };
      const j = JSON.stringify(want);
      if (subs.get(p.session_id) !== j) { subs.set(p.session_id, j); try { daily.updateParticipant(p.session_id, { setSubscribedTracks: want }); } catch {} }
      const bigOne = !showGrid && sp && sp.p.session_id === p.session_id && !minimized;
      recv[p.session_id] = { video: { layer: bigOne ? 2 : (showGrid && visible.size <= 4 ? 1 : 0) } };
    }
    const rj = JSON.stringify(recv);
    if (Object.keys(recv).length && rj !== lastRecv) { lastRecv = rj; daily.updateReceiveSettings(recv).catch(() => {}); }
    renderPeople();
  }

  // ── Bars ──
  function renderBars() {
    document.querySelectorAll('#gcHostbar .gc-seg').forEach(seg => {
      const k = seg.dataset.seg;
      seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', st[k] === b.dataset.v));
    });
    $('gcLockPill').style.display = call?.locked ? '' : 'none';
    root.classList.toggle('host', amHost());
    renderControls();
  }
  function renderControls() {
    const hands = parts().filter(p => p.userData?.hand).length;
    const myHand = !!daily?.participants()?.local?.userData?.hand;
    const btn = (k, icon, label, cls = '', extra = '') => `<button class="gc-cbtn ${cls}" data-k="${k}" type="button" ${extra}>${svg(icon, 22)}<span>${label}</span></button>`;
    const b = [];
    b.push(btn('mic', micOn ? 'mic' : 'micOff', micLocked() ? 'Muted by host' : (micOn ? 'Mute' : 'Unmute'), micOn ? '' : 'off', micLocked() ? 'disabled' : ''));
    b.push(btn('cam', camOn ? 'cam' : 'camOff', camLocked() ? 'Camera off' : (camOn ? 'Stop video' : 'Start video'), camOn ? '' : 'off', camLocked() ? 'disabled' : ''));
    b.push(btn('devices', 'switchCam', 'Camera'));
    if (!amHost()) b.push(btn('hand', 'hand', myHand ? 'Lower hand' : 'Raise hand', myHand ? 'handup' : ''));
    if (amHost() && navigator.mediaDevices?.getDisplayMedia) b.push(btn('share', 'share', sharing ? 'Stop share' : 'Share screen', sharing ? 'on' : ''));
    if (chatVisible()) b.push(btn('chat', 'chat', 'Chat', sideOpen && sideTab === 'chat' ? 'on' : '').replace('</button>', `<i class="gc-badge${unreadChat ? ' show' : ''}">${unreadChat > 99 ? '99+' : unreadChat}</i></button>`));
    b.push(btn('people', 'people', amHost() ? 'People' : `People (${parts().length})`, sideOpen && sideTab === 'people' ? 'on' : '').replace('</button>', `<i class="gc-badge${amHost() && hands ? ' show' : ''}">${hands}</i></button>`));
    if (amHost()) b.push(btn('lock', call?.locked ? 'lock' : 'unlock', call?.locked ? 'Unlock' : 'Lock', call?.locked ? 'on' : ''));
    b.push(btn('min', 'min', 'Minimize'));
    b.push(btn('end', 'end', gcStaff ? 'End' : 'Leave', 'end'));
    $('gcControls').innerHTML = b.join('');
  }
  $('gcControls').addEventListener('click', async (e) => {
    const b = e.target.closest('.gc-cbtn'); if (!b || b.disabled) return;
    e.stopPropagation();
    const k = b.dataset.k;
    if (k === 'mic') setMic(!micOn);
    else if (k === 'cam') setCam(!camOn);
    else if (k === 'hand') {
      const up = !daily.participants().local.userData?.hand;
      try { await daily.setUserData({ ...(daily.participants().local.userData || {}), hand: up ? Date.now() : null }); } catch {}
      renderControls();
      if (up) toast('Hand raised. The host can let you talk.');
    }
    else if (k === 'share') {
      try { if (sharing) daily.stopScreenShare(); else daily.startScreenShare(); } catch {}
    }
    else if (k === 'devices') deviceMenu(b);
    else if (k === 'chat') openSide('chat');
    else if (k === 'people') openSide('people');
    else if (k === 'lock') {
      try { const d = await api(`/${call.id}/settings`, { locked: !call.locked }); call.locked = d.groupCall.locked; send({ t: 'lock', locked: call.locked }); renderBars(); toast(call.locked ? 'Call locked. Nobody new can join.' : 'Call unlocked'); } catch (err) { toast(err.message); }
    }
    else if (k === 'min') setMinimized(!minimized);
    else if (k === 'end') {
      if (minimized) { setMinimized(false); }
      if (!gcStaff) { leave(); return; }
      window.PRAMenu?.open(b, { align: 'right', items: [{ value: 'end', label: 'End call for everyone' }, { value: 'leave', label: 'Leave (call keeps going)' }], onPick: (it) => { if (it.value === 'end') endForAll(); else leave(); } });
    }
  });
  $('gcHostbar').addEventListener('click', (e) => {
    const btn = e.target.closest('.gc-seg button'); if (!btn) return;
    const k = btn.closest('.gc-seg').dataset.seg, v = btn.dataset.v;
    if (st[k] === v) return;
    const patch = { [k]: v };
    if (k === 'audio') patch.talkers = [];
    if (k === 'layout') { expanded = false; page = 0; }
    setShared(patch);
    toast({ 'audio:locked': 'Everyone muted. They can\'t unmute.', 'audio:muted': 'Everyone muted. They can unmute.', 'audio:open': 'Everyone unmuted', 'cams:off': 'Cameras off for everyone', 'cams:on': 'Cameras allowed', 'layout:gallery': 'Gallery view (recording too)', 'layout:speaker': 'Speaker view (recording too)' }[k + ':' + v] || '');
  });
  $('gcSpeakerChip').onclick = (e) => {
    e.stopPropagation();
    const items = [
      { value: 'host', label: 'Host', selected: st.speaker === 'host' },
      { value: 'auto', label: 'Whoever is talking', selected: st.speaker === 'auto' },
      { separator: true },
      ...parts().map(p => ({ value: uidOf(p), label: (p.local ? 'You' : p.user_name || 'Guest') + (p.userData?.hand ? ' (hand up)' : ''), selected: st.speaker === uidOf(p) })),
    ];
    window.PRAMenu?.open(e.currentTarget, { items, onPick: (it) => setShared({ speaker: it.value }) });
  };
  $('gcExpandBtn').onclick = (e) => { e.stopPropagation(); expanded = !expanded; page = 0; layout(); };
  $('gcPrev').onclick = () => { page = Math.max(0, page - 1); layout(); };
  $('gcNext').onclick = () => { page += 1; layout(); };
  $('gcStripRow').addEventListener('scroll', () => { clearTimeout(layout._s); layout._s = setTimeout(layout, 250); }, { passive: true });
  window.addEventListener('resize', () => { if (joined) { clearTimeout(layout._r); layout._r = setTimeout(layout, 150); } });

  // ── Camera / mic picker (remembered for the next call) ──
  const DEV_KEY = 'pra_gc_devices';
  async function deviceMenu(anchor) {
    if (!daily) return;
    let devices = [], cur = {};
    try {
      const [{ devices: d }, inputs] = await Promise.all([daily.enumerateDevices(), daily.getInputDevices()]);
      devices = d || []; cur = inputs || {};
    } catch {}
    const cams = devices.filter(d => d.kind === 'videoinput');
    const mics = devices.filter(d => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
    const items = [
      ...cams.map((d, i) => ({ group: 'Camera', value: 'v:' + d.deviceId, label: d.label || `Camera ${i + 1}`, selected: d.deviceId === cur.camera?.deviceId })),
      ...mics.map((d, i) => ({ group: 'Microphone', value: 'a:' + d.deviceId, label: d.label || `Microphone ${i + 1}`, selected: d.deviceId === cur.mic?.deviceId })),
    ];
    if (!items.length) { toast('No cameras found. Check camera permission.'); return; }
    window.PRAMenu?.open(anchor, { items, onPick: async (it) => {
      const kind = it.value.slice(0, 1), id = it.value.slice(2);
      try {
        await daily.setInputDevicesAsync(kind === 'v' ? { videoDeviceId: id } : { audioDeviceId: id });
        let saved = {}; try { saved = JSON.parse(localStorage.getItem(DEV_KEY) || '{}'); } catch {}
        saved[kind === 'v' ? 'videoDeviceId' : 'audioDeviceId'] = id;
        try { localStorage.setItem(DEV_KEY, JSON.stringify(saved)); } catch {}
        if (kind === 'v' && !camOn && !camLocked()) setCam(true);
        toast(`Using ${it.label}`);
      } catch (e) { console.error('[gc] switch device', e); toast('Could not switch to that device'); }
    } });
  }
  async function applySavedDevices() {
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(DEV_KEY) || '{}'); } catch {}
    if (!saved.videoDeviceId && !saved.audioDeviceId) return;
    try {
      const { devices } = await daily.enumerateDevices();
      const has = (id) => id && devices.some(d => d.deviceId === id);
      const patch = {};
      if (has(saved.videoDeviceId)) patch.videoDeviceId = saved.videoDeviceId;
      if (has(saved.audioDeviceId)) patch.audioDeviceId = saved.audioDeviceId;
      if (Object.keys(patch).length) await daily.setInputDevicesAsync(patch);
    } catch {}
  }

  // ── Per-person host menu (tiles + People list) ──
  function personMenu(anchor, sid) {
    if (!amHost()) return;
    const p = daily?.participants()?.[sid] || parts().find(x => x.session_id === sid);
    if (!p) return;
    const uid = uidOf(p);
    const items = [
      { value: 'speaker', label: 'Make speaker' },
      ...(p.local ? [] : [
        { value: 'allow', label: p.userData?.hand ? 'Let them talk (hand up)' : 'Let them talk' },
        { value: 'mute', label: 'Mute' },
        ...(p.owner ? [] : [{ value: 'cohost', label: (st.coHosts || []).includes(uid) ? 'Remove co-host' : 'Make co-host' }]),
        { value: 'remove', label: 'Remove from call' },
      ]),
    ];
    window.PRAMenu?.open(anchor, { items, onPick: (it) => personAction(it.value, p) });
  }
  async function personAction(action, p) {
    const uid = uidOf(p);
    if (action === 'speaker') { setShared({ speaker: uid, layout: 'speaker' }); expanded = false; layout(); }
    else if (action === 'mute') { send({ t: 'mute', uid }); try { daily.updateParticipant(p.session_id, { setAudio: false }); } catch {} toast(`Muted ${p.user_name || ''}`); }
    else if (action === 'allow') { setShared({ talkers: [...new Set([...(st.talkers || []), uid])] }); send({ t: 'allow', uid }); toast(`${p.user_name || 'They'} can talk now`); }
    else if (action === 'cohost') {
      const list = new Set(st.coHosts || []);
      if (list.has(uid)) list.delete(uid); else list.add(uid);
      setShared({ coHosts: [...list] });
    }
    else if (action === 'remove') {
      try { await api(`/${call.id}/remove`, { userId: uid }); } catch {}
      send({ t: 'remove', uid });
      try { daily.updateParticipant(p.session_id, { eject: true }); } catch {}
      toast(`Removed ${p.user_name || ''}`);
    }
  }

  // ── Side panel: chat + people ──
  function openSide(tab) {
    if (sideOpen && sideTab === tab) { sideOpen = false; }
    else { sideOpen = true; sideTab = tab; }
    if (sideOpen && sideTab === 'chat') unreadChat = 0;
    renderSide(); renderControls(); setTimeout(layout, 60);
  }
  function renderSide() {
    $('gcSide').classList.toggle('show', sideOpen);
    document.querySelectorAll('#gcSide .gc-side-tabs [data-tab]').forEach(b => {
      b.classList.toggle('on', b.dataset.tab === sideTab);
      if (b.dataset.tab === 'chat') b.style.display = chatVisible() ? '' : 'none';
    });
    const chat = sideTab === 'chat';
    $('gcMsgs').style.display = chat ? '' : 'none';
    $('gcCompose').style.display = chat ? '' : 'none';
    $('gcChatSw').style.display = chat && amHost() ? '' : 'none';
    $('gcPeople').classList.toggle('show', !chat);
    if (chat) renderChat(); else renderPeople();
  }
  document.querySelectorAll('#gcSide .gc-side-tabs [data-tab]').forEach(b => b.onclick = () => { sideTab = b.dataset.tab; if (sideTab === 'chat') unreadChat = 0; renderSide(); renderControls(); });
  $('gcSideX').onclick = () => { sideOpen = false; renderSide(); renderControls(); setTimeout(layout, 60); };
  function renderChatPanel() {
    if (!chatVisible() && sideOpen && sideTab === 'chat') sideOpen = false;
    $('gcChatSwitch').classList.toggle('on', st.chatOn !== false);
    $('gcChatSw').querySelector('span').textContent = st.chatOn !== false ? 'Everyone can see and type in chat' : 'Chat is off. Only staff see it.';
    renderSide();
  }
  $('gcChatSwitch').onclick = async () => {
    const on = st.chatOn === false;
    try { await api(`/${call.id}/settings`, { chatOn: on }); } catch (e) { toast(e.message); return; }
    setShared({ chatOn: on });
    toast(on ? 'Chat on for everyone' : 'Chat off. Students can\'t see or type.');
  };
  function renderChat() {
    const box = $('gcMsgs');
    const list = chatMsgs.filter(m => amHost() || (!m.staffOnly && st.chatOn !== false));
    const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    box.innerHTML = list.length ? list.map(m => `<div class="gc-msg${m.staffOnly ? ' staffonly' : ''}"><b>${esc(m.userId === myUid() ? 'You' : m.name)}</b>${esc(m.text)}</div>`).join('') : '<div class="gc-msgs-empty">No messages yet</div>';
    if (atBottom) box.scrollTop = box.scrollHeight;
    $('gcInput').placeholder = st.chatOn === false ? 'Message staff only' : 'Message everyone';
  }
  function addChat(m) {
    if (chatMsgs.some(x => x.id === m.id)) return;
    chatMsgs.push(m);
    const shows = amHost() || (!m.staffOnly && st.chatOn !== false);
    if (!shows) return;
    if (!(sideOpen && sideTab === 'chat') && m.userId !== myUid()) { unreadChat++; renderControls(); }
    if (sideOpen && sideTab === 'chat') renderChat();
  }
  $('gcCompose').onsubmit = async (e) => {
    e.preventDefault();
    const inp = $('gcInput'); const text = inp.value.trim(); if (!text) return;
    inp.value = '';
    try { const d = await api(`/${call.id}/chat`, { text }); addChat(d.message); send({ t: 'chat', msg: d.message }); renderChat(); }
    catch (err) { inp.value = text; toast(err.message); }
  };
  $('gcInput').addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('gcCompose').requestSubmit(); }
  });
  $('gcPSearch').oninput = () => renderPeople();
  function renderPeople() {
    if (!sideOpen || sideTab !== 'people') return;
    const q = $('gcPSearch').value.trim().toLowerCase();
    const ps = parts().filter(p => !q || String(p.user_name || '').toLowerCase().includes(q))
      .sort((a, b) => ((b.userData?.hand ? 1 : 0) - (a.userData?.hand ? 1 : 0)) || ((a.userData?.hand || 0) - (b.userData?.hand || 0)) || ((b.owner ? 1 : 0) - (a.owner ? 1 : 0)) || String(a.user_name || '').localeCompare(String(b.user_name || '')));
    $('gcPList').innerHTML = `<div style="font-size:.7rem;color:#6b7080;padding:4px 8px">${parts().length} on the call</div>` + ps.map(p => {
      const uid = uidOf(p);
      const audioOff = p.tracks?.audio?.state !== 'playable' && !(p.local && micOn);
      const tag = p.owner ? 'Host' : (st.coHosts || []).includes(uid) ? 'Co-host' : '';
      const hand = p.userData?.hand;
      return `<div class="gc-prow" data-sid="${p.session_id}">
        ${hand ? `<span class="gc-phand">${svg('hand', 16)}</span>` : ''}
        <span class="gc-pname">${esc(p.local ? 'You' : p.user_name || 'Guest')}</span>
        ${tag ? `<span class="gc-ptag">${tag}</span>` : ''}
        <span class="gc-pmic${audioOff ? ' off' : ''}">${svg(audioOff ? 'micOff' : 'mic', 15)}</span>
        ${amHost() && hand && !p.local ? '<button class="go" data-a="allow">Let talk</button>' : ''}
        ${amHost() ? `<button data-a="menu">${svg('more', 14)}</button>` : ''}
      </div>`;
    }).join('');
  }
  $('gcPList').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const sid = b.closest('.gc-prow').dataset.sid;
    const p = daily?.participants()?.[sid] || parts().find(x => x.session_id === sid);
    if (!p) return;
    if (b.dataset.a === 'allow') personAction('allow', p); else personMenu(b, sid);
  });

  // Hosts get a heads-up when someone raises a hand.
  function handAlerts() {
    const now = new Set(parts().filter(p => p.userData?.hand && !p.local).map(p => p.session_id));
    if (amHost()) {
      const fresh = parts().filter(p => now.has(p.session_id) && !lastHands.has(p.session_id));
      if (fresh.length) toast(fresh.length === 1 ? `${fresh[0].user_name || 'Someone'} raised a hand` : `${fresh.length} hands raised`);
    }
    lastHands = now;
  }

  // ── App messages ──
  function onAppMessage(ev) {
    const d = ev?.data; if (!d || !d.gc) return;
    const mine = (uid) => uid === myUid();
    if (d.t === 'state') takeState(d.state);
    else if (d.t === 'chat' && d.msg) addChat(d.msg);
    else if (d.t === 'mute' && mine(d.uid)) { setMic(false, true); toast('The host muted you'); }
    else if (d.t === 'allow' && mine(d.uid)) {
      try { daily.setUserData({ ...(daily.participants().local.userData || {}), hand: null }); } catch {}
      setMic(true, true); toast('The host let you talk. You\'re unmuted.');
    }
    else if (d.t === 'remove' && mine(d.uid)) { teardown(); notice('The host removed you from the call.').then(close); }
    else if (d.t === 'end') { teardown(); notice('The host ended the call. The recording and notes will be posted in your chat.').then(close); }
    else if (d.t === 'lock') { if (call) call.locked = !!d.locked; renderBars(); }
    else if (d.t === 'hello' && amHost()) send({ t: 'state', state: st }, ev.fromId);
  }

  // ── Join / leave ──
  async function joinGroupCall(gcId) {
    if (joined || daily) { setMinimized(false); return; }
    if (typeof currentCall !== 'undefined' && currentCall) { await (window.alertDialog || alert)('Hang up your video call first.'); return; }
    let d;
    try { d = await api(`/${gcId}/join`, {}); } catch (e) { await (window.alertDialog || alert)(e.message); return; }
    call = d.groupCall; gcStaff = !!call.isStaffViewer;
    st = { ...DEFAULT_STATE, chatOn: call.chatOn !== false };
    applied = null; micOn = true; camOn = true; camWanted = true; sharing = false; page = 0; expanded = false;
    chatMsgs = []; unreadChat = 0; recording = false; recFallback = false; lastRecJson = ''; activeSpeakerSid = null;
    sideOpen = false; sideTab = 'chat'; leaving = false; lastHands = new Set();
    $('gcTitle').textContent = call.title || 'Group Call';
    $('gcSub').textContent = 'Joining…';
    setMinimized(false);
    root.classList.add('show');
    root.classList.toggle('touch', matchMedia('(hover: none)').matches);
    renderBars(); renderSide();
    // Students join muted when the host has mics muted, cameras on.
    const startMuted = !gcStaff;
    daily = Daily.createCallObject({ ...(window.callMediaOptions ? callMediaOptions() : {}), subscribeToTracksAutomatically: false });
    const relayout = () => { layout(); renderControls(); maybeStartRecording(); handAlerts(); };
    daily.on('participant-joined', relayout);
    daily.on('participant-updated', () => { clearTimeout(relayout._t); relayout._t = setTimeout(relayout, 80); });
    daily.on('participant-left', (ev) => { subs.delete(ev?.participant?.session_id); relayout(); });
    daily.on('active-speaker-change', (ev) => {
      activeSpeakerSid = ev?.activeSpeaker?.peerId || null;
      if (st.speaker === 'auto') { layout(); return; }
      for (const t of tiles.values()) t.el.classList.toggle('talking', t.sid === activeSpeakerSid && !t.el.classList.contains('screen'));
    });
    daily.on('app-message', onAppMessage);
    daily.on('meeting-session-state-updated', (ev) => takeState(ev?.meetingSessionState?.data));
    daily.on('recording-started', () => { recording = true; $('gcRec').classList.add('on'); });
    daily.on('recording-stopped', () => { recording = false; $('gcRec').classList.remove('on'); });
    daily.on('recording-error', (ev) => {
      console.error('[gc] recording error', ev);
      recording = false;
      if (!recFallback && gcStaff && imRecorder()) { recFallback = true; setTimeout(maybeStartRecording, 1500); }
    });
    daily.on('local-screen-share-started', () => { sharing = true; renderControls(); layout(); });
    daily.on('local-screen-share-stopped', () => { sharing = false; renderControls(); layout(); });
    daily.on('left-meeting', () => { if (joined && !leaving) { teardown(); notice('The call ended.').then(close); } });
    daily.on('error', (e) => console.error('[gc] error', e));
    try {
      await daily.join({ url: call.dailyRoomUrl, token: d.token, startAudioOff: startMuted, startVideoOff: false });
    } catch (e) {
      console.error('[gc] join failed', e);
      teardown(); close();
      await (window.alertDialog || alert)('Could not join the group call.');
      return;
    }
    joined = true;
    micOn = !startMuted;
    applySavedDevices();
    $('gcSub').textContent = gcStaff ? 'You are a host' : '';
    let sess = readSession();
    if (!sess || !Object.keys(sess).length) {
      // Session state syncs about once a second: give it a moment before a
      // host writes the defaults over settings another host already set.
      send({ t: 'hello' });
      await new Promise(r => setTimeout(r, 1500));
      if (!daily) return;
      sess = readSession();
    }
    if (sess && Object.keys(sess).length) takeState(sess);
    else if (gcStaff) setShared({ ...DEFAULT_STATE, chatOn: call.chatOn !== false });
    if (parts().some(p => p.record)) { recording = true; $('gcRec').classList.add('on'); }
    try { const c = await api(`/${call.id}/chat`); (c.messages || []).forEach(m => { if (!chatMsgs.some(x => x.id === m.id)) chatMsgs.push(m); }); } catch {}
    applyMyMedia();
    renderBars(); renderSide(); layout();
    maybeStartRecording();
    if (window.refreshThread) refreshThread();
  }
  async function endForAll() {
    leaving = true;
    send({ t: 'end' });
    try { daily?.stopRecording(); } catch {}
    try { await api(`/${call.id}/end`, {}); } catch {}
    try { daily?.updateParticipants({ '*': { eject: true } }); } catch {}
    teardown(); close();
    if (window.refreshThread) refreshThread();
  }
  function leave() { leaving = true; teardown(); close(); if (window.refreshThread) refreshThread(); }
  function teardown() {
    joined = false;
    const d = daily; daily = null;
    if (d) { try { d.leave(); } catch {} try { d.destroy(); } catch {} }
    for (const a of audios.values()) a.remove();
    audios.clear(); subs.clear(); tiles.clear();
    $('gcBig').replaceChildren(); $('gcGrid').replaceChildren(); $('gcStripRow').replaceChildren();
    $('gcRec').classList.remove('on');
  }
  function close() { setMinimized(false); root.classList.remove('show'); call = null; }

  // ── Minimize + drag ──
  const POS_KEY = 'pra_gc_mini_pos';
  function setMinimized(on) {
    minimized = on;
    root.classList.toggle('minimized', on);
    if (on) { let pos = null; try { pos = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch {} if (pos) placeMini(pos.left, pos.top); }
    else root.style.left = root.style.top = root.style.right = root.style.bottom = '';
    if (joined) setTimeout(layout, 30);
    renderControls();
  }
  function placeMini(left, top) {
    left = Math.min(Math.max(0, left), Math.max(0, innerWidth - root.offsetWidth));
    top = Math.min(Math.max(0, top), Math.max(0, innerHeight - root.offsetHeight));
    root.style.right = 'auto'; root.style.bottom = 'auto'; root.style.left = left + 'px'; root.style.top = top + 'px';
  }
  let drag = null, dragMoved = false;
  root.addEventListener('pointerdown', (e) => {
    if (!minimized || e.target.closest('button')) return;
    e.preventDefault();
    const r = root.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, id: e.pointerId }; dragMoved = false;
  });
  root.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!dragMoved && Math.hypot(dx, dy) < 6) return;
    if (!dragMoved) { dragMoved = true; try { root.setPointerCapture(e.pointerId); } catch {} }
    placeMini(drag.left + dx, drag.top + dy);
  });
  const endDrag = () => {
    if (!drag) return;
    if (dragMoved) { const r = root.getBoundingClientRect(); try { localStorage.setItem(POS_KEY, JSON.stringify({ left: r.left, top: r.top })); } catch {} setTimeout(() => { dragMoved = false; }, 0); }
    drag = null;
  };
  root.addEventListener('pointerup', endDrag);
  root.addEventListener('pointercancel', endDrag);
  root.addEventListener('click', (e) => { if (minimized && !dragMoved && !e.target.closest('button')) setMinimized(false); });
  window.addEventListener('beforeunload', () => { try { daily?.leave(); } catch {} });

  // ── Thread card ──
  function fmtWhen(iso) {
    const d = new Date(iso);
    const today = new Date(); const tom = new Date(); tom.setDate(today.getDate() + 1);
    const day = d.toDateString() === today.toDateString() ? 'Today' : d.toDateString() === tom.toDateString() ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return `${day} at ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  }
  window.renderGroupCallCard = function (m, senderLabel) {
    const s = m.gcStatus || 'ended';
    const staffMe = window.isStaffMe && isStaffMe();
    let top = 'Group Call', sub = '', btns = '';
    if (s === 'live') { top = '<i></i>Group Call · Live now'; sub = m.gcStartedAt ? `Started ${new Date(m.gcStartedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}` : 'Starting now'; btns = `<button class="gc-join-btn" data-gc="${esc(m.callId)}">Join</button>`; }
    else if (s === 'scheduled') {
      top = 'Group Call · Scheduled'; sub = m.gcScheduledAt ? fmtWhen(m.gcScheduledAt) : '';
      btns = staffMe ? `<button class="gc-start-btn" data-gc="${esc(m.callId)}">Start now</button><button class="gc-cancel-btn" data-gc="${esc(m.callId)}">Cancel</button>` : '';
      if (!staffMe) sub += '<br>A Join button shows here when it starts.';
    }
    else if (m.gcCancelled) { top = 'Group Call · Cancelled'; sub = m.gcScheduledAt ? fmtWhen(m.gcScheduledAt) : ''; }
    else { top = 'Group Call · Ended'; sub = m.gcSecs ? `${Math.max(1, Math.round(m.gcSecs / 60))} min` : ''; }
    return `<div class="bubble gc-card ${s}">${senderLabel || ''}<div class="gc-card-top">${svg('group', 14)}${top}</div><div class="gc-card-title">${esc(m.text || 'Group Call')}</div>${sub ? `<div class="gc-card-sub">${sub}</div>` : ''}${btns ? `<div class="gc-card-btns">${btns}</div>` : ''}</div>`;
  };
  document.addEventListener('click', async (e) => {
    const j = e.target.closest('.gc-join-btn, .gc-start-btn, .gc-cancel-btn');
    if (!j) return;
    e.preventDefault(); e.stopPropagation();
    const id = j.dataset.gc;
    if (j.classList.contains('gc-cancel-btn')) {
      if (!(await (window.confirmDialog ? confirmDialog('Cancel this scheduled Group Call? Everyone gets a notice.', 'Cancel Call') : confirm('Cancel this call?')))) return;
      try { await api(`/${id}/cancel`, {}); } catch (err) { await (window.alertDialog || alert)(err.message); }
      if (window.refreshThread) refreshThread();
      return;
    }
    joinGroupCall(id);
  }, true);

  // ── Bulk select: Group Call button (between Cancel and Message) ──
  function addBulkButton() {
    const msgBtn = document.getElementById('bulkSelectMessageBtn');
    if (!msgBtn || document.getElementById('bulkGroupCallBtn')) return;
    const b = document.createElement('button');
    b.className = 'pra-btn pra-btn-ghost'; b.id = 'bulkGroupCallBtn'; b.type = 'button';
    b.style.cssText = 'padding:6px 12px;font-size:.76rem;display:inline-flex;align-items:center;gap:4px;white-space:nowrap;flex-shrink:0';
    b.innerHTML = `Group Call <svg viewBox="0 0 24 24" fill="none" width="13" height="13"><path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    msgBtn.parentNode.insertBefore(b, msgBtn);
    b.onclick = (e) => { e.stopPropagation(); openGroupCallChoice(b); };
    const sync = () => { b.disabled = msgBtn.disabled; b.style.display = (window.isStaffMe && isStaffMe()) ? '' : 'none'; };
    new MutationObserver(sync).observe(msgBtn, { attributes: true, attributeFilter: ['disabled'] });
    sync();
  }
  let choiceEl = null;
  function closeChoice() {
    document.getElementById('bulkGroupCallBtn')?.classList.remove('vc-open');
    if (!choiceEl) return;
    choiceEl.remove(); choiceEl = null;
    document.removeEventListener('mousedown', outside, true); document.removeEventListener('touchstart', outside, true);
  }
  function outside(e) { if (choiceEl && !choiceEl.contains(e.target) && !e.target.closest('#bulkGroupCallBtn') && !e.target.closest('.pra-menu')) closeChoice(); }
  function pickedConvoIds() { return typeof bulkSelected === 'undefined' ? [] : [...bulkSelected.values()].map(t => t.convoId).filter(Boolean); }
  function openGroupCallChoice(btn) {
    if (choiceEl) { closeChoice(); return; }
    const zoomLink = (me?.zoomLink || '').trim();
    const el = document.createElement('div');
    el.className = 'video-choice';
    el.style.width = '290px';
    const r = btn.getBoundingClientRect();
    const fit = () => {
      el.style.left = Math.max(8, Math.min(r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8)) + 'px';
      const below = r.bottom + 6;
      el.style.top = (below + el.offsetHeight > innerHeight - 8 ? Math.max(8, r.top - el.offsetHeight - 6) : below) + 'px';
    };
    const ids = pickedConvoIds();
    const count = ids.length;
    const showMain = () => {
      el.innerHTML = `
        <button type="button" class="vc-chat"><b>FlipSide Group Call</b><span>Group call right here in the app for the ${count} selected chat${count === 1 ? '' : 's'}</span></button>
        <button type="button" class="vc-zoom"${zoomLink ? '' : ' disabled'}><b>Zoom</b><span>${zoomLink ? 'Start or send your Zoom' : 'No Zoom link on your account'}</span><em class="vc-note">Backup only. Use FlipSide.</em></button>`;
      el.querySelector('.vc-chat').onclick = showForm;
      if (zoomLink) el.querySelector('.vc-zoom').onclick = showZoom;
      fit();
    };
    let when = 'now';
    const showForm = () => {
      const def = new Date(Date.now() + 60 * 60 * 1000); def.setMinutes(0, 0, 0);
      const local = new Date(def.getTime() - def.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      el.innerHTML = `
        <div class="vc-head"><button type="button" class="vc-back">&larr;</button>FlipSide Group Call</div>
        <div class="gc-form">
          <label>Title</label><input id="gcFTitle" maxlength="120" value="Group Call" />
          <div class="gc-when"><button type="button" data-w="now" class="on">Start now</button><button type="button" data-w="later">Schedule</button></div>
          <div id="gcFAt" style="display:none"><label>Date and time (your time)</label><input type="datetime-local" id="gcFAtInput" value="${local}" /></div>
          <div class="gc-err" id="gcFErr"></div>
        </div>
        <button type="button" class="gc-go" id="gcFGo"><b>Start Group Call</b><span>Join cards go to ${count} chat${count === 1 ? '' : 's'}</span></button>`;
      el.querySelector('.vc-back').onclick = showMain;
      el.querySelectorAll('.gc-when button').forEach(b => b.onclick = () => {
        when = b.dataset.w;
        el.querySelectorAll('.gc-when button').forEach(x => x.classList.toggle('on', x === b));
        el.querySelector('#gcFAt').style.display = when === 'later' ? '' : 'none';
        el.querySelector('#gcFGo b').textContent = when === 'later' ? 'Schedule Group Call' : 'Start Group Call';
        fit();
      });
      el.querySelector('#gcFGo').onclick = async () => {
        const go = el.querySelector('#gcFGo'); const err = el.querySelector('#gcFErr');
        err.textContent = '';
        if (!count) { err.textContent = 'Pick at least one chat or group'; return; }
        const body = { title: el.querySelector('#gcFTitle').value.trim(), convoIds: ids };
        if (when === 'later') {
          const v = el.querySelector('#gcFAtInput').value;
          const at = v ? new Date(v) : null;
          if (!at || isNaN(at) || at.getTime() < Date.now()) { err.textContent = 'Pick a time in the future'; return; }
          body.scheduledAt = at.toISOString();
        }
        go.disabled = true; go.querySelector('span').textContent = when === 'later' ? 'Scheduling…' : 'Starting…';
        try {
          const d = await api('', body);
          closeChoice();
          window.setBulkSelectMode?.(false);
          if (window.loadConversations) loadConversations();
          if (when === 'later') { await (window.alertDialog || alert)(`Scheduled for ${fmtWhen(d.groupCall.scheduledAt)}. Everyone got a card and a notification, plus a reminder 10 minutes before.`); }
          else joinGroupCall(d.groupCall.id);
        } catch (e2) { go.disabled = false; go.querySelector('span').textContent = `Join cards go to ${count} chats`; err.textContent = e2.message; }
      };
      fit();
      el.querySelector('#gcFTitle').focus();
    };
    const showZoom = () => {
      el.innerHTML = `
        <div class="vc-head"><button type="button" class="vc-back">&larr;</button>Zoom</div>
        <button type="button" class="vc-chat vc-fs"><b>FlipSide Group Call</b><span>Do the call through FlipSide instead</span></button>
        <a class="vc-zbtn" href="${esc(zoomLink)}" target="_blank" rel="noopener noreferrer"><b>Start Zoom</b><span>Opens your Zoom room</span></a>
        <button type="button" class="vc-zbtn vc-zsend"><b>Send Zoom</b><span>Your Zoom link as a message to the ${count} selected chat${count === 1 ? '' : 's'}</span></button>
        <em class="vc-note">Backup only. Use FlipSide.</em>`;
      el.querySelector('.vc-back').onclick = showMain;
      el.querySelector('.vc-fs').onclick = showForm;
      el.querySelector('a.vc-zbtn').onclick = () => setTimeout(closeChoice, 0);
      el.querySelector('.vc-zsend').onclick = async () => {
        const zb = el.querySelector('.vc-zsend');
        el.querySelectorAll('button').forEach(x => { x.disabled = true; });
        let sent = 0, failed = 0;
        for (const cid of ids) {
          zb.querySelector('span').textContent = `Sending… (${sent + failed}/${ids.length})`;
          const r = await fetch(`/api/chat/conversations/${cid}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: `Here's my Zoom link for our group call: ${zoomLink}` }) }).catch(() => null);
          if (r?.ok) sent++; else failed++;
        }
        closeChoice();
        window.setBulkSelectMode?.(false);
        if (window.loadConversations) loadConversations();
        await (window.alertDialog || alert)(`Zoom link sent to ${sent} chat${sent === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''}.`);
      };
      fit();
    };
    document.body.appendChild(el);
    choiceEl = el; btn.classList.add('vc-open');
    showMain();
    setTimeout(() => { document.addEventListener('mousedown', outside, true); document.addEventListener('touchstart', outside, true); }, 0);
  }
  addBulkButton();
  window.PRAGroupCall = { join: joinGroupCall, isActive: () => joined };
})();
