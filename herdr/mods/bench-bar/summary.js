const HOUR = 3_600_000;
const STALE_MS = 6 * HOUR;
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

export const isReady = (pr) => !pr.isDraft && pr.checks !== "fail" && pr.reviewDecision !== "CHANGES_REQUESTED";
export const CLAUDE = { coral: "#d97757", ivory: "#f0eee6", track: "#4a2f38", low: "#e5484d" };
export const NEARLY_OUT = 90;
export const usageColor = (used) => (used >= NEARLY_OUT ? CLAUDE.low : CLAUDE.coral);
export const modelName = (id) => id.replace(/^claude-/, "").replace(/-(\d+)(?:-(\d+))?$/, (_all, major, minor) => ` ${major}${minor ? `.${minor}` : ""}`).replace(/^./, (c) => c.toUpperCase());

export function shortNumber(n) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  return n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n);
}

export function until(time, now) {
  if (!time) return "";
  const minutes = Math.max(0, Math.round((time - now) / 60000));
  if (minutes < 60) return `resets in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `resets in ${hours} h ${minutes % 60} min` : `resets in ${Math.round(hours / 24)} days`;
}

export function segments(data) {
  const ready = data.prs.filter(isReady).length;
  const limits = data.usage.limits;
  return {
    worktrees: plural(data.worktrees.length, "worktree"),
    prs: `${plural(data.prs.length, "PR")} to merge${ready ? `, ${ready} ready` : ""}`,
    usage: limits ? [["5 h", limits.five_hour], ["Week", limits.seven_day]].filter(([, window]) => window) : [],
  };
}

export function sortPrs(prs) {
  const rank = (pr) => (isReady(pr) ? 0 : pr.isDraft ? 2 : 1);
  return [...prs].sort((a, b) => rank(a) - rank(b) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export function prState(pr) {
  const checks = { pass: "checks passed", fail: "checks failed", pending: "checks running", none: "no check has run" }[pr.checks] ?? "checks unknown";
  const review = { APPROVED: "approved", CHANGES_REQUESTED: "changes requested", REVIEW_REQUIRED: "needs approval" }[pr.reviewDecision];
  return [pr.isDraft ? "draft" : "ready", checks, review].filter(Boolean).join(", ");
}

export const limitsAreOld = (limits, now) => Boolean(limits) && now - limits.at > STALE_MS;
