export type PiiRedactionType = "email" | "phone" | "ssn" | "credit_card" | "ipv4" | "secret_token";

export interface PiiScrubResult {
  cleanText: string;
  redactionsCount: number;
  redactedTypes: PiiRedactionType[];
}

interface PiiRule {
  type: PiiRedactionType;
  pattern: RegExp;
  replacement: string;
}

const PII_RULES: readonly PiiRule[] = [
  {
    type: "email",
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: "[REDACTED_EMAIL]",
  },
  {
    type: "secret_token",
    pattern:
      /\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
    replacement: "[REDACTED_TOKEN]",
  },
  {
    type: "secret_token",
    pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}\b/gi,
    replacement: "Bearer [REDACTED_TOKEN]",
  },
  {
    type: "ssn",
    pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
    replacement: "[REDACTED_SSN]",
  },
  {
    type: "credit_card",
    pattern: /\b(?:\d[ -]*?){13,19}\b/g,
    replacement: "[REDACTED_CARD]",
  },
  {
    type: "phone",
    pattern:
      /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\b\d{3})[\s.-]\d{3}[\s.-]\d{4}\b|\+\d{1,3}[\s.-]\d{2,4}[\s.-]\d{3,4}[\s.-]\d{3,4}\b/g,
    replacement: "[REDACTED_PHONE]",
  },
  {
    type: "ipv4",
    pattern: /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g,
    replacement: "[REDACTED_IP]",
  },
];

function passesLuhn(digits: string): boolean {
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (Number.isNaN(digit)) {
      return false;
    }
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function scrubPii(input: string): PiiScrubResult {
  if (!input) {
    return { cleanText: "", redactionsCount: 0, redactedTypes: [] };
  }

  let cleanText = input;
  let redactionsCount = 0;
  const redactedSet = new Set<PiiRedactionType>();

  for (const rule of PII_RULES) {
    cleanText = cleanText.replace(rule.pattern, (match) => {
      if (rule.type === "credit_card") {
        const digitsOnly = match.replace(/\D/g, "");
        if (digitsOnly.length < 13 || digitsOnly.length > 19 || !passesLuhn(digitsOnly)) {
          return match;
        }
      }
      redactionsCount += 1;
      redactedSet.add(rule.type);
      return rule.replacement;
    });
  }

  return {
    cleanText,
    redactionsCount,
    redactedTypes: Array.from(redactedSet),
  };
}

export function containsPii(input: string): boolean {
  return scrubPii(input).redactionsCount > 0;
}
