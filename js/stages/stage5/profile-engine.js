/**
 * Behavioural profile: pure scoring.
 * Likert items: { id, kind: 'likert', value, text, reverse?, mirror? }. Answers are 1 (strongly disagree) to 5.
 * Pairs: { id, kind: 'pair', a: { value, text }, b: { value, text }, mirror? }. Answers are 'a' or 'b'.
 * mirror names the item that asks the same thing in other words.
 */
const keyed = (item, answer) => (item.reverse ? 6 - answer : answer);
const chosen = (item, answer) => item[answer].value;

/** Each mirrored couple once, in the order asked. */
export const couples = (items) => items.filter((x) => x.mirror && items.findIndex((y) => y.id === x.mirror) > items.indexOf(x)).map((x) => [x, items.find((y) => y.id === x.mirror)]);

/** level: clear | mild | none. Only couples with two answers are judged. */
export function consistency(items, answers) {
  const checks = couples(items).filter(([x, y]) => answers[x.id] !== undefined && answers[y.id] !== undefined).map(([x, y]) => {
    if (x.kind === 'pair') return { items: [x, y], level: chosen(x, answers[x.id]) === chosen(y, answers[y.id]) ? 'none' : 'mild' };
    const [p, q] = [keyed(x, answers[x.id]), keyed(y, answers[y.id])];
    const opposite = (p >= 4 && q <= 2) || (p <= 2 && q >= 4);
    return { items: [x, y], level: opposite || Math.abs(p - q) >= 3 ? 'clear' : Math.abs(p - q) === 2 ? 'mild' : 'none' };
  });
  const cost = checks.reduce((n, c) => n + (c.level === 'clear' ? 1 : c.level === 'mild' ? 0.4 : 0), 0);
  return { checks, flags: checks.filter((c) => c.level !== 'none'), percent: checks.length ? Math.round(100 * (1 - cost / checks.length)) : 0 };
}

/** 0..100 per value: 80% from ratings, 20% from how often it was picked in a pair. */
export function valueScores(items, answers, values) {
  return values.map((v) => {
    const ratings = items.filter((x) => x.kind === 'likert' && x.value === v.id && answers[x.id] !== undefined).map((x) => keyed(x, answers[x.id]));
    const pairs = items.filter((x) => x.kind === 'pair' && answers[x.id] && [x.a.value, x.b.value].includes(v.id));
    const rated = ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length - 1) / 4 : null;
    const picked = pairs.length ? pairs.filter((x) => chosen(x, answers[x.id]) === v.id).length / pairs.length : null;
    const score = rated === null ? picked ?? 0 : picked === null ? rated : 0.8 * rated + 0.2 * picked;
    return { ...v, score: Math.round(score * 100) };
  });
}

/** 70% consistency, 30% average profile, scaled by the share of items answered. */
export function scoreProfile(items, answers, values) {
  const done = items.filter((x) => answers[x.id] !== undefined).length;
  const c = consistency(items, answers);
  const profile = valueScores(items, answers, values);
  const average = profile.reduce((n, v) => n + v.score, 0) / profile.length;
  const ratings = items.filter((x) => x.kind === 'likert' && answers[x.id] !== undefined);
  const extreme = ratings.length ? ratings.filter((x) => [1, 5].includes(answers[x.id])).length / ratings.length : 0;
  const middle = ratings.length ? ratings.filter((x) => answers[x.id] === 3).length / ratings.length : 0;
  return { score: Math.round((0.7 * c.percent + 0.3 * average) * (done / items.length)), done, total: items.length, consistency: c, profile, extreme, middle };
}
