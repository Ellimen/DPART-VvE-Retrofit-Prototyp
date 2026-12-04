export type DocumentDate = { iso: string | null; reason?: "partial" | "ambiguous" | "invalid" | "unrecognized" };

const monthNames = new Map<string, number>([
  ["jan", "januari", "januar", "january"], ["feb", "febr", "februari", "februar", "february"],
  ["mrt", "maart", "mar", "marz", "maerz", "march"], ["apr", "april"], ["mei", "mai", "may"],
  ["jun", "juni", "june"], ["jul", "juli", "july"], ["aug", "augustus", "august"],
  ["sep", "sept", "september"], ["okt", "oct", "oktober", "october"], ["nov", "november"], ["dec", "dez", "december", "dezember"],
].flatMap((names, i) => names.map((name) => [name, i + 1] as const)));

function calendarDate(year: number, month: number, day: number): DocumentDate {
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (![year, month, day].every(Number.isInteger) || year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > days[month - 1]) return { iso: null, reason: "invalid" };
  return { iso: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` };
}

// Parse only complete, unambiguous calendar dates. Do not use Date.parse on
// locale-dependent text, add missing day/month parts or shift dates to UTC.
export function parseDocumentDate(value: string): DocumentDate {
  const text = value.normalize("NFKC").trim();
  const numericText = text.replace(/\s*([./-])\s*/g, "$1");
  let match = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/.exec(numericText);
  if (match) return calendarDate(Number(match[1]), Number(match[3]), Number(match[4]));
  match = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)?$/.exec(text);
  if (match) return calendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
  match = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/.exec(numericText);
  if (match) {
    const first = Number(match[1]), second = Number(match[3]), year = Number(match[4]);
    const dayFirst = calendarDate(year, second, first), monthFirst = calendarDate(year, first, second);
    if (dayFirst.iso && monthFirst.iso && dayFirst.iso !== monthFirst.iso) return { iso: null, reason: "ambiguous" };
    return dayFirst.iso ? dayFirst : monthFirst;
  }
  const words = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  match = /^(\d{1,2})\.?[\s-]*([a-z]+)\.?[\s-]*(\d{4})$/.exec(words);
  if (match && monthNames.has(match[2])) return calendarDate(Number(match[3]), monthNames.get(match[2])!, Number(match[1]));
  match = /^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(words);
  if (match && monthNames.has(match[1])) return calendarDate(Number(match[3]), monthNames.get(match[1])!, Number(match[2]));
  if (/^\d{4}$|^\d{4}[-/.]\d{1,2}$|^\d{1,2}[-/.]\d{4}$/.test(text)) return { iso: null, reason: "partial" };
  match = /^([a-z]+)\.?\s+(\d{4})$/.exec(words);
  if (match && monthNames.has(match[1])) return { iso: null, reason: "partial" };
  return { iso: null, reason: "unrecognized" };
}
