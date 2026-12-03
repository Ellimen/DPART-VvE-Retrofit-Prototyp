// Quick view is bounded after generation as well as requested in the prompt.
export function quickReply(text: string) {
  const sentences = Array.from(new Intl.Segmenter("en", { granularity: "sentence" }).segment(text), item => item.segment);
  const concise = sentences.slice(0, 3).join("").trim();
  const words = concise.split(/\s+/);
  if (words.length <= 80) return concise;
  const excerpt = words.slice(0, 80).join(" ");
  const endings = [...excerpt.matchAll(/[.!?](?=\s|$)/g)];
  const end = endings.at(-1)?.index;
  return end !== undefined && end > 40 ? excerpt.slice(0, end + 1) : excerpt.replace(/[,:;\s]+$/, "") + "…";
}
