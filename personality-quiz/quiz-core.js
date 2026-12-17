// Shared Training Personality quiz logic: the five 16Personalities-style
// trait scales, the 7-circle answer scale, and scoring. Used by the quiz
// (index.html), the results page and both admin question editors.
//
// Question format ("this or that", v4 2026-12-17):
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

  function isValidQuestion(q) {
    const d = dimOf(q);
    if (!d) return false;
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
      let signed; // + = toward the first letter
      if (isBipolar(q)) signed = q.leftIs === d.a ? -v : v;
      else signed = q.agree === d.a ? v : -v;
      sums[d.key] += signed;
      counts[d.key] += 1;
      if (Math.abs(signed) > Math.abs(strongest[d.key])) strongest[d.key] = signed;
    });
    const traits = {}, letters = {};
    DIMENSIONS.forEach(d => {
      const n = counts[d.key];
      const pct = n ? 50 + (50 * sums[d.key]) / (3 * n) : 50;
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
      out[q.dim][isBipolar(q) ? q.leftIs : q.agree] += 1;
    });
    return out;
  }

  global.PRAQuiz = { DIMENSIONS, SCALE, score, balance, isValidQuestion, isBipolar };
})(window);
