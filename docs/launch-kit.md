# Proof of Pain — Public Launch Kit (drafts)

Not published. Replace `[SITE]` with the approved HTTPS origin. Before posting, verify every destination and the signup, scan and billing flows in staging, confirm the offered plans and get release approval. Do not present the demo or its three sample dossiers as customer research. Their quotes, counts, verdicts and source activity are simulated, including in exported PDFs.

## 1. Show HN

### Title

`Show HN: Proof of Pain – Deterministic B2B demand checks with verbatim quotes`

### Founder First Comment

Hi HN — I built **Proof of Pain** ([SITE]), a commercial demand and buyer-intent engine for B2B SaaS, DevTools, and AI founders.

A hundred complaints about a tool might come from people who want a free alternative. A team spending two days a month on a workaround is a different signal. I wanted a way to see those two groups separately.

1. **Verdicts:** TypeScript rules turn scored results into a verdict. The inputs include model judgments, so the result is a starting point for interviews, not proof that a buyer will pay.
2. **Quote checks:** The pipeline checks normalized quotes against source text. A match checks wording, not the truth of a claim.
3. **Public sources:** The connectors target places like Hacker News, GitHub and Stack Exchange. The pipeline filters domains and scrubs common personal identifiers.
4. **Draft-only outreach:** Compare a Public Helpful Reply with a Warm Direct Note. You decide whether to send either.

**Try the offline examples without signing up.** The quotes and metrics are simulated, not verified demand:

- Interactive demo: [SITE]/demo
- Sample dossiers with PDF exports:
  - SOC 2 Automation: [SITE]/dossier/soc2-automation
  - Uptime Monitoring: [SITE]/dossier/uptime-monitoring
  - Transactional Email: [SITE]/dossier/transactional-email

Stack: Next.js App Router, Supabase Postgres + `pgvector` + Realtime, Drizzle ORM, Upstash Redis, Inngest (progressive Batch-1 streaming), and Claude Sonnet/Haiku + `text-embedding-3-small`.

Would love feedback on the deterministic scoring rubric, the Homepage Language Mismatch Audit, and what non-social buyer venues we should add next.

---

## 2. Product Hunt

### Tagline

`Separate buyer frustration from signs of budget`

### Description (Short)

Proof of Pain helps B2B founders compare how much a problem hurts with signs that someone already pays to solve it. Start with a URL or description. Review the quotes, look for costly workarounds and compare your homepage with the language people use.

### Key Features

- **Budget-Proof 2x2 Matrix:** Compare pain severity with signs of spend.
- **Homepage Language Mismatch Audit:** Review copy changes alongside the quotes that inspired them.
- **Verdicts and quote checks:** Inspect the rule-based verdict and the source health behind it.
- **Competitor research:** Explore switching complaints and abandoned GitHub issues.
- **Outreach and dossiers:** Review two draft styles, track conversations and share web or PDF reports on eligible plans.

### Maker First Comment

Hey Product Hunt!

I built **Proof of Pain** around two questions: Is anyone already paying to solve this problem? And would they recognize their problem in my homepage headline?

In the interactive demo, pick **Funded Pain** on the matrix, then open **Homepage Copy Audit**. Which rewrite would you test first?

The demo at [SITE]/demo and all three dossiers linked there are offline examples. Their quotes and numbers are simulated, not evidence of buyer demand.

I’d love to know what evidence you’d need before talking to a potential buyer.

---

## 3. X & LinkedIn Launch Copy

### LinkedIn Launch Post

A loud complaint and a costly workaround tell you different things. Which one would you investigate first?

I built **Proof of Pain** to help founders compare pain severity with signs of budget. Start with a product URL or description, review problems in the market and compare your homepage with the language in the results.

Explore the Budget-Proof Matrix, copy audit and draft replies at [SITE]/demo. The demo and the SOC 2, uptime monitoring and transactional email dossiers use simulated examples, not verified demand.

---

### X Single Launch Post

A complaint is not a budget. Proof of Pain helps B2B founders compare frustration with signs of spending, then test sharper homepage copy. Try the offline demo with simulated quotes and metrics: [SITE]/demo

---

### X Launch Thread (5 Posts)

**1/5** Would you rather see 100 requests for a free tool or a team paying someone to fix the same problem every week? That question led me to build Proof of Pain. [SITE]

**2/5** The pipeline looks at public discussions, checks quotes against source text and applies verdict rules to scored results. A verdict tells you where to investigate, not who will buy.

**3/5** The Budget-Proof Matrix separates pain severity from signs of spending. The Homepage Copy Audit shows how you might describe a problem in the words people use for it.

**4/5** Compare a public reply with a warm note, then decide whether either is worth sending. You can also share a dossier with a co-founder to discuss what to test next.

**5/5** Explore the demo [SITE]/demo or a sample SOC 2 dossier [SITE]/dossier/soc2-automation. Both use simulated data, not verified demand. What would you need to see before starting an interview?

---

## 4. 45-Second Demo Video Script

**Format:** 1920x1080 screen recording, crisp cursor movement, tight pacing, no filler intro.

| Timestamp     | Route / Screen             | On-Screen Action                                                                                     | Voiceover                                                                                                                                                                     |
| ------------- | -------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **0:00–0:08** | `/`                        | Show the sample verdict and example label.                                                           | “A complaint isn’t a budget. Proof of Pain helps you spot the difference. This walkthrough uses simulated examples.”                                                          |
| **0:08–0:18** | `/app/new`                 | Show the URL and optional competitor inputs without submitting.                                      | “Start with a product URL or description. You can add competitor repositories, then review which problems you want to investigate.”                                           |
| **0:18–0:32** | `/demo`                    | Show the offline banner, select Funded Pain, then open Homepage Copy Audit and Competitor Graveyard. | “Here’s a sample scan. The matrix separates pain from signs of spending. Compare homepage copy with sample quotes, then look at switching complaints and draft replies.”      |
| **0:32–0:45** | `/dossier/soc2-automation` | Show the Offline example badge and download the PDF. Keep the disclaimer visible.                    | “This sample dossier puts the verdict and quotes into a report. The PDF is labeled too. These numbers illustrate the format, not actual buyer demand. Try the demo yourself.” |
