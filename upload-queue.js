// upload-queue.js -- photo/video sends that survive a bad connection.
//
// Dec 1 (John Grippo): one POST carrying all 9 of his Day-1 videos was
// all-or-nothing, and his phone dropped it six times part-way, so nothing
// ever arrived. Now:
//  - every file is its own upload, sent one after another, and each one
//    shows up in the chat the moment it finishes;
//  - files go up in 4 MB numbered chunks (server: handleChunkUploadRequest),
//    so a dropped connection only re-sends the chunk that was in flight,
//    and a network switch / coming back to the app picks up where it was;
//  - the queue (file included) is saved in IndexedDB, so even closing the
//    app doesn't lose it -- it carries on next time the chat opens;
//  - in the Android app a foreground service (PraSteps.uploadKeepAlive)
//    keeps the app running with the screen locked or the app in the
//    background, with an "Uploading videos" notification;
//  - in the iOS app the chunks are handed to an iOS background upload
//    session (PraSteps.backgroundUploadChunk), which the system keeps
//    sending while the app is suspended or the phone is locked.
// Videos are sent exactly as recorded -- never shrunk.
(function () {
  const DB_NAME = 'pra-uploads', STORE = 'jobs';
  const STALL_MS = 45000;          // no bytes moving for this long = retry the chunk
  const jobs = new Map();          // id -> job
  const rows = new Map();          // id -> bubble row element
  let running = false;
  let wakeUp = null;               // resolves the current retry wait early

  const cap = () => window.Capacitor;
  const platform = () => (cap() && cap().getPlatform ? cap().getPlatform() : 'web');
  const steps = () => (cap() && cap().Plugins ? cap().Plugins.PraSteps : null);
  // Capacitor plugin objects answer every method name (unknown ones reject),
  // so ask the native side which methods this app build really has.
  const nativeHas = (method) => {
    const h = cap() && Array.isArray(cap().PluginHeaders) ? cap().PluginHeaders.find(x => x.name === 'PraSteps') : null;
    return !!(h && (h.methods || []).some(m => m.name === method));
  };
  const iosNative = () => platform() === 'ios' && nativeHas('backgroundUploadChunk');

  // ── IndexedDB (best effort: if storing a huge file fails, the upload
  // still runs from memory, it just can't survive the app being closed) ──
  let dbPromise = null;
  function db() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('no indexedDB'));
    if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }
  function idb(mode, fn) {
    return db().then(d => new Promise((resolve, reject) => {
      const tx = d.transaction(STORE, mode);
      const out = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }));
  }
  const persistable = (j) => ({ id: j.id, convoId: j.convoId, file: j.file, name: j.name, type: j.type, size: j.size, trimStart: j.trimStart, trimEnd: j.trimEnd, kata: j.kata, replyToId: j.replyToId, caption: j.caption, batchId: j.batchId, createdAt: j.createdAt, uploadId: j.uploadId, key: j.key });
  const save = (j) => idb('readwrite', s => s.put(persistable(j))).catch(e => console.warn('[uploads] not saved for later', e && e.message));
  const forget = (id) => idb('readwrite', s => s.delete(id)).catch(() => {});

  // ── UI: one "Sending…" bubble per file in its own chat ────────────────
  function rowFor(j) {
    let row = rows.get(j.id);
    if (row) return row;
    row = document.createElement('div');
    row.className = 'bubble-row mine upload-pending-row';
    row.dataset.uploadId = j.id;
    const url = URL.createObjectURL(j.file);
    row._objectUrl = url;
    const isVideo = j.type.startsWith('video/');
    row.innerHTML = `
      <div>
        <div class="bubble-wrap">
          <div class="bubble media optimistic-bubble">
            ${isVideo && j.kata ? '<div class="bubble-kata-label">Kata Level Test</div>' : ''}
            ${isVideo ? `<video src="${url}#t=0.1" muted playsinline preload="metadata"></video>` : `<img src="${url}"/>`}
            <div class="optimistic-overlay"><div class="optimistic-pct">Waiting to send…</div></div>
            <button type="button" class="upload-cancel-btn" title="Cancel" aria-label="Cancel this upload">✕</button>
          </div>
        </div>
      </div>`;
    row.querySelector('.upload-cancel-btn').addEventListener('click', (e) => { e.stopPropagation(); cancel(j.id); });
    rows.set(j.id, row);
    return row;
  }
  function setRowText(j, text, isError) {
    const row = rowFor(j);
    row.querySelector('.optimistic-pct').textContent = text;
    row.querySelector('.optimistic-overlay').classList.toggle('optimistic-overlay-error', !!isError);
  }
  function removeRow(id) {
    const row = rows.get(id);
    if (!row) return;
    row.remove();
    if (row._objectUrl) URL.revokeObjectURL(row._objectUrl);
    rows.delete(id);
  }
  // Called after every thread render (renderMessages wipes unknown rows):
  // puts this chat's pending uploads back at the bottom, oldest first.
  function reattach() {
    const body = document.getElementById('threadBody');
    if (!body) return;
    const convoId = typeof activeConvoId !== 'undefined' ? activeConvoId : null;
    rows.forEach((row, id) => { const j = jobs.get(id); if (!j || j.convoId !== convoId) row.remove(); });
    const mine = [...jobs.values()].filter(j => j.convoId === convoId).sort((a, b) => a.createdAt - b.createdAt);
    let added = false;
    for (const j of mine) { const row = rowFor(j); if (row.parentNode !== body) { body.appendChild(row); added = true; } }
    if (added) body.scrollTop = body.scrollHeight;
  }

  // ── Android keep-alive / overall status line ──────────────────────────
  let keepAliveOn = false, lastKeepAliveText = '';
  function keepAlive(text) {
    if (platform() !== 'android' || !nativeHas('uploadKeepAlive')) return;
    if (keepAliveOn && text === lastKeepAliveText) return;
    keepAliveOn = true; lastKeepAliveText = text;
    steps().uploadKeepAlive({ text }).catch(() => {});
  }
  function keepAliveStop() {
    if (!keepAliveOn) return;
    keepAliveOn = false; lastKeepAliveText = '';
    try { steps().uploadKeepAliveStop().catch(() => {}); } catch {}
  }
  function overallText(j) {
    const pending = [...jobs.values()].sort((a, b) => a.createdAt - b.createdAt);
    const n = pending.indexOf(j) + 1;
    const kind = pending.every(x => x.type.startsWith('image/')) ? 'photo' : 'video';
    return pending.length > 1 ? `Sending ${kind} ${n} of ${pending.length} — ${j.pct || 0}%` : `Sending ${kind} — ${j.pct || 0}%`;
  }

  // ── Network helpers ────────────────────────────────────────────────────
  async function api(method, url, body) {
    const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin', cache: 'no-store' });
    let data = null; try { data = await r.json(); } catch {}
    if (!r.ok) { const e = new Error((data && data.error) || ('HTTP ' + r.status)); e.status = r.status; throw e; }
    return data;
  }
  const chunkUrl = (j, i) => `${location.origin}/api/chat/uploads/${j.uploadId}/${i}?key=${j.key}`;
  const statusUrl = (j) => `/api/chat/uploads/${j.uploadId}?key=${j.key}`;

  function putChunk(j, index, onBytes) {
    return new Promise((resolve, reject) => {
      const start = index * j.chunkSize;
      const blob = j.file.slice(start, Math.min(j.size, start + j.chunkSize));
      const xhr = new XMLHttpRequest();
      j.xhr = xhr;
      xhr.open('PUT', chunkUrl(j, index));
      let last = Date.now();
      const stall = setInterval(() => { if (Date.now() - last > STALL_MS) xhr.abort(); }, 5000);
      xhr.upload.onprogress = (e) => { last = Date.now(); onBytes(e.loaded); };
      xhr.onload = () => {
        clearInterval(stall); j.xhr = null;
        let data = null; try { data = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else { const e = new Error((data && data.error) || ('HTTP ' + xhr.status)); e.status = xhr.status; reject(e); }
      };
      xhr.onerror = () => { clearInterval(stall); j.xhr = null; reject(new Error('network')); };
      xhr.onabort = () => { clearInterval(stall); j.xhr = null; reject(new Error(j.cancelled ? 'cancelled' : 'stalled')); };
      xhr.send(blob);
    });
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(blob);
    });
  }

  // Waits for the backoff, or less if the connection comes back / the app
  // comes back to the front.
  function waitForRetry(ms) {
    return new Promise((resolve) => {
      const t = setTimeout(done, ms);
      function done() { clearTimeout(t); if (wakeUp === done) wakeUp = null; resolve(); }
      wakeUp = done;
    });
  }
  const nudge = () => { if (wakeUp) wakeUp(); };
  window.addEventListener('online', nudge);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { nudge(); kick(); } });

  // ── One file ───────────────────────────────────────────────────────────
  async function ensureStarted(j) {
    if (j.uploadId) {
      try { return await api('GET', statusUrl(j)); }
      catch (e) { if (e.status !== 404) throw e; j.uploadId = null; j.key = null; } // server lost it (redeploy): start this file over
    }
    const st = await api('POST', `/api/chat/conversations/${j.convoId}/uploads`, {
      clientId: j.id, name: j.name, mimeType: j.type, size: j.size, kata: !!j.kata, replyToId: j.replyToId || undefined, caption: j.caption || undefined, batchId: j.batchId || undefined,
      trimStart: j.trimStart, trimEnd: j.trimEnd,
    });
    j.uploadId = st.uploadId; j.key = st.key;
    save(j);
    return st;
  }

  async function sendJob(j) {
    let backoff = 2000;
    for (;;) {
      if (j.cancelled) return;
      try {
        let st = await ensureStarted(j);
        j.chunkSize = st.chunkSize;
        const total = st.chunks;
        let doneChunks = total - st.missing.length;
        const show = (inFlightBytes) => {
          const bytes = Math.min(j.size, doneChunks * j.chunkSize + (inFlightBytes || 0));
          j.pct = Math.min(99, Math.floor(bytes / j.size * 100));
          setRowText(j, `Sending… ${j.pct}%`);
          keepAlive(overallText(j));
        };
        show(0);
        // iOS's background uploader first; if it stalls while the app is
        // open (it gives up after quick retries, e.g. during a server
        // restart), this file finishes over the app's own connection.
        if (st.missing.length && iosNative() && !j.iosStalled) {
          // Hand every missing chunk to iOS's background uploader, then
          // watch the server fill in (works with the app suspended too).
          for (const i of st.missing) {
            if (j.cancelled) return;
            const start = i * j.chunkSize;
            const data = await blobToBase64(j.file.slice(start, Math.min(j.size, start + j.chunkSize)));
            await steps().backgroundUploadChunk({ url: chunkUrl(j, i), data, tag: j.uploadId + ':' + i });
          }
          let lastMissing = st.missing.length, lastChange = Date.now();
          for (;;) {
            if (j.cancelled) return;
            await waitForRetry(2500);
            st = await api('GET', statusUrl(j));
            doneChunks = total - st.missing.length;
            show(0);
            if (!st.missing.length) break;
            if (st.missing.length !== lastMissing) { lastMissing = st.missing.length; lastChange = Date.now(); }
            else if (Date.now() - lastChange > 30000 && document.visibilityState === 'visible') { j.iosStalled = true; break; } // stuck: send the rest directly
          }
          if (st.missing.length) continue;
        } else {
          for (const i of st.missing) {
            if (j.cancelled) return;
            await putChunk(j, i, show);
            doneChunks++;
            backoff = 2000; // progress was made
            show(0);
          }
        }
        // All chunks in: the server posts the message (thumbnail first).
        setRowText(j, 'Almost done…');
        for (let tries = 0; ; tries++) {
          st = await api('GET', statusUrl(j));
          if (st.done) return;
          if (st.failed && !st.finishing && tries > 3) throw new Error(st.failed);
          await waitForRetry(2000);
        }
      } catch (e) {
        if (j.cancelled) return;
        // 400/403, or the chat itself gone (404 when starting): retrying won't help.
        if (e.status === 400 || e.status === 403 || (e.status === 404 && !j.uploadId)) { j.failed = e.message; setRowText(j, "Couldn't send: " + e.message, true); return; }
        console.warn('[uploads] retrying', j.name, e && e.message);
        setRowText(j, (navigator.onLine === false ? 'Waiting for connection… ' : 'Reconnecting… ') + (j.pct || 0) + '%');
        await waitForRetry(backoff);
        backoff = Math.min(backoff * 2, 30000);
      }
    }
  }

  async function run() {
    if (running) return;
    running = true;
    try {
      for (;;) {
        const next = [...jobs.values()].filter(j => !j.failed && !j.cancelled).sort((a, b) => a.createdAt - b.createdAt)[0];
        if (!next) break;
        await sendJob(next);
        if (next.cancelled) continue;
        if (next.failed) continue;
        jobs.delete(next.id);
        forget(next.id);
        removeRow(next.id);
        if (typeof refreshThread === 'function' && typeof activeConvoId !== 'undefined' && activeConvoId === next.convoId) refreshThread(true);
      }
    } finally {
      running = false;
      if (![...jobs.values()].some(j => !j.failed && !j.cancelled)) keepAliveStop();
    }
  }
  function kick() { run(); }

  async function cancel(id) {
    const j = jobs.get(id);
    if (!j) return;
    if (!j.failed && !confirm('Stop sending this ' + (j.type.startsWith('video/') ? 'video' : 'photo') + '?')) return;
    j.cancelled = true;
    if (j.xhr) j.xhr.abort();
    nudge();
    jobs.delete(id);
    forget(id);
    removeRow(id);
    if (j.uploadId) fetch(statusUrl(j), { method: 'DELETE' }).catch(() => {});
    if (!jobs.size) keepAliveStop();
  }

  const VIDEO_EXT = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', webm: 'video/webm', avi: 'video/x-msvideo', '3gp': 'video/3gpp', mkv: 'video/x-matroska' };
  function typeOf(f) {
    if (f.type) return f.type;
    const ext = /\.([a-z0-9]+)$/i.exec(f.name || '')?.[1]?.toLowerCase();
    return VIDEO_EXT[ext] || (/^(jpe?g|png|gif|heic|webp)$/.test(ext || '') ? 'image/' + (ext === 'jpg' ? 'jpeg' : ext) : 'video/mp4');
  }

  // files: File/Blob list. opts (single camera clip): { trimStart, trimEnd, kata, name }; replyToId goes on the first file only.
  function enqueue(convoId, files, opts) {
    if (!convoId) return;
    opts = opts || {};
    const now = Date.now();
    const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
    const batchId = newId(); // this send's files show together as one panel
    const ids = [];
    Array.from(files).forEach((f, i) => {
      const j = {
        id: (crypto.randomUUID ? crypto.randomUUID() : String(now) + Math.random().toString(16).slice(2)),
        convoId, file: f, name: opts.name || f.name || 'upload', type: typeOf(f), size: f.size,
        batchId, trimStart: opts.trimStart, trimEnd: opts.trimEnd, kata: !!opts.kata, replyToId: i === 0 ? (opts.replyToId || undefined) : undefined,
        // Typed message rides under the last file, in the same bubble (Lee 2026-12-07).
        caption: i === files.length - 1 ? (opts.caption || undefined) : undefined, createdAt: now + i,
      };
      jobs.set(j.id, j);
      ids.push(j.id);
      save(j);
    });
    reattach();
    keepAlive('Sending…');
    run();
    // One celebration per send -- a single clip or a multi-video pick (Lee
    // 2026-12-20). Everyone, staff included; photos and drawings don't trigger it.
    const vids = Array.from(files).filter(f => typeOf(f).startsWith('video/'));
    // Played right on the "Sending…" bubble at the bottom of the chat (Lee
    // 2026-12-20), once the thread has scrolled down to it.
    if (vids.length && window.PRAUploadCelebrate) {
      setTimeout(() => {
        const row = ids.map(id => rows.get(id)).filter(r => r && r.isConnected).pop();
        try { window.PRAUploadCelebrate.show(vids, row && row.querySelector('.bubble')); } catch (e) { console.warn('[uploads] celebration', e); }
      }, 120);
    }
  }

  // Anything left from last time (app closed mid-send) carries on.
  function restore() {
    idb('readonly', s => s.getAll()).then(list => {
      (list || []).forEach(saved => { if (!jobs.has(saved.id) && saved.file) jobs.set(saved.id, Object.assign({}, saved)); });
      if (jobs.size) { reattach(); run(); }
    }).catch(() => {});
  }

  window.PRAUploads = { enqueue, reattach, cancel, restore, pendingCount: () => jobs.size };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', restore); else restore();
})();
