const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const SKIP = /`[^`\n]*`|!?\[[^\]\n]*\]\([^)\n]*\)|<[^>\n]*>|https?:\/\/[^\s)>\]]+/g;
const GITHUB_URL = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:pull|issues)\/(\d+)([.,;:!?]*)$/;
const REFERENCE = /(?<![\w/#&.-])(?:([\w][\w.-]*\/[\w.-]+)#([1-9]\d{0,6})|#([1-9]\d{0,4}))(?![\w-])/g;
const LONGEST_LINE = 4000;

export function repoFromRemote(url) {
  return String(url ?? '').trim().match(/github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1] ?? null;
}

function linkPlain(text, repo) {
  return text.replace(REFERENCE, (match, named, namedNumber, number) => {
    const target = named ?? repo;
    return target ? `[${match}](https://github.com/${target}/issues/${namedNumber ?? number})` : match;
  });
}

function linkLine(line, repo) {
  if (line.length > LONGEST_LINE) return line;
  let out = '';
  let at = 0;
  for (const skipped of line.matchAll(SKIP)) {
    out += linkPlain(line.slice(at, skipped.index), repo);
    const url = skipped[0].match(GITHUB_URL);
    out += url ? `[${url[1]}#${url[2]}](${skipped[0].slice(0, skipped[0].length - url[3].length)})${url[3]}` : skipped[0];
    at = skipped.index + skipped[0].length;
  }
  return out + linkPlain(line.slice(at), repo);
}

export function linkReferences(text, repo) {
  if (!/#\d|github\.com/.test(text)) return text;
  let fence = null;
  return text.split('\n').map((line) => {
    const mark = line.match(FENCE)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = null;
      return line;
    }
    if (mark) { fence = mark; return line; }
    return linkLine(line, repo);
  }).join('\n');
}
