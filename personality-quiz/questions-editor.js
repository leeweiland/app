// Quiz question editor shared by admin-panel.html (Training Personality tab)
// and personality-quiz/admin.html. Needs quiz-core.js loaded first.
//   PRAQuizQuestionsEditor.render(containerEl, config, onChange)
// Edits config.questions in place and calls onChange() after every edit.
// Multiple-choice format: { text, dim, options: [{ text, pole, weight }] }.
(function (global) {
  const CSS = `
  .pqe-balance { display:flex; flex-wrap:wrap; gap:8px; margin:0 0 12px; }
  .pqe-chip { font-size:.72rem; padding:5px 9px; border-radius:6px; border:1px solid rgba(255,255,255,.14); background:rgba(255,255,255,.04); color:#ddd; }
  .pqe-chip.ok { border-color:rgba(63,185,80,.55); }
  .pqe-chip.off { border-color:rgba(248,81,73,.7); color:#ffb3ad; }
  .pqe-help { font-size:.75rem; color:#8b949e; line-height:1.45; margin:0 0 12px; }
  .pqe-q { padding:12px 0; border-top:1px solid rgba(255,255,255,.08); }
  .pqe-head { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
  .pqe-num { width:24px; flex-shrink:0; font-size:.75rem; color:#8b949e; text-align:right; }
  .pqe-text { flex:1 1 220px; min-width:0; background:rgba(255,255,255,.04); border:1px solid rgba(255,255,255,.14); border-radius:8px; color:#fff; padding:7px 9px; font:inherit; font-size:.82rem; }
  .pqe-qtext { font-weight:600; }
  .pqe-opts { margin:8px 0 0 32px; display:flex; flex-direction:column; gap:6px; }
  .pqe-opt { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
  .pqe-sel { background:#0d1117; border:1px solid rgba(255,255,255,.14); border-radius:8px; color:#fff; padding:6px 8px; font:inherit; font-size:.78rem; }
  .pqe-btn { background:transparent; border:1px solid rgba(255,255,255,.14); border-radius:6px; color:#aaa; padding:5px 8px; cursor:pointer; font-size:.72rem; }
  .pqe-btn:hover { color:#fff; border-color:rgba(0,155,255,.6); }
  .pqe-del:hover { color:#f85149; border-color:rgba(248,81,73,.6); }
  .pqe-warn { font-size:.7rem; color:#ffb3ad; margin:6px 0 0 32px; }
  .pqe-add { margin-top:10px; border-style:dashed; padding:8px 14px; }`;

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

  function render(container, config, onChange) {
    if (!document.getElementById('pqe-style')) {
      const st = document.createElement('style'); st.id = 'pqe-style'; st.textContent = CSS; document.head.appendChild(st);
    }
    const Q = PRAQuiz;
    if (!Array.isArray(config.questions)) config.questions = [];
    const qs = config.questions;
    const dimOf = q => Q.DIMENSIONS.find(x => x.key === q.dim) || Q.DIMENSIONS[0];
    const changed = () => { onChange && onChange(); drawBalance(); };

    container.innerHTML = `
      <p class="pqe-help">Multiple choice, scored on 16Personalities' five traits (the 4-letter type plus Assertive/Turbulent). Each answer is an everyday behavior that leans toward one letter: <b>Strong</b> = clearly, <b>Lean</b> = a little.
      Give every question one Strong and one Lean option for each letter, use situations everyone runs into, and write each option as a habit, never a virtue or a flaw. The quiz shows the options in the order listed here.</p>
      <div class="pqe-balance"></div>
      <div class="pqe-list"></div>
      <button type="button" class="pqe-btn pqe-add">+ Add Question</button>`;
    const balEl = container.querySelector('.pqe-balance');
    const list = container.querySelector('.pqe-list');

    // A question is balanced when its options pull equally hard each way.
    function qBalanced(q) {
      const d = dimOf(q); let a = 0, b = 0;
      (q.options || []).forEach(o => { if (o.pole === d.a) a += o.weight; else if (o.pole === d.b) b += o.weight; });
      return a === b && a > 0;
    }

    function drawBalance() {
      balEl.innerHTML = `<span class="pqe-chip">${qs.length} questions</span>` + Q.DIMENSIONS.map(d => {
        const mine = qs.filter(q => q.dim === d.key);
        const ok = mine.length > 0 && mine.every(qBalanced);
        return `<span class="pqe-chip ${ok ? 'ok' : 'off'}" title="${ok ? 'Every question pulls equally both ways' : 'A question here leans more one way than the other'}">${d.name} (${d.a}/${d.b}): ${mine.length}</span>`;
      }).join('');
      list.querySelectorAll('.pqe-q').forEach((el, i) => {
        const w = el.querySelector('.pqe-warn');
        if (w) w.style.display = qs[i] && qBalanced(qs[i]) ? 'none' : 'block';
      });
    }

    function poleOptions(q, current) {
      const d = dimOf(q);
      return [[d.a, d.aName], [d.b, d.bName]].map(([l, n]) => `<option value="${l}" ${l === current ? 'selected' : ''}>${n} (${l})</option>`).join('');
    }

    function drawList() {
      list.innerHTML = '';
      qs.forEach((q, i) => {
        if (!Q.DIMENSIONS.some(d => d.key === q.dim)) q.dim = 'EI';
        const d = dimOf(q);
        if (!Q.isChoice(q)) {
          // An older two-option question becomes a choice question to finish writing.
          const l = q.leftIs || q.agree || d.a, r = l === d.a ? d.b : d.a;
          q.options = [
            { text: q.left || '', pole: l, weight: 2 }, { text: '', pole: l, weight: 1 },
            { text: '', pole: r, weight: 1 }, { text: q.right || '', pole: r, weight: 2 },
          ];
          delete q.left; delete q.right; delete q.leftIs; delete q.agree;
        }
        const el = document.createElement('div');
        el.className = 'pqe-q';
        el.innerHTML = `
          <div class="pqe-head">
            <span class="pqe-num">${i + 1}.</span>
            <input type="text" class="pqe-text pqe-qtext" value="${esc(q.text)}" placeholder="Question (e.g. A move that was landing last week isn't landing today. You:)">
            <select class="pqe-sel pqe-dim">${Q.DIMENSIONS.map(x => `<option value="${x.key}" ${x.key === q.dim ? 'selected' : ''}>${x.name} (${x.a}/${x.b})</option>`).join('')}</select>
            <button type="button" class="pqe-btn pqe-up" title="Move up">↑</button>
            <button type="button" class="pqe-btn pqe-down" title="Move down">↓</button>
            <button type="button" class="pqe-btn pqe-del">Remove</button>
          </div>
          <div class="pqe-opts"></div>
          <div class="pqe-warn">This question pulls harder one way. Give each letter one Strong and one Lean option.</div>`;
        const optsEl = el.querySelector('.pqe-opts');
        q.options.forEach((o, j) => {
          if (o.pole !== d.a && o.pole !== d.b) o.pole = d.a;
          if (o.weight !== 1 && o.weight !== 2) o.weight = 1;
          const row = document.createElement('div');
          row.className = 'pqe-opt';
          row.innerHTML = `
            <input type="text" class="pqe-text" value="${esc(o.text)}" placeholder="Answer option">
            <select class="pqe-sel pqe-pole">${poleOptions(q, o.pole)}</select>
            <select class="pqe-sel pqe-weight"><option value="2" ${o.weight === 2 ? 'selected' : ''}>Strong</option><option value="1" ${o.weight === 1 ? 'selected' : ''}>Lean</option></select>
            <button type="button" class="pqe-btn pqe-oup" title="Move up">↑</button>
            <button type="button" class="pqe-btn pqe-del pqe-odel" title="Remove option">✕</button>`;
          row.querySelector('.pqe-text').addEventListener('input', e => { o.text = e.target.value; changed(); });
          row.querySelector('.pqe-pole').addEventListener('change', e => { o.pole = e.target.value; changed(); });
          row.querySelector('.pqe-weight').addEventListener('change', e => { o.weight = Number(e.target.value); changed(); });
          row.querySelector('.pqe-oup').addEventListener('click', () => { if (j > 0) { [q.options[j - 1], q.options[j]] = [q.options[j], q.options[j - 1]]; drawList(); changed(); } });
          row.querySelector('.pqe-odel').addEventListener('click', () => { if (q.options.length > 2) { q.options.splice(j, 1); drawList(); changed(); } });
          optsEl.appendChild(row);
        });
        const addOpt = document.createElement('button');
        addOpt.type = 'button'; addOpt.className = 'pqe-btn'; addOpt.textContent = '+ Option'; addOpt.style.alignSelf = 'flex-start';
        addOpt.addEventListener('click', () => { q.options.push({ text: '', pole: d.a, weight: 1 }); drawList(); changed(); });
        optsEl.appendChild(addOpt);

        el.querySelector('.pqe-qtext').addEventListener('input', e => { q.text = e.target.value; changed(); });
        el.querySelector('.pqe-dim').addEventListener('change', e => {
          const old = dimOf(q); q.dim = e.target.value; const nd = dimOf(q);
          q.options.forEach(o => { o.pole = o.pole === old.b ? nd.b : nd.a; });
          drawList(); changed();
        });
        el.querySelector('.pqe-up').addEventListener('click', () => { if (i > 0) { [qs[i - 1], qs[i]] = [qs[i], qs[i - 1]]; drawList(); changed(); } });
        el.querySelector('.pqe-down').addEventListener('click', () => { if (i < qs.length - 1) { [qs[i + 1], qs[i]] = [qs[i], qs[i + 1]]; drawList(); changed(); } });
        el.querySelector('.pqe-del').addEventListener('click', () => {
          if (!confirm('Remove question ' + (i + 1) + '?')) return;
          qs.splice(i, 1); drawList(); changed();
        });
        list.appendChild(el);
      });
      drawBalance();
    }

    container.querySelector('.pqe-add').addEventListener('click', () => {
      qs.push({ text: '', dim: 'EI', options: [
        { text: '', pole: 'E', weight: 2 }, { text: '', pole: 'E', weight: 1 },
        { text: '', pole: 'I', weight: 1 }, { text: '', pole: 'I', weight: 2 },
      ] });
      drawList(); changed();
      const inputs = list.querySelectorAll('.pqe-qtext');
      inputs[inputs.length - 1]?.focus();
    });

    drawList();
  }

  global.PRAQuizQuestionsEditor = { render };
})(window);
