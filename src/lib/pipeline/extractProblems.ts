import { createAnthropic } from "@ai-sdk/anthropic";
import { generateObject } from "ai";
import { z } from "zod";
import type { InferredIcp } from "@/db/schema";
import { getEnv } from "@/lib/env";

export const SONNET_MODEL_ID = "claude-sonnet-4-20250514";

export const extractedProblemSchema = z.object({
  statement: z.string().min(10).max(280),
  searchPhrases: z.array(z.string().min(3).max(120)).min(2).max(5),
});

export const icpExtractionOutputSchema = z.object({
  productName: z.string().min(1).max(120),
  icp: z.object({
    targetRole: z.string().min(2).max(140),
    companySize: z.string().min(2).max(100),
    category: z.string().min(2).max(100),
    coreValueProp: z.string().min(10).max(320),
    painHypotheses: z.array(z.string().min(5).max(200)).min(1).max(5),
  }),
  problems: z.array(extractedProblemSchema).min(1).max(5),
});

export type IcpExtractionOutput = z.infer<typeof icpExtractionOutputSchema>;

export interface ExtractProblemsInput {
  url?: string | null;
  title?: string | null;
  homepageMarkdown?: string | null;
  description?: string | null;
  competitors?: Array<{ name: string; url?: string | null; githubRepo?: string | null }>;
}

export type IcpObjectGenerator = (prompt: string) => Promise<IcpExtractionOutput>;

export interface ExtractProblemsOptions {
  anthropicApiKey?: string;
  generator?: IcpObjectGenerator;
}

function deriveProductNameFromUrlOrText(input: ExtractProblemsInput): string {
  if (input.title && input.title.trim().length > 0) {
    return (
      input.title
        .split(/[|-–—]/)[0]!
        .trim()
        .slice(0, 80) || "Untitled Product"
    );
  }
  if (input.url) {
    try {
      const host = new URL(input.url).hostname.replace(/^www\./i, "");
      const base = host.split(".")[0] ?? host;
      return base.charAt(0).toUpperCase() + base.slice(1);
    } catch {
      // ignore
    }
  }
  return "New Product";
}

function buildHeuristicFallback(input: ExtractProblemsInput): IcpExtractionOutput {
  const productName = deriveProductNameFromUrlOrText(input);
  const sourceText = [input.description ?? "", input.homepageMarkdown ?? ""]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const snippet = sourceText.slice(0, 220) || `Software workflow solved by ${productName}`;
  const competitorNames = (input.competitors ?? []).map((c) => c.name).filter(Boolean);
  const primaryCompetitor = competitorNames[0];

  const icp: InferredIcp = {
    targetRole: "Engineering & Product Leaders",
    companySize: "10-200 employees (Seed to Series B)",
    category: "B2B SaaS / DevTools",
    coreValueProp: snippet,
    painHypotheses: [
      "Teams waste engineering hours on brittle manual workarounds",
      "Incumbent tools are overpriced or lock key workflows behind enterprise tiers",
    ],
  };

  const problems = [
    {
      statement: `Teams struggle with brittle manual workflows that ${productName} automates.`,
      searchPhrases: [
        `${productName} alternative`,
        `manual workflow workaround paying per month`,
        `looking for better tool`,
      ],
    },
    {
      statement: primaryCompetitor
        ? `Buyers paying for ${primaryCompetitor} are frustrated by pricing, limits, or missing features.`
        : `Buyers paying for incumbent tools face pricing shocks or enterprise-only feature gates.`,
      searchPhrases: primaryCompetitor
        ? [
            `${primaryCompetitor} alternative`,
            `migrating away from ${primaryCompetitor}`,
            `${primaryCompetitor} too expensive`,
          ]
        : [
            `switching from enterprise SaaS alternative`,
            `too expensive looking for alternative`,
            `wontfix enterprise only`,
          ],
    },
  ];

  return {
    productName,
    icp,
    problems,
  };
}

function buildExtractionPrompt(input: ExtractProblemsInput): string {
  const sections: string[] = [
    "You are a B2B SaaS & DevTools commercial demand analyst for Proof of Pain.",
    "Analyze the product context below and infer:",
    "1. Product name",
    "2. Ideal Customer Profile (targetRole, companySize, category, coreValueProp, painHypotheses)",
    "3. Between 3 and 5 concrete, falsifiable buyer problem statements.",
    "For each problem statement, produce 2 to 4 realistic search phrases that frustrated buyers actually type on Hacker News, GitHub Issues, Stack Overflow, or developer forums (never marketing jargon; focus on workarounds, incumbent pain, switching intent, and spend).",
  ];

  if (input.url) {
    sections.push(`Product URL: ${input.url}`);
  }
  if (input.title) {
    sections.push(`Page Title: ${input.title}`);
  }
  if (input.description) {
    sections.push(`Founder Description:\n${input.description.slice(0, 3000)}`);
  }
  if (input.homepageMarkdown) {
    sections.push(`Homepage Copy (Markdown):\n${input.homepageMarkdown.slice(0, 8000)}`);
  }
  if (input.competitors && input.competitors.length > 0) {
    const list = input.competitors
      .map((c) => [c.name, c.url, c.githubRepo].filter(Boolean).join(" | "))
      .join("\n- ");
    sections.push(`Optional Competitors:\n- ${list}`);
  }

  return sections.join("\n\n");
}

export async function extractIcpAndProblems(
  input: ExtractProblemsInput,
  options: ExtractProblemsOptions = {}
): Promise<{ output: IcpExtractionOutput; usedFallback: boolean }> {
  const prompt = buildExtractionPrompt(input);

  if (options.generator) {
    const result = await options.generator(prompt);
    return {
      output: icpExtractionOutputSchema.parse(result),
      usedFallback: false,
    };
  }

  const apiKey = options.anthropicApiKey ?? getEnv().ANTHROPIC_API_KEY;
  if (!apiKey) {
    return {
      output: buildHeuristicFallback(input),
      usedFallback: true,
    };
  }

  const anthropic = createAnthropic({ apiKey });
  const { object } = await generateObject({
    model: anthropic(SONNET_MODEL_ID),
    schema: icpExtractionOutputSchema,
    prompt,
    temperature: 0.2,
  });

  return {
    output: icpExtractionOutputSchema.parse(object),
    usedFallback: false,
  };
}
