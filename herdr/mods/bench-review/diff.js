export const MAX_ROWS = 20000;
const MAX_TEXT = 2000;
const UNREADABLE = { binary: "Binary file: no text to show.", empty: "No text changes (mode, rename or empty file)." };

export function parseNameStatus(text) {
  const fields = text.split("\0");
  const files = [];
  for (let i = 0; i < fields.length - 1;) {
    const status = fields[i++][0];
    const renamed = status === "R" || status === "C";
    const oldPath = renamed ? fields[i++] : null;
    files.push({ status, oldPath, path: fields[i++] });
  }
  return files;
}

export function parseNumstat(text) {
  const fields = text.split("\0");
  const stats = new Map();
  for (let i = 0; i < fields.length; i++) {
    const [added, deleted, ...rest] = fields[i].split("\t");
    if (!rest.length) continue;
    let path = rest.join("\t");
    if (path === "") { path = fields[i + 2]; i += 2; }
    stats.set(path, { added: Number(added) || 0, deleted: Number(deleted) || 0, binary: added === "-" });
  }
  return stats;
}

export const fileList = (nameStatus, numstat) => {
  const stats = parseNumstat(numstat);
  return parseNameStatus(nameStatus).map((file) => ({ ...file, ...(stats.get(file.path) ?? { added: 0, deleted: 0, binary: false }) }));
};

const expandTabs = (text) => text.replace(/[^\t]*\t/g, (run) => {
  const width = run.length - 1;
  return run.slice(0, -1).padEnd(width - (width % 4) + 4);
});

export function parsePatch(patch, limit = MAX_ROWS) {
  const rows = [];
  let oldLine = 0, newLine = 0, oldLeft = 0, newLeft = 0, truncated = false;
  for (const line of patch.split("\n")) {
    if (rows.length >= limit) { truncated = true; break; }
    const inHunk = oldLeft > 0 || newLeft > 0;
    const hunk = inHunk ? null : /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      oldLine = Number(hunk[1]); newLine = Number(hunk[3]);
      oldLeft = Number(hunk[2] ?? 1); newLeft = Number(hunk[4] ?? 1);
      rows.push({ kind: "hunk", text: line });
      continue;
    }
    if (line.startsWith("\\") && rows.length) { rows.push({ kind: "note", text: "No newline at end of file" }); continue; }
    if (!inHunk) continue;
    const quote = line.slice(1).replace(/\r$/, "");
    const text = expandTabs(quote.length > MAX_TEXT ? `${quote.slice(0, MAX_TEXT)}… (line cut)` : quote);
    if (line[0] === "-") { rows.push({ kind: "del", side: "old", line: oldLine++, text, quote }); oldLeft--; }
    else if (line[0] === "+") { rows.push({ kind: "add", side: "new", line: newLine++, text, quote }); newLeft--; }
    else { rows.push({ kind: "same", side: "new", line: newLine++, old: oldLine++, text, quote }); oldLeft--; newLeft--; }
  }
  if (!rows.length) rows.push({ kind: "note", text: /^(Binary files |GIT binary patch)/m.test(patch) ? UNREADABLE.binary : UNREADABLE.empty });
  if (truncated) rows.push({ kind: "note", text: `Only the first ${limit} lines are shown.` });
  return rows;
}

function unquote(path) {
  if (!path.startsWith('"')) return path;
  const escapes = { n: 10, t: 9, r: 13, a: 7, b: 8, f: 12, v: 11, '"': 34, "\\": 92 };
  const bytes = [];
  const body = path.slice(1, -1);
  for (let i = 0; i < body.length; i++) {
    if (body[i] !== "\\") { bytes.push(...new TextEncoder().encode(body[i])); continue; }
    const octal = /^[0-7]{3}/.exec(body.slice(i + 1));
    if (octal) { bytes.push(parseInt(octal[0], 8)); i += 3; }
    else bytes.push(escapes[body[++i]] ?? body.charCodeAt(i));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

const withoutPrefix = (path) => path.replace(/^[ab]\//, "");

function headerPaths(head, first) {
  const field = (name) => {
    const found = head.find((line) => line.startsWith(name));
    return found ? unquote(found.slice(name.length).replace(/\t$/, "")) : null;
  };
  const renamedFrom = field("rename from ") ?? field("copy from ");
  const renamedTo = field("rename to ") ?? field("copy to ");
  if (renamedTo) return { oldPath: renamedFrom, path: renamedTo };
  const after = field("+++ "), before = field("--- ");
  const named = after && after !== "/dev/null" ? after : before;
  if (named) return { oldPath: null, path: withoutPrefix(named) };
  const same = /^("?)a\/(.*)\1 \1b\/\2\1$/.exec(first.slice("diff --git ".length));
  return { oldPath: null, path: same ? unquote(`${same[1]}${same[2]}${same[1]}`) : first.slice("diff --git ".length) };
}

export function splitPatch(text) {
  return text.split(/^(?=diff --git )/m).filter((part) => part.startsWith("diff --git ")).map((patch) => {
    const lines = patch.split("\n");
    const firstHunk = lines.findIndex((line) => line.startsWith("@@ "));
    const head = firstHunk < 0 ? lines : lines.slice(0, firstHunk);
    const has = (name) => head.some((line) => line.startsWith(name));
    const { path, oldPath } = headerPaths(head, lines[0]);
    const rows = parsePatch(patch, Infinity);
    return {
      path, oldPath, patch,
      status: oldPath ? "R" : has("new file") ? "A" : has("deleted file") ? "D" : "M",
      added: rows.filter((row) => row.kind === "add").length,
      deleted: rows.filter((row) => row.kind === "del").length,
      binary: has("Binary files ") || has("GIT binary patch"),
    };
  });
}
