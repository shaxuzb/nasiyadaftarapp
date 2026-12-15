// Finding the customer someone named out loud. People say "Shaxzod akaga",
// the list says "Shahzod" or "Шахзод"; the assistant has to see one person
// there, and has to notice when there are two.

export interface MatchableCustomer {
  id: number;
  fullName: string;
  phone?: string;
}

export interface CustomerMatch<T extends MatchableCustomer> {
  customer: T;
  /** 0..1: how sure the name points at this customer. */
  score: number;
}

export type CustomerResolution<T extends MatchableCustomer> =
  | { status: "found"; customer: T }
  | { status: "choose"; candidates: T[] }
  | { status: "new" };

const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z",
  и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh",
  ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya", ў: "o", ғ: "g", қ: "q",
  ҳ: "h", ә: "a", ө: "o", ү: "u", ұ: "u", і: "i", ң: "n", ҷ: "j", ӣ: "i",
  ӯ: "u",
};

/**
 * Words said around a name that are not the name: forms of address and
 * kinship ("aka", "opa", "brat"). Dropped from both sides before comparing.
 */
const ADDRESS_WORDS = new Set([
  "aka", "akam", "akamiz", "akasi", "opa", "opam", "opasi", "opajon", "uka",
  "ukam", "ukasi", "singil", "singlim", "xola", "hola", "xolam", "amaki",
  "amakim", "toga", "togam", "buvi", "buvijon", "bobo", "bobojon", "ota",
  "ona", "kelin", "kelinoy", "hoji", "domla", "mullo", "brat", "bratan",
  "apa", "apajon", "aga", "apake", "aje", "ake", "abi", "abla", "jon",
  "janob", "xonim", "honim", "mister",
]);

/** Endings Uzbek adds to a name in a sentence: "Shaxzodga", "Alining". */
const CASE_ENDINGS = ["larga", "lardan", "larning", "ning", "dan", "nga", "ga", "ka", "qa", "ni", "da", "ga"];

/**
 * One spelling for the many ways a name is written: Cyrillic or Latin, "x" or
 * "h", "o'" or "o‘" or "o", "q" or "k". Used only to compare, never shown.
 */
export function normalizeName(value: string): string {
  let text = value.toLowerCase().normalize("NFKC");
  text = [...text].map((char) => CYRILLIC[char] ?? char).join("");
  return text
    .replace(/(o|g)['‘’`ʻʼ]/g, "$1")
    .replace(/['‘’`ʻʼ]/g, "")
    .replace(/x/g, "h")
    .replace(/q/g, "k")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripEnding(word: string): string {
  for (const ending of CASE_ENDINGS) {
    if (word.length - ending.length >= 3 && word.endsWith(ending)) {
      return word.slice(0, -ending.length);
    }
  }
  return word;
}

/** The words that name the person, without forms of address. */
export function nameTokens(value: string, { query = false } = {}): string[] {
  const words = normalizeName(value).split(" ").filter(Boolean);
  const tokens: string[] = [];
  for (const word of words) {
    // "akaga", "opaning": a form of address with a case ending on it.
    if (ADDRESS_WORDS.has(word) || ADDRESS_WORDS.has(stripEnding(word))) continue;
    tokens.push(query ? stripEnding(word) : word);
  }
  // Nothing left but a form of address ("Aka"): compare what there was.
  return tokens.length ? tokens : words;
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function tokenSimilarity(query: string, name: string): number {
  if (query === name) return 1;
  // A name cut short when spoken ("Shax" for "Shaxzod") or a case ending left on.
  if (query.length >= 3 && (name.startsWith(query) || query.startsWith(name))) {
    return name.length >= 3 ? 0.9 : 0.6;
  }
  const distance = editDistance(query, name);
  return Math.max(0, 1 - distance / Math.max(query.length, name.length));
}

/** 0..1: how well the spoken name fits the customer's name. */
export function scoreName(query: string, fullName: string): number {
  const asked = nameTokens(query, { query: true });
  const name = nameTokens(fullName);
  if (!asked.length || !name.length) return 0;
  let total = 0;
  for (const token of asked) {
    let best = 0;
    for (const candidate of name) best = Math.max(best, tokenSimilarity(token, candidate));
    total += best;
  }
  // Every word said has to be there; a longer name than what was said is fine.
  return total / asked.length;
}

function digitsOf(value: string | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

export function findCustomers<T extends MatchableCustomer>(
  query: string,
  customers: readonly T[],
  limit = 5,
): CustomerMatch<T>[] {
  const digits = digitsOf(query);
  const matches: CustomerMatch<T>[] = [];
  for (const customer of customers) {
    let score = scoreName(query, customer.fullName);
    // Four or more digits said: a phone number, or its end.
    if (digits.length >= 4 && digitsOf(customer.phone).endsWith(digits)) score = Math.max(score, 0.97);
    if (score >= 0.6) matches.push({ customer, score });
  }
  matches.sort((a, b) => b.score - a.score || a.customer.fullName.localeCompare(b.customer.fullName));
  return matches.slice(0, limit);
}

const SURE = 0.86;
const POSSIBLE = 0.74;

/**
 * One customer the name surely means, a few it might mean (the user picks),
 * or none: then a new customer by that name.
 */
export function resolveCustomer<T extends MatchableCustomer>(
  query: string,
  customers: readonly T[],
): CustomerResolution<T> {
  const matches = findCustomers(query, customers, 6).filter((match) => match.score >= POSSIBLE);
  if (!matches.length) return { status: "new" };
  const [best, second] = matches;
  const close = matches.filter((match) => best.score - match.score < 0.08);
  if (best.score >= SURE && close.length === 1 && (!second || best.score - second.score >= 0.08)) {
    return { status: "found", customer: best.customer };
  }
  return { status: "choose", candidates: matches.slice(0, 4).map((match) => match.customer) };
}
