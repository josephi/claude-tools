export const COMMENTS_KEY = "bench.review.comments";

export const reviewKey = (root, mode) => `${root}|${mode}`;

export const readComments = (stored, key) => (Array.isArray(stored?.[key]) ? stored[key] : []);

export function withComments(stored, key, list) {
  const { [key]: _old, ...rest } = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
  return list.length ? { ...rest, [key]: list } : rest;
}

export function saveComment(list, comment) {
  const text = comment.text.trim();
  const others = list.filter((c) => c.id !== comment.id);
  if (!text) return others;
  const at = list.findIndex((c) => c.id === comment.id);
  const next = { ...comment, text };
  return at < 0 ? [...list, next] : list.map((c, i) => (i === at ? next : c));
}

export function anchorComments(comments, rows) {
  const placed = new Map(), moved = [];
  for (const comment of comments) {
    let best = -1;
    rows.forEach((row, i) => {
      if (row.side !== comment.side || row.quote !== comment.quote) return;
      if (best < 0 || Math.abs(row.line - comment.line) < Math.abs(rows[best].line - comment.line)) best = i;
    });
    if (best < 0) moved.push(comment);
    else placed.set(best, [...(placed.get(best) ?? []), comment]);
  }
  return { placed, moved };
}

export function wrapText(text, columns) {
  const width = Math.max(12, columns);
  return text.split("\n").flatMap((paragraph) => {
    const lines = [];
    let line = "";
    for (const word of paragraph.split(" ")) {
      let rest = word;
      if (line && line.length + 1 + rest.length > width) { lines.push(line); line = ""; }
      while (rest.length > width) { lines.push(rest.slice(0, width)); rest = rest.slice(width); }
      line = line ? `${line} ${rest}` : rest;
    }
    return [...lines, line];
  });
}

function commentRows(comment, columns, stale) {
  const lines = wrapText(comment.text, columns);
  return lines.map((text, i) => ({ kind: "comment", comment, text, first: i === 0, last: i === lines.length - 1, stale }));
}

export function rowsWithComments(rows, comments, columns) {
  const { placed, moved } = anchorComments(comments, rows);
  return [
    ...moved.flatMap((comment) => commentRows(comment, columns, true)),
    ...rows.flatMap((row, i) => [row, ...(placed.get(i) ?? []).flatMap((comment) => commentRows(comment, columns, false))]),
  ];
}

const byPlace = (a, b) => a.path.localeCompare(b.path) || a.line - b.line;

export function formatReview(comments, { subject }) {
  const count = comments.length === 1 ? "1 comment" : `${comments.length} comments`;
  const blocks = [...comments].sort(byPlace).map((c, i) =>
    `${i + 1}. ${c.path}:${c.line}${c.side === "old" ? " (removed line)" : ""}\n   > ${c.quote.trim().slice(0, 300)}\n${c.text.split("\n").map((line) => `   ${line}`).join("\n")}`);
  return `Review of ${subject}: ${count}. Address each one, and answer by number.\n\n${blocks.join("\n\n")}`;
}
