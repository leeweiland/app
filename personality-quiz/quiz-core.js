// Shared Training Personality quiz logic: the five 16Personalities-style
// trait scales, the 7-circle answer scale, and scoring. Used by the quiz
// (index.html), the results page and both admin question editors.
//
// Question format (multiple choice, v5 2026-12-17):
//   { text: "A move that was landing last week isn't landing today:", dim: "AT",
//     options: [ { text: "...", pole: "A", weight: 2 }, ... ] }
// Each option is an everyday behavior that leans one way: weight 2 = clearly,
// 1 = a little. Every question has one of each (2 + 1 per side) so it stays
// balanced, and no option should read as the "better" person.
// Older formats below still score.
// "This or that" (v4):
//   { text: "Learning a windmill, you'd rather...", left: "...", right: "...",
//     dim: "EI" | "SN" | "TF" | "JP" | "AT", leftIs: <letter of that trait> }
// The answer is 7 circles between the two options, so nobody can lean both
// ways on one question. The old agree/disagree format let people who agree
// with most statements cancel themselves out to ~50% on every trait.
// Keep each trait balanced (same number of questions with each pole on the
// left) so clicking down one side doesn't produce a type.
(function (global) {
  const DIMENSIONS = [
    { key: 'EI', name: 'Mind',     a: 'E', b: 'I', aName: 'Extraverted', bName: 'Introverted' },
    { key: 'SN', name: 'Energy',   a: 'S', b: 'N', aName: 'Observant',   bName: 'Intuitive' },
    { key: 'TF', name: 'Nature',   a: 'T', b: 'F', aName: 'Thinking',    bName: 'Feeling' },
    { key: 'JP', name: 'Tactics',  a: 'J', b: 'P', aName: 'Judging',     bName: 'Prospecting' },
    { key: 'AT', name: 'Identity', a: 'A', b: 'T', aName: 'Assertive',   bName: 'Turbulent' },
  ];

  // Left to right: strongly the left option ... strongly the right option.
  const SCALE = [-3, -2, -1, 0, 1, 2, 3];

  function dimOf(q) { return DIMENSIONS.find(x => x.key === q?.dim); }
  function isBipolar(q) { return q && typeof q.left === 'string' && typeof q.right === 'string'; }
  function isChoice(q) { return q && Array.isArray(q.options); }

  function isValidQuestion(q) {
    const d = dimOf(q);
    if (!d) return false;
    if (isChoice(q)) return q.options.length >= 2 && q.options.every(o => o && typeof o.text === 'string' && (o.pole === d.a || o.pole === d.b) && (o.weight === 1 || o.weight === 2));
    if (isBipolar(q)) return q.leftIs === d.a || q.leftIs === d.b;
    return typeof q.text === 'string' && (q.agree === d.a || q.agree === d.b); // old agree/disagree item
  }

  // answers[i] is -3..3 for questions[i] (negative = toward the left option;
  // for an old agree item, positive = agree).
  // Returns { mbti: "INTJ", identity: "A", code: "INTJ-A",
  //           traits: { EI: 38, ... } }  -- traits = % toward the FIRST letter.
  function score(questions, answers) {
    const sums = {}, counts = {}, strongest = {};
    DIMENSIONS.forEach(d => { sums[d.key] = 0; counts[d.key] = 0; strongest[d.key] = 0; });
    questions.forEach((q, i) => {
      if (!isValidQuestion(q)) return;
      const v = Number(answers[i]);
      if (!Number.isFinite(v)) return;
      const d = dimOf(q);
      let signed, max = 3; // + = toward the first letter
      if (isChoice(q)) {
        const o = q.options[v]; if (!o) return;
        signed = o.pole === d.a ? o.weight : -o.weight;
        max = 2;
      } else if (isBipolar(q)) signed = q.leftIs === d.a ? -v : v;
      else signed = q.agree === d.a ? v : -v;
      sums[d.key] += signed / max; // each question counts the same, -1..1
      counts[d.key] += 1;
      if (Math.abs(signed) > Math.abs(strongest[d.key])) strongest[d.key] = signed;
    });
    const traits = {}, letters = {};
    DIMENSIONS.forEach(d => {
      const n = counts[d.key];
      const pct = n ? 50 + (50 * sums[d.key]) / n : 50;
      traits[d.key] = Math.round(pct);
      // Exact tie: go with the single strongest answer on that scale.
      const lean = sums[d.key] !== 0 ? sums[d.key] : strongest[d.key];
      letters[d.key] = lean >= 0 ? d.a : d.b;
    });
    const mbti = letters.EI + letters.SN + letters.TF + letters.JP;
    return { mbti, identity: letters.AT, code: mbti + '-' + letters.AT, traits };
  }

  // Per-trait balance for the admin editors: how many questions put each
  // pole on the LEFT (old agree items count by the pole agreeing points to).
  function balance(questions) {
    const out = {};
    DIMENSIONS.forEach(d => { out[d.key] = { [d.a]: 0, [d.b]: 0 }; });
    (questions || []).forEach(q => {
      if (!isValidQuestion(q)) return;
      if (isChoice(q)) { q.options.forEach(o => { out[q.dim][o.pole] += o.weight; }); return; }
      out[q.dim][isBipolar(q) ? q.leftIs : q.agree] += 1;
    });
    return out;
  }

  global.PRAQuiz = { DIMENSIONS, SCALE, score, balance, isValidQuestion, isBipolar, isChoice };
})(window);
