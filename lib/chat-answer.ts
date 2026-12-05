export const compactAnswerWords = 80;
export const compactAnswerChars = 900;

/** Prefer a complete sentence over cutting a brief answer in mid-instruction. */
export function briefAnswer(text: string) {
  const value = text.trim();
  const words = [...value.matchAll(/\S+/g)];
  if (words.length <= compactAnswerWords && value.length <= compactAnswerChars) return { text: value, shortened: false };
  const items = value.split(/\r?\n/).filter(line => /^\s*(?:\d+[.)]|[-*])\s+/.test(line));
  if (items.length) {
    const steps = items.map(line => {
      const match = line.match(/^(\s*(?:\d+[.)]|[-*])\s+)(.*)$/)!;
      const sentence = match[2].match(/^.*?[.!?](?:["”')\]]*)(?=\s|$)/)?.[0] ?? match[2];
      return match[1] + sentence;
    }).join("\n");
    if (steps.split(/\s+/).length <= compactAnswerWords && steps.length <= compactAnswerChars) return { text: steps, shortened: true };
    // Do not present an incomplete procedure with its later/save steps missing.
    return { text: "This needs several steps. Choose **Detailed view** to see the complete instructions.", shortened: true };
  }
  const end = Math.min(compactAnswerChars - 1, words[compactAnswerWords]?.index ?? value.length);
  const prefix = value.slice(0, end).trimEnd();
  const sentences = [...prefix.matchAll(/[.!?](?:["”')\]]*)(?=\s|$)/g)];
  const last = sentences.at(-1);
  if (last && last.index! >= 20) return { text: prefix.slice(0, last.index! + last[0].length), shortened: true };
  const boundary = prefix.lastIndexOf(" ");
  return { text: (boundary > 20 ? prefix.slice(0, boundary) : prefix) + "…", shortened: true };
}
