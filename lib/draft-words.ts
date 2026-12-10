export const MAX_DRAFT_WORDS = 80;

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

export function enforceWordLimit(
  text: string,
  maxWords: number = MAX_DRAFT_WORDS
): string {
  const normalized = text.trim().replace(/[ \t]+/g, " ");
  if (normalized.length === 0) {
    return "";
  }

  const words = normalized.split(/\s+/);
  if (words.length <= maxWords) {
    return normalized;
  }

  const truncated = words.slice(0, maxWords).join(" ");
  const lastSentenceEnd = Math.max(
    truncated.lastIndexOf("."),
    truncated.lastIndexOf("?"),
    truncated.lastIndexOf("!")
  );

  if (lastSentenceEnd >= Math.floor(truncated.length * 0.5)) {
    return truncated.slice(0, lastSentenceEnd + 1).trim();
  }

  const cleaned = truncated.replace(/[,;:\-]+$/, "").trim();
  if (/[.?!]$/.test(cleaned)) {
    return cleaned;
  }
  return `${cleaned}.`;
}
