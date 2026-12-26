/** Rule-based prompt and follow-up checks. Pure functions, so tools/validate.mjs can run them on the model prompts. */
const text = (s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ');
export const hasAny = (haystack, terms) => terms.some((t) => haystack.includes(t.toLowerCase()));
export const countWords = (s) => (s.match(/\S+/g) ?? []).length;

const INPUT = /\b(inputs?|given|takes?|receives?|accepts?|parameters?|(array|list|string|grid|matrix|vector) of)\b/;
const OUTPUT = /\b(outputs?|returns?|returning|prints?)\b/;
const SIZE = /\bup to [\d,]{2,}|\bat most [\d,]{2,}|(<=|≤|<)\s*[\d,]{2,}|10\s*\^\s*\d|10[⁴⁵⁶]|\b\d{1,3}(,\d{3})+\b|\b\d{4,}\b/;
const COMPLEXITY = /\bo\s?\([^)]+\)|\b(linear|logarithmic|constant|quadratic) (time|space)\b/;
const STRUCTURE = /\b(hash ?(map|set|table)|dictionary|two pointers?|sliding window|stack|queue|heap|binary search|dynamic programming|dp|bfs|dfs|breadth-first|depth-first|linked list|prefix sums?|recursion|greedy|union[- ]find)\b/;
const LANGUAGE = /c\+\+|\b(java|python)\b/;
const STEPS = /step[- ]by[- ]step|\bone step at a time\b|\bstep 1\b|\bbefore (you write|writing|coding|any code|the code)\b|\bfirst\b.{0,120}\bthen\b|\bexplain (the|your) (approach|plan|idea|reasoning)\b|\bwait for my\b/;
const ROLE = /\b(act as|you are an?|role:)\b/;
const FORMAT = /\b(output format|format:|only the code|one code block|comments?|code block|no (extra )?explanation|dry run)\b/;

/** Six signals, 100 points. problem supplies { entry, approach: [], edges: [{ label, any }] }. */
export function gradePrompt(prompt, problem) {
  const t = text(prompt);
  const words = countWords(prompt);
  const input = INPUT.test(t);
  const output = OUTPUT.test(t);
  const size = SIZE.test(t);
  const complexity = COMPLEXITY.test(t);
  const fits = hasAny(t, problem.approach);
  const named = STRUCTURE.test(t);
  const edges = problem.edges.filter((e) => hasAny(t, e.any));
  const missing = problem.edges.filter((e) => !edges.includes(e)).map((e) => e.label);
  const language = LANGUAGE.test(t);
  const signature = t.replace(/\bo\s?\([^)]*\)/g, '').includes(`${problem.entry.toLowerCase()}(`) || /\b(?!o\b)[a-z_]\w{2,}\([^()]*[a-z][^()]*\)/.test(t.replace(/\bo\s?\([^)]*\)/g, ''));
  const steps = STEPS.test(t);

  const signals = [
    { label: 'Input and output', points: (input ? 10 : 0) + (output ? 10 : 0), max: 20, tip: !input && !output ? 'Say what the function receives and what it returns.' : input ? 'Say exactly what the function returns.' : 'Describe the input: its type, and what the values mean.' },
    { label: 'Constraints and complexity', points: (size ? 10 : 0) + (complexity ? 10 : 0), max: 20, tip: !size && !complexity ? 'Give the largest input size and a target such as O(n).' : size ? 'Add a target complexity, such as O(n) time.' : 'Give the largest input size, because it justifies your target.' },
    { label: 'Data structure or algorithm', points: fits ? 20 : named ? 8 : 0, max: 20, tip: named ? `You named a technique, but it is not the usual fit here. Consider: ${problem.approach[0]}.` : `Choose the technique yourself. Here, consider: ${problem.approach[0]}.` },
    { label: 'Edge cases', points: Math.min(15, edges.length * 5), max: 15, tip: `Name at least three. Not mentioned yet: ${missing.slice(0, 3).join(', ')}.` },
    { label: 'Language and signature', points: (language ? 7 : 0) + (signature ? 8 : 0), max: 15, tip: !language && !signature ? `Name the language and the exact signature, such as ${problem.signature}.` : language ? `Add the exact signature, such as ${problem.signature}.` : 'Name the language: C++, Java or Python.' },
    { label: 'Step-by-step instruction', points: steps ? 10 : 0, max: 10, tip: 'Ask for the approach first and the code after it, so that you can correct the plan early.' },
  ];
  const raw = signals.reduce((n, s) => n + s.points, 0);
  const extras = [!ROLE.test(t) && 'a role, such as “You are a careful Java developer”', !FORMAT.test(t) && 'an output format, such as “one code block with short comments”'].filter(Boolean);
  // A list of keywords is not a prompt.
  const short = words < 25;
  return { score: short ? Math.min(raw, 40) : raw, max: 100, signals, words, short, extras };
}

/** Checks a follow-up the user wrote. 30 points: names each flaw, gives a failing input, limits the change. */
export function gradeFollowup(message, flaws) {
  const t = text(message);
  const named = flaws.map((f) => hasAny(t, f.terms));
  const example = /\[[^\]]*\]|(?<![<>!])=\s*-?\d|\bempty (list|array|input|vector)\b|\b\d+\s*(%|\.\.)/.test(t);
  const scoped = /\b(only|just)\b.{0,60}\b(change|fix|edit|line|lines|part)|\b(change|fix|edit|update)\b.{0,30}\bonly\b|\bkeep (the rest|everything|the other|it)\b|\b(do not|don't) (change|rewrite|touch)\b|\bleave the rest\b/.test(t);
  const checks = [
    ...flaws.map((f, i) => ({ label: `Names the problem: ${f.title.toLowerCase()}`, pass: named[i], points: 16 / flaws.length })),
    { label: 'Gives an input that fails', pass: example, points: 8 },
    { label: 'Limits the change', pass: scoped, points: 6 },
  ];
  return { checks, score: Math.round(checks.reduce((n, c) => n + (c.pass ? c.points : 0), 0)), max: 30 };
}
