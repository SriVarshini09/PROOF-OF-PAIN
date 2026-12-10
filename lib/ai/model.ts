export const DEFAULT_CLAUDE_MODEL = "claude-haiku-5-5" as const;

export function getClaudeModel(
  env?: Record<string, string | undefined>
): string {
  return (
    (env?.ANTHROPIC_MODEL ?? process.env.ANTHROPIC_MODEL)?.trim() ||
    DEFAULT_CLAUDE_MODEL
  );
}
