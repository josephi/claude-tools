import { openOverlay } from "herdr";
import { parseReference } from "./github.js";

export function handleLink({ link, source }) {
  const reference = link.kind === "url" ? parseReference(link.url) : null;
  if (!reference) return "pass";
  openOverlay({ mod: "bench-gh", kind: "dialog", width: 520, height: 290, props: { url: reference.url, terminal: source.terminal, folder: source.cwd } });
  return "handled";
}
