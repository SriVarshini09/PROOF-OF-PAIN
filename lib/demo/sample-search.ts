import type { ProofCardResult } from "@/components/proof-card";
import type { TrackerControlsEntry } from "@/components/tracker-controls";
import type { Verdict } from "@/lib/db/types";
import { sortMatchingResults } from "@/lib/search-results";
import { computeVerdict } from "@/lib/verdict";

export interface DemoProblemStatement {
  id: string;
  text: string;
}

export interface DemoResultItem extends ProofCardResult {
  problem_statement_id: string | null;
  is_match: boolean;
}

export interface DemoSampleSearch {
  searchId: string;
  generatedAt: string;
  productName: string;
  productText: string;
  productUrl: string;
  problemStatements: DemoProblemStatement[];
  results: DemoResultItem[];
  verdict: Verdict;
  strongCount: number;
  initialDrafts: Record<string, string>;
  initialTracker: Record<string, TrackerControlsEntry>;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function daysAgoIso(now: Date, daysAgo: number): string {
  return new Date(now.getTime() - daysAgo * MS_PER_DAY).toISOString();
}

export function createDemoSampleSearch(now: Date = new Date()): DemoSampleSearch {
  const problemStatements: DemoProblemStatement[] = [
    {
      id: "demo-ps-1",
      text: "Small agencies spend hours every week chasing overdue client invoices by hand.",
    },
    {
      id: "demo-ps-2",
      text: "Default accounting payment reminders sound robotic and create awkward client moments.",
    },
    {
      id: "demo-ps-3",
      text: "Freelance studios lose track of milestone deposits and net-30 due dates in spreadsheets.",
    },
  ];

  const rawResults: DemoResultItem[] = [
    {
      id: "demo-res-1",
      problem_statement_id: "demo-ps-1",
      source: "hn",
      url: "https://news.ycombinator.com/item?id=46102841",
      author_name: "maren_studio",
      author_profile_url: "https://news.ycombinator.com/user?id=maren_studio",
      posted_at: daysAgoIso(now, 8),
      title: "Ask HN: How do small agencies stop spending Fridays chasing late invoices?",
      quote:
        "We are a five-person design studio and every Friday afternoon I end up cross-checking bank transfers against QuickBooks and writing four awkward follow-up emails for net-30 invoices that are already two weeks late.",
      is_match: true,
      pain_score: 5,
      who: "company",
      company_name: "Northline Design Studio",
      reason:
        "Weekly manual reconciliation and overdue invoice chasing directly described by a five-person agency founder.",
    },
    {
      id: "demo-res-2",
      problem_statement_id: "demo-ps-1",
      source: "web",
      url: "https://www.indiehackers.com/post/chasing-overdue-client-invoices-every-month-9f2a1c",
      author_name: "Devon Park",
      author_profile_url: "https://www.indiehackers.com/devonpark",
      posted_at: daysAgoIso(now, 14),
      title: "Chasing overdue client invoices every month is draining my small agency",
      quote:
        "Doing the client work is the easy part. Waiting 45 days on a net-15 retainer invoice and manually nudging accounts payable three times before anything clears is what kills our cash flow.",
      is_match: true,
      pain_score: 5,
      who: "company",
      company_name: "Harbor & Pine Digital",
      reason:
        "Explicit cash-flow pain from manually chasing late retainer invoices across multiple follow-ups.",
    },
    {
      id: "demo-res-3",
      problem_statement_id: "demo-ps-2",
      source: "github",
      url: "https://github.com/invoiceninja/invoiceninja/issues/9842",
      author_name: "tobias-k",
      author_profile_url: "https://github.com/tobias-k",
      posted_at: daysAgoIso(now, 19),
      title: "Feature request: Per-client tone and smart pause on overdue reminder emails",
      quote:
        "Our agency turned off automatic reminders because the default template sounded like a collections notice and kept firing even after the client replied saying payment was scheduled for Monday.",
      is_match: true,
      pain_score: 5,
      who: "company",
      company_name: "Kestrel Web Works",
      reason:
        "Disabled built-in reminders because robotic templates and blind schedules damaged client goodwill.",
    },
    {
      id: "demo-res-4",
      problem_statement_id: "demo-ps-2",
      source: "hn",
      url: "https://news.ycombinator.com/item?id=45981204",
      author_name: "rachel_b",
      author_profile_url: "https://news.ycombinator.com/user?id=rachel_b",
      posted_at: daysAgoIso(now, 27),
      title: "Comment on billing workflows for boutique consultancies",
      quote:
        "I hate the default Stripe and Xero overdue notices. They look automated and cold, so I end up rewriting polite nudges from scratch for every agency client we care about keeping.",
      is_match: true,
      pain_score: 4,
      who: "person",
      company_name: null,
      reason:
        "Manually rewrites payment follow-ups because default billing reminders feel too impersonal for relationship clients.",
    },
    {
      id: "demo-res-5",
      problem_statement_id: "demo-ps-3",
      source: "stackexchange",
      url: "https://freelancing.stackexchange.com/questions/24109/tracking-split-milestone-invoices-and-late-follow-ups",
      author_name: "Samira N.",
      author_profile_url: "https://freelancing.stackexchange.com/users/18422/samira-n",
      posted_at: daysAgoIso(now, 36),
      title: "How do you track split milestone invoices and late follow-ups without a giant spreadsheet?",
      quote:
        "Once we passed ten active clients with 50 percent deposits and net-30 final balances, our spreadsheet broke down. Two invoices slipped three weeks past due before anyone noticed.",
      is_match: true,
      pain_score: 4,
      who: "company",
      company_name: "Brightleaf Creative",
      reason:
        "Spreadsheet tracking failed at ten clients, causing overdue milestone invoices to go unnoticed for weeks.",
    },
    {
      id: "demo-res-6",
      problem_statement_id: "demo-ps-1",
      source: "web",
      url: "https://lobste.rs/s/k8m2xp/what_tools_do_small_dev_shops_use_for_billing",
      author_name: "jonah_ops",
      author_profile_url: "https://lobste.rs/u/jonah_ops",
      posted_at: daysAgoIso(now, 48),
      title: "What lightweight tools do small dev shops use for invoice follow-ups?",
      quote:
        "We already like our accounting tool for taxes, we just want something tiny that watches unpaid Stripe invoices and sends a friendly reminder thread so founders do not have to play debt collector.",
      is_match: true,
      pain_score: 4,
      who: "company",
      company_name: "Cedar Street Software",
      reason:
        "Actively looking for a lightweight add-on specifically for polite unpaid invoice follow-ups.",
    },
    {
      id: "demo-res-7",
      problem_statement_id: "demo-ps-3",
      source: "github",
      url: "https://github.com/crater-invoice-inc/crater/issues/1428",
      author_name: "lukas-dev",
      author_profile_url: "https://github.com/lukas-dev",
      posted_at: daysAgoIso(now, 61),
      title: "Show overdue age in days on dashboard for partial payments",
      quote:
        "When a client pays half an invoice upfront it is hard to see at a glance how many days overdue the remaining balance is without clicking into each record one by one.",
      is_match: true,
      pain_score: 3,
      who: "person",
      company_name: null,
      reason:
        "Moderate visibility friction around partial payment balances, though not asking for an automated reminder tool yet.",
    },
    {
      id: "demo-res-8",
      problem_statement_id: "demo-ps-2",
      source: "stackexchange",
      url: "https://money.stackexchange.com/questions/162480/best-wording-for-a-polite-second-invoice-reminder",
      author_name: "Claire H.",
      author_profile_url: "https://money.stackexchange.com/users/99310/claire-h",
      posted_at: daysAgoIso(now, 74),
      title: "Best wording for a polite second invoice reminder to a long-term client?",
      quote:
        "A regular client is ten days past due and I want to follow up without sounding pushy. Does anyone have a short template that keeps the relationship warm?",
      is_match: true,
      pain_score: 3,
      who: "person",
      company_name: null,
      reason:
        "Seeking polite follow-up wording for an occasional late invoice; lighter urgency than an agency chasing weekly.",
    },
  ];

  const results = sortMatchingResults(rawResults);
  const { verdict, strongCount } = computeVerdict(results, now);

  const initialDrafts: Record<string, string> = {
    "demo-res-1":
      "Hi Maren, saw your HN post about losing Friday afternoons to QuickBooks checks and awkward net-30 follow-up emails. I am building PayNudge, a lightweight tool that watches overdue invoices and sends polite, human reminders automatically. Would you be open to a quick 10-minute chat about how your studio handles late invoices today?",
    "demo-res-2":
      "Hi Devon, read your Indie Hackers post on waiting 45 days for net-15 retainer invoices and nudging accounts payable by hand. I am building PayNudge to automate warm, scheduled follow-ups on top of Stripe and QuickBooks without awkward manual emails. What part of chasing late retainers takes the most time for you right now?",
    "demo-res-3":
      "Hi Tobias, noticed your GitHub issue about turning off Invoice Ninja reminders because they sounded like collections notices and kept firing after a client replied. I am building PayNudge to send plain, customizable nudges that pause the moment a client responds. Are you still handling those reminders manually?",
    "demo-res-4":
      "Hi Rachel, saw your HN comment about rewriting Stripe and Xero overdue notices by hand so they do not sound cold to boutique clients. I am building PayNudge to send friendly, human-sounding invoice reminders that match your studio voice. How many overdue invoices do you usually follow up on in a typical month?",
    "demo-res-5":
      "Hi Samira, read your Stack Exchange question about milestone deposits and net-30 balances slipping through the cracks once you passed ten clients. I am building PayNudge to track unpaid invoice balances and send gentle scheduled reminders automatically. What would make it easiest to spot late balances at a glance?",
    "demo-res-6":
      "Hi Jonah, saw your Lobsters post asking for a tiny tool that watches unpaid Stripe invoices without replacing your accounting setup. I am building PayNudge specifically to sit on top of Stripe and QuickBooks and send friendly payment reminders. Would you be up for testing an early version with one or two invoices?",
  };

  const initialTracker: Record<string, TrackerControlsEntry> = {
    "demo-res-1": {
      result_id: "demo-res-1",
      status: "call_booked",
      not_fit_reason: null,
      note: "Booked a 15-minute call for Thursday to walk through their QuickBooks setup.",
      updated_at: daysAgoIso(now, 1),
    },
    "demo-res-2": {
      result_id: "demo-res-2",
      status: "replied",
      not_fit_reason: null,
      note: "Replied saying AP delays hit 3 retainers every month; asked for a walkthrough.",
      updated_at: daysAgoIso(now, 2),
    },
    "demo-res-3": {
      result_id: "demo-res-3",
      status: "replied",
      not_fit_reason: null,
      note: "Very interested in auto-pausing reminders when a client replies.",
      updated_at: daysAgoIso(now, 2),
    },
    "demo-res-4": {
      result_id: "demo-res-4",
      status: "sent",
      not_fit_reason: null,
      note: "Sent short message referencing their HN comment.",
      updated_at: daysAgoIso(now, 3),
    },
    "demo-res-5": {
      result_id: "demo-res-5",
      status: "sent",
      not_fit_reason: null,
      note: "Sent follow-up question about milestone balance reminders.",
      updated_at: daysAgoIso(now, 4),
    },
    "demo-res-6": {
      result_id: "demo-res-6",
      status: "sent",
      not_fit_reason: null,
      note: "Reached out after their Lobsters thread on lightweight Stripe follow-ups.",
      updated_at: daysAgoIso(now, 4),
    },
    "demo-res-7": {
      result_id: "demo-res-7",
      status: "not_fit",
      not_fit_reason: "wrong_person",
      note: "Solo developer self-hosting Crater for side projects, not an agency.",
      updated_at: daysAgoIso(now, 5),
    },
    "demo-res-8": {
      result_id: "demo-res-8",
      status: "new",
      not_fit_reason: null,
      note: null,
      updated_at: daysAgoIso(now, 5),
    },
  };

  return {
    searchId: "demo-paynudge-search",
    generatedAt: now.toISOString(),
    productName: "PayNudge",
    productText:
      "A lightweight invoice and payment follow-up tool for small freelance agencies. Connects to Stripe or QuickBooks, tracks overdue balances, and sends polite, scheduled client reminders without awkward manual emails.",
    productUrl: "https://paynudge.example.com",
    problemStatements,
    results,
    verdict,
    strongCount,
    initialDrafts,
    initialTracker,
  };
}

export const DEMO_SAMPLE_SEARCH: DemoSampleSearch = createDemoSampleSearch();
