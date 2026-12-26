/** Rule-based email checks. Pure functions, so tools/validate.mjs can run them on the model emails. */
export const MIN_WORDS = 120;
export const MAX_WORDS = 180;

export const countWords = (text) => (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.,:%/-]*/gu) ?? []).length;

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE = new RegExp(`\\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\\b|\\btomorrow\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}\\b|\\b${MONTH}\\s+\\d{1,2}\\b|\\b\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?\\b`, 'i');
const GREETING = /^(dear|hello|hi|good (morning|afternoon|evening))\b\s+\S+/i;
const PURPOSE = /\b(i am writing|i'm writing|writing to|this (e-?mail|note|message) (is|covers|explains)|i (would|'d) like to|i want to|i need to|to (inform|update|let you know|request|hand over|apologi[sz]e|clarify|correct|confirm|share)|please find|here is|below is)\b/i;
const SIGN_OFF = /^(best|kind|warm)?\s*(regards|wishes)\b|^(yours )?(sincerely|faithfully|truly)\b|^(many )?thanks\b|^thank you\b/i;
const REQUEST = /\b(please|could you|would you|can you|could we|i will|i'll|we will|next step|action)\b/i;
const CASUAL = /\b(asap|gonna|wanna|gotta|pls|plz|thx|btw|hey|u|ur|yeah|nope|lol|guys)\b|!{2,}|\?{2,}/i;

const normalise = (text) => text.replace(/[’‘]/g, "'");

export function gradeEmail({ subject, body }, prompt) {
  const text = normalise(body).trim();
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const subjectWords = countWords(subject);
  const words = countWords(text);
  const lower = `${normalise(subject)}\n${text}`.toLowerCase();
  const afterGreeting = lines.slice(GREETING.test(lines[0] ?? '') ? 1 : 0).join(' ').split(/\s+/).slice(0, 45).join(' ');
  const bullets = lines.filter((l) => /^([-*•–]|\d+[.)])\s*\S/.test(l)).length;
  const signIndex = lines.findIndex((l, i) => i >= Math.max(1, lines.length - 4) && l.split(/\s+/).length <= 5 && SIGN_OFF.test(l));
  // An acronym such as API is fine; several shouted words in a row are not.
  const shouting = /\b[A-Z]{3,}\b(\s+\b[A-Z]{3,}\b){2,}/.test(`${subject}\n${text}`);

  const checks = [
    { label: 'Clear subject line', pass: subjectWords >= 3 && subjectWords <= 12, tip: 'Use 3 to 12 words: the topic, then the action or date.' },
    { label: 'Greeting with a name', pass: GREETING.test(lines[0] ?? ''), tip: 'Start with a line such as “Dear Ms Rao,”.' },
    { label: 'Purpose stated early', pass: PURPOSE.test(afterGreeting), tip: 'Say why you are writing in the first two sentences: “I am writing to …”.' },
    ...prompt.mustCover.map(({ label, any, all }) => ({
      label: `Covers: ${label.toLowerCase()}`,
      pass: any ? any.some((term) => lower.includes(term)) : all.every((term) => lower.includes(term)),
      tip: 'The brief asks for this. Add one clear sentence or bullet on it.',
    })),
    { label: 'Bullets or numbered points', pass: bullets >= 2, tip: 'Put status items on separate lines that start with “-” or “1.”.' },
    { label: 'Specific day or date', pass: DATE.test(text), tip: 'Replace “soon” with a day and date, such as “Thursday, 11 March”.' },
    { label: 'Request or next step', pass: REQUEST.test(text), tip: 'Say what you will do next, or ask politely: “Could you please confirm …?”' },
    { label: 'Polite sign-off and name', pass: signIndex >= 0 && signIndex < lines.length - 1, tip: 'End with “Kind regards,” and your name on the next line.' },
    { label: `Length ${MIN_WORDS}–${MAX_WORDS} words`, pass: words >= MIN_WORDS && words <= MAX_WORDS, tip: `The body has ${words} words.` },
    { label: 'Professional tone', pass: words > 0 && !CASUAL.test(text) && !shouting, tip: 'Remove slang, short forms, capitals for emphasis and repeated punctuation.' },
  ];
  return { checks, words, score: checks.filter((c) => c.pass).length, total: checks.length };
}
