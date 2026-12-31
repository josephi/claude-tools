const REFERENCE = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/(pull|issues)\/(\d+)\/?$/;

export function parseReference(url) {
  const found = REFERENCE.exec(url ?? "");
  if (!found) return null;
  const [, owner, repo, kind, number] = found;
  return { kind: kind === "pull" ? "pr" : "issue", repo: `${owner}/${repo}`, number: Number(number), url: `https://github.com/${owner}/${repo}/${kind}/${number}` };
}

const FAILED = new Set(["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"]);
const PASSED = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);

export function summarizeChecks(rollup) {
  const outcomes = (rollup ?? []).map((check) => check.conclusion || check.state || "PENDING");
  const failed = outcomes.filter((o) => FAILED.has(o)).length;
  const passed = outcomes.filter((o) => PASSED.has(o)).length;
  if (!outcomes.length) return { tone: "dim", text: "No checks have run" };
  if (failed) return { tone: "blocked", text: `${failed} of ${outcomes.length} checks failed` };
  if (passed < outcomes.length) return { tone: "working", text: `${outcomes.length - passed} of ${outcomes.length} checks still running` };
  return { tone: "done", text: `All ${outcomes.length} checks passed` };
}

const REVIEWS = {
  APPROVED: { tone: "done", text: "Approved" },
  CHANGES_REQUESTED: { tone: "blocked", text: "Changes requested" },
  REVIEW_REQUIRED: { tone: "working", text: "Waiting for a review" },
};

export const summarizeReview = (decision) => REVIEWS[decision] ?? { tone: "dim", text: "No review yet" };

export function owningTerminal(terminals, reference, source) {
  const id = `${reference.repo}#${reference.number}`;
  const live = terminals.filter((terminal) => terminal.state === "live");
  const owner = live.find((terminal) => terminal.labels?.["bench.issue"] === id || terminal.labels?.["bench.epic"] === id);
  return owner?.address ?? (live.some((terminal) => terminal.address === source) ? source : null);
}
