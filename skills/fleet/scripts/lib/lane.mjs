export const MAX_CHANGED_LINES = 400;
export const MAX_CHANGED_FILES = 15;

const HARD_RISKS = [
  { id: 'auth or permissions', path: /(^|[/._-])(auth(n|z|enticat\w*|oriz\w*)?|login|logout|sessions?|permissions?|rbac|oauth\d?|jwt|passwords?|acl)([/._-]|$)/i,
    text: /\b(auth|authentication|authorization|login|permissions?|oauth|jwt|passwords?|access control)\b/i },
  { id: 'payments', path: /(^|[/._-])(billing|payments?|stripe|checkout|invoices?|pricing)([/._-]|$)/i,
    text: /\b(billing|payments?|stripe|checkout|invoices?|refunds?)\b/i },
  { id: 'secrets', path: /((^|\/)\.env($|\.)|secrets?|credentials?|\.pem$|\.key$)/i,
    text: /\b(secrets?|credentials?|api keys?|tokens?)\b/i },
  { id: 'data migration or deletion', path: /((^|\/)(migrations?|alembic)\/|\.sql$|schema\.prisma$)/i,
    text: /\b(migrations?|backfill|drop (table|column)|delete (all|user|data)|purge|data loss)\b/i },
  { id: 'infrastructure or deploy config', path: /((^|\/)(infra|terraform|deploy|k8s|helm|\.github|\.husky)\/|\.tf(vars)?$|(^|\/)(Dockerfile|docker-compose|cloudbuild|nginx|Procfile|(vercel|netlify|fly|wrangler|render|serverless|app|firebase)\.(json|jsonc|toml|ya?ml)$)[^/]*$)/i,
    text: /\b(infra(structure)?|terraform|kubernetes|ci pipeline|dns|rollout)\b/i },
  { id: 'public API contract', path: /(openapi|swagger|\.proto$|\.graphql$)/i,
    text: /\b(breaking change|public api)\b/i },
  { id: 'dependencies', path: /(^|\/)(package(-lock)?\.json|yarn\.lock|pnpm-lock\.yaml|requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|go\.(mod|sum)|Cargo\.(toml|lock)|[^/]+\.csproj)$/i,
    text: /\b(upgrade|bump|major version)\b/i },
  { id: 'agent instructions', path: /((^|\/)\.claude\/|(^|\/)CLAUDE\.md$|(^|\/)AGENTS\.md$|^hooks\/|(^|\/)plugins\/.*\/hooks\/|^cloud\/|(^|\/)skills\/|(^|\/)(rules|agents|commands)\/.*\.md$)/i,
    text: /\bpermission rules\b/i },
];

const TEST_PATH = /(\.(test|spec)\.\w+$|(^|\/)(tests?|__tests__|spec|e2e)\/|_test\.\w+$|(^|\/)test_[^/]+\.py$)/i;
const DOC_PATH = /(\.(md|mdx|txt|rst|adoc)$|(^|\/)(LICENSE|NOTICE)$)/i;
const BIG_LABELS = new Set(['size:l', 'size:xl']);

const verdict = (lane, reasons, source = 'computed') => ({ lane, source, reasons });

const labelled = (labels, name) => (labels ?? []).some((l) => l.toLowerCase() === name);

function ownerChoice({ ownerLane, labels }) {
  if (ownerLane === 'review' || labelled(labels, 'lane:review')) return 'review';
  return ownerLane ?? null;
}

const splitCamelCase = (path) => path.replace(/([a-z0-9])([A-Z])/g, '$1-$2');

export function hardRisks({ title = '', labels = [], files = [] }) {
  const text = [title, ...labels].join(' ');
  return HARD_RISKS
    .map((risk) => {
      const file = (files ?? []).find((f) => (risk.path.test(f.path) || risk.path.test(splitCamelCase(f.path))) && !(risk.id !== 'agent instructions' && DOC_PATH.test(f.path)));
      if (file) return `${risk.id} (${file.path})`;
      return risk.text.test(text) ? `${risk.id} (title or label)` : null;
    })
    .filter(Boolean);
}

const NO_REVIEW = 'no clean code-reviewer pass is recorded for this commit';

function proofGaps({ files, checks, reviewDecision, reviewClean, isDraft }) {
  const gaps = [];
  if (!files) return ['the changed files could not be read'];
  if (files.length === 0) gaps.push('the diff is empty');
  const lines = files.reduce((n, f) => n + (f.additions ?? 0) + (f.deletions ?? 0), 0);
  if (lines > MAX_CHANGED_LINES) gaps.push(`${lines} changed lines, over ${MAX_CHANGED_LINES}`);
  if (files.length > MAX_CHANGED_FILES) gaps.push(`${files.length} changed files, over ${MAX_CHANGED_FILES}`);
  const docsOnly = files.length > 0 && files.every((f) => DOC_PATH.test(f.path));
  if (!docsOnly && !files.some((f) => TEST_PATH.test(f.path) && f.additions > 0)) gaps.push('no test was added or extended with the code');
  if (checks !== 'pass') gaps.push(checks === 'none' ? 'no check has run' : `checks: ${checks ?? 'unknown'}`);
  if (reviewDecision === 'CHANGES_REQUESTED') gaps.push('changes were requested');
  if (reviewDecision === 'REVIEW_REQUIRED') gaps.push('the repo requires an approval');
  if (!reviewClean) gaps.push(NO_REVIEW);
  if (isDraft) gaps.push('the PR is a draft');
  return gaps;
}

function repoGap({ ownRepo, policy }) {
  if (policy?.ship === false) return 'the policy keeps this repo in review';
  if (!ownRepo && policy?.ship !== true) return 'the repo belongs to someone else and its policy does not allow ship';
  return null;
}

export function laneAtStart(facts) {
  const chosen = ownerChoice(facts);
  if (chosen === 'review') return verdict('review', ['the owner chose review'], 'owner');
  if (chosen === 'ship') return verdict('ship', ['the owner chose ship; a hard risk in the diff still asks before merge'], 'owner');
  const reasons = hardRisks(facts);
  const gap = repoGap(facts);
  if (gap) reasons.push(gap);
  const big = (facts.labels ?? []).find((l) => BIG_LABELS.has(l.toLowerCase()));
  if (big) reasons.push(`labelled ${big}`);
  if (!facts.title) reasons.push('the ticket could not be read');
  return reasons.length ? verdict('review', reasons) : verdict('ship', ['no known risk; the diff is checked again before merge']);
}

export function laneAtMerge(facts) {
  const chosen = ownerChoice(facts);
  if (chosen === 'review') return verdict('review', ['the owner chose review'], 'owner');
  const reasons = [...hardRisks(facts), ...(facts.ticketReasons ?? []).map((reason) => `the ticket: ${reason}`)];
  if (chosen === 'ship') {
    if (!facts.files) reasons.push('the changed files could not be read');
    if (facts.checks !== 'pass') reasons.push(`checks: ${facts.checks ?? 'unknown'}`);
    if (facts.isDraft) reasons.push('the PR is a draft');
    if (facts.reviewDecision === 'CHANGES_REQUESTED') reasons.push('changes were requested');
    if (!facts.reviewClean) reasons.push(NO_REVIEW);
    return reasons.length ? verdict('review', reasons, 'owner') : verdict('ship', ['the owner chose ship, checks passed, no hard risk'], 'owner');
  }
  reasons.push(...proofGaps(facts));
  const gap = repoGap(facts);
  if (gap) reasons.push(gap);
  return reasons.length
    ? verdict('review', reasons)
    : verdict('ship', ['small, tested, checks passed, review clean, no known risk']);
}
