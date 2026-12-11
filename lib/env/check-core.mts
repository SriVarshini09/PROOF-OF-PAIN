export type EnvGroup = "core" | "payments" | "fetchers" | "toggles";

export type EnvItemStatus = "ok" | "error" | "warning" | "optional" | "disabled";

export interface EnvCheckIssue {
  key: string;
  group: EnvGroup;
  severity: "error" | "warning";
  message: string;
}

export interface EnvCheckItem {
  key: string;
  group: EnvGroup;
  required: boolean;
  present: boolean;
  status: EnvItemStatus;
  message: string;
}

export interface EnvCheckReport {
  ok: boolean;
  errors: EnvCheckIssue[];
  warnings: EnvCheckIssue[];
  items: EnvCheckItem[];
}

export const ENV_GROUPS: Record<EnvGroup, readonly string[]> = {
  core: [
    "ANTHROPIC_API_KEY",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "INNGEST_EVENT_KEY",
    "INNGEST_SIGNING_KEY",
  ],
  payments: [
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "STRIPE_PRICE_SINGLE",
    "STRIPE_PRICE_THREE",
  ],
  fetchers: ["GITHUB_TOKEN", "STACKEXCHANGE_KEY", "EXA_API_KEY"],
  toggles: [
    "FETCHER_HN_ENABLED",
    "FETCHER_GITHUB_ENABLED",
    "FETCHER_STACKEXCHANGE_ENABLED",
    "FETCHER_WEB_ENABLED",
    "FETCHER_EXA_ENABLED",
  ],
} as const;

const GROUP_LABELS: Record<EnvGroup, string> = {
  core: "Core",
  payments: "Payments (Stripe)",
  fetchers: "Fetchers",
  toggles: "Feature Toggles",
};

const STATUS_BADGES: Record<EnvItemStatus, string> = {
  ok: "[OK]      ",
  error: "[ERROR]   ",
  warning: "[WARN]    ",
  optional: "[OPTIONAL]",
  disabled: "[DISABLED]",
};

function readTrimmed(
  env: Record<string, string | undefined>,
  key: string
): string {
  return env[key]?.trim() ?? "";
}

function isToggleDisabled(
  env: Record<string, string | undefined>,
  key: string
): boolean {
  const normalized = readTrimmed(env, key).toLowerCase();
  return normalized === "false" || normalized === "0";
}

function isValidSupabaseUrl(value: string): boolean {
  if (
    !value.startsWith("https://") &&
    !value.startsWith("http://localhost")
  ) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

interface RequiredVarSpec {
  key: string;
  group: "core" | "payments";
  validate?: (value: string) => { severity: "error" | "warning"; message: string } | null;
}

const REQUIRED_VAR_SPECS: readonly RequiredVarSpec[] = [
  {
    key: "ANTHROPIC_API_KEY",
    group: "core",
    validate: (value) =>
      value.startsWith("sk-ant-")
        ? null
        : {
            severity: "warning",
            message: 'Unexpected prefix (expected key starting with "sk-ant-")',
          },
  },
  {
    key: "NEXT_PUBLIC_SUPABASE_URL",
    group: "core",
    validate: (value) =>
      isValidSupabaseUrl(value)
        ? null
        : {
            severity: "error",
            message:
              'Invalid URL format (must start with "https://" or "http://localhost")',
          },
  },
  { key: "NEXT_PUBLIC_SUPABASE_ANON_KEY", group: "core" },
  { key: "SUPABASE_SERVICE_ROLE_KEY", group: "core" },
  { key: "INNGEST_EVENT_KEY", group: "core" },
  { key: "INNGEST_SIGNING_KEY", group: "core" },
  {
    key: "STRIPE_SECRET_KEY",
    group: "payments",
    validate: (value) =>
      value.startsWith("sk_")
        ? null
        : {
            severity: "error",
            message: 'Invalid format (must start with "sk_")',
          },
  },
  {
    key: "STRIPE_WEBHOOK_SECRET",
    group: "payments",
    validate: (value) =>
      value.startsWith("whsec_")
        ? null
        : {
            severity: "error",
            message: 'Invalid format (must start with "whsec_")',
          },
  },
  {
    key: "STRIPE_PRICE_SINGLE",
    group: "payments",
    validate: (value) =>
      value.startsWith("price_")
        ? null
        : {
            severity: "error",
            message: 'Invalid format (must start with "price_")',
          },
  },
  {
    key: "STRIPE_PRICE_THREE",
    group: "payments",
    validate: (value) =>
      value.startsWith("price_")
        ? null
        : {
            severity: "error",
            message: 'Invalid format (must start with "price_")',
          },
  },
];

export function checkEnvironment(
  env: Record<string, string | undefined>
): EnvCheckReport {
  const errors: EnvCheckIssue[] = [];
  const warnings: EnvCheckIssue[] = [];
  const items: EnvCheckItem[] = [];

  for (const spec of REQUIRED_VAR_SPECS) {
    const value = readTrimmed(env, spec.key);
    const present = value.length > 0;

    if (!present) {
      const message = "Missing required environment variable";
      errors.push({
        key: spec.key,
        group: spec.group,
        severity: "error",
        message,
      });
      items.push({
        key: spec.key,
        group: spec.group,
        required: true,
        present: false,
        status: "error",
        message,
      });
      continue;
    }

    const issue = spec.validate ? spec.validate(value) : null;
    if (issue) {
      const record: EnvCheckIssue = {
        key: spec.key,
        group: spec.group,
        severity: issue.severity,
        message: issue.message,
      };
      if (issue.severity === "error") {
        errors.push(record);
      } else {
        warnings.push(record);
      }
      items.push({
        key: spec.key,
        group: spec.group,
        required: true,
        present: true,
        status: issue.severity,
        message: issue.message,
      });
      continue;
    }

    items.push({
      key: spec.key,
      group: spec.group,
      required: true,
      present: true,
      status: "ok",
      message: "Set",
    });
  }

  const githubDisabled = isToggleDisabled(env, "FETCHER_GITHUB_ENABLED");
  const githubToken = readTrimmed(env, "GITHUB_TOKEN");
  if (githubDisabled) {
    items.push({
      key: "GITHUB_TOKEN",
      group: "fetchers",
      required: false,
      present: githubToken.length > 0,
      status: "disabled",
      message: "Skipped (GitHub fetcher disabled)",
    });
  } else if (githubToken.length === 0) {
    const message =
      "Missing — GitHub fetcher auto-disables when GITHUB_TOKEN is unset";
    warnings.push({
      key: "GITHUB_TOKEN",
      group: "fetchers",
      severity: "warning",
      message,
    });
    items.push({
      key: "GITHUB_TOKEN",
      group: "fetchers",
      required: false,
      present: false,
      status: "warning",
      message,
    });
  } else {
    items.push({
      key: "GITHUB_TOKEN",
      group: "fetchers",
      required: false,
      present: true,
      status: "ok",
      message: "Set",
    });
  }

  const stackExchangeDisabled = isToggleDisabled(
    env,
    "FETCHER_STACKEXCHANGE_ENABLED"
  );
  const stackExchangeKey = readTrimmed(env, "STACKEXCHANGE_KEY");
  if (stackExchangeDisabled) {
    items.push({
      key: "STACKEXCHANGE_KEY",
      group: "fetchers",
      required: false,
      present: stackExchangeKey.length > 0,
      status: "disabled",
      message: "Skipped (Stack Exchange fetcher disabled)",
    });
  } else if (stackExchangeKey.length === 0) {
    items.push({
      key: "STACKEXCHANGE_KEY",
      group: "fetchers",
      required: false,
      present: false,
      status: "optional",
      message: "Unset (optional; increases Stack Exchange API quota)",
    });
  } else {
    items.push({
      key: "STACKEXCHANGE_KEY",
      group: "fetchers",
      required: false,
      present: true,
      status: "ok",
      message: "Set",
    });
  }

  const exaDisabled = isToggleDisabled(env, "FETCHER_EXA_ENABLED");
  const exaApiKey = readTrimmed(env, "EXA_API_KEY");
  if (exaDisabled) {
    items.push({
      key: "EXA_API_KEY",
      group: "fetchers",
      required: false,
      present: exaApiKey.length > 0,
      status: "disabled",
      message: "Skipped (Exa fetcher disabled)",
    });
  } else if (exaApiKey.length === 0) {
    items.push({
      key: "EXA_API_KEY",
      group: "fetchers",
      required: false,
      present: false,
      status: "optional",
      message: "Unset (optional; enables Exa semantic web search)",
    });
  } else {
    items.push({
      key: "EXA_API_KEY",
      group: "fetchers",
      required: false,
      present: true,
      status: "ok",
      message: "Set",
    });
  }

  for (const key of ENV_GROUPS.toggles) {
    const raw = readTrimmed(env, key);
    if (raw.length === 0) {
      items.push({
        key,
        group: "toggles",
        required: false,
        present: false,
        status: "ok",
        message: "Enabled (default)",
      });
      continue;
    }

    const normalized = raw.toLowerCase();
    if (normalized === "false" || normalized === "0") {
      items.push({
        key,
        group: "toggles",
        required: false,
        present: true,
        status: "disabled",
        message: "Disabled",
      });
    } else if (normalized === "true" || normalized === "1") {
      items.push({
        key,
        group: "toggles",
        required: false,
        present: true,
        status: "ok",
        message: "Enabled",
      });
    } else {
      const message =
        "Unrecognized boolean value (expected true/false or 1/0; treated as enabled)";
      warnings.push({
        key,
        group: "toggles",
        severity: "warning",
        message,
      });
      items.push({
        key,
        group: "toggles",
        required: false,
        present: true,
        status: "warning",
        message,
      });
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    items,
  };
}

export function formatEnvCheckReport(report: EnvCheckReport): string {
  const lines: string[] = [];
  const keyWidth = Math.max(
    ...report.items.map((item) => item.key.length),
    30
  );

  lines.push("Proof of Pain — Environment Preflight Check");
  lines.push("=".repeat(56));

  const groupOrder: readonly EnvGroup[] = [
    "core",
    "payments",
    "fetchers",
    "toggles",
  ];

  for (const group of groupOrder) {
    const groupItems = report.items.filter((item) => item.group === group);
    if (groupItems.length === 0) {
      continue;
    }
    lines.push("");
    lines.push(GROUP_LABELS[group]);
    lines.push("-".repeat(GROUP_LABELS[group].length));
    for (const item of groupItems) {
      const badge = STATUS_BADGES[item.status];
      const paddedKey = item.key.padEnd(keyWidth, " ");
      lines.push(`  ${badge}  ${paddedKey}  ${item.message}`);
    }
  }

  lines.push("");
  lines.push("=".repeat(56));
  const statusLabel = report.ok ? "PASS" : "FAIL";
  lines.push(
    `Result: ${statusLabel} (${report.errors.length} error${report.errors.length === 1 ? "" : "s"}, ${report.warnings.length} warning${report.warnings.length === 1 ? "" : "s"})`
  );

  return lines.join("\n");
}

export function parseEnvFileContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  const cleaned = content.replace(/^\uFEFF/, "");
  const lines = cleaned.split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) {
      continue;
    }

    const withoutExport = trimmed.startsWith("export ")
      ? trimmed.slice("export ".length).trim()
      : trimmed;

    const eqIndex = withoutExport.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }

    const key = withoutExport.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }

    let rawValue = withoutExport.slice(eqIndex + 1).trim();

    if (
      rawValue.length >= 2 &&
      rawValue.startsWith('"') &&
      rawValue.endsWith('"')
    ) {
      rawValue = rawValue
        .slice(1, -1)
        .replace(/\\n/g, "\n")
        .replace(/\\r/g, "\r")
        .replace(/\\t/g, "\t")
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, "\\");
    } else if (
      rawValue.length >= 2 &&
      rawValue.startsWith("'") &&
      rawValue.endsWith("'")
    ) {
      rawValue = rawValue.slice(1, -1);
    } else {
      const commentIndex = rawValue.search(/\s+#/);
      if (commentIndex >= 0) {
        rawValue = rawValue.slice(0, commentIndex).trim();
      }
    }

    result[key] = rawValue;
  }

  return result;
}
