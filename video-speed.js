// video-speed.js -- replaced by pra-player.js (the one player for every
// video, speed pill included). Kept so an old page that still asks for
// this file gets the new player.
(function () {
  if (window.PRAPlayer || document.querySelector('script[src*="pra-player.js"]')) return;
  const s = document.createElement('script'); s.src = '/chat-app/pra-player.js'; document.head.appendChild(s);
})();
