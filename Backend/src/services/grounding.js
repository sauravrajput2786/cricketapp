const WORD_NUMBERS = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, century: 100,
};

// Words that claim a result. Numbers alone can't show that these are true.
const RESULT_WORDS = /\b(won|wins?|winning|winners?|victory|lost|loses?|beat|beaten|chas(?:e|ed|es|ing)|defend(?:s|ed|ing)?|target|tied?|record)\b/gi;

const words = (text) => new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);

export function numbersIn(text) {
  const digits = text.match(/\d+(?:\.\d+)?/g) ?? [];
  const spelled = [...words(text)].filter((w) => Object.hasOwn(WORD_NUMBERS, w)).map((w) => WORD_NUMBERS[w]);
  return new Set([...digits, ...spelled].map(Number));
}

/**
 * True when AI text uses only numbers, names and result words that are in the source text.
 * `names` lists every player and team in the match.
 */
export function isGrounded(text, source, names) {
  const known = numbersIn(source);
  for (const number of numbersIn(text)) if (!known.has(number)) return false;

  const used = words(text);
  const allowed = words(source);
  if ((text.match(RESULT_WORDS) ?? []).some((word) => !allowed.has(word.toLowerCase()))) return false;
  return names
    .flatMap((name) => name.toLowerCase().split(' '))
    .every((part) => !used.has(part) || allowed.has(part));
}

export const namesIn = (match) => match.teams.flatMap((team) => [team.name, ...team.players]);
