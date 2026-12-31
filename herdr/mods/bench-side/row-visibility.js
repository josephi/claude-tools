// Count only layout blocks that can currently offer a way to undo a fold.
// `part`: only a block of `mod` whose props.part is that (a mod drawing several parts).
function shown(node, mod, part) {
  if (!node || typeof node !== 'object' || node.hidden) return false;
  if (node.content?.mod === mod && (part === undefined || node.content.props?.part === part)) return true;
  let children = Array.isArray(node.children) ? node.children : [];
  if (node.type === 'stack') {
    const visible = children.filter((c) => c && !c.hidden);
    children = [visible.find((c) => c.id === node.active) ?? visible[0], node.header];
  }
  return [...children, ...(Array.isArray(node.floating) ? node.floating : [])].some((child) => shown(child, mod, part));
}

// Agent and helper addresses are bare terminal IDs locally and machine/id remotely.
// A source advertises a shared array of machine names (null is This computer).
export function rowFilter(source, layout, readShared) {
  if (typeof source?.key !== 'string' || !source.key || typeof source.mod !== 'string' || !source.mod) return null;
  const value = readShared(source.key);
  if (!Array.isArray(value) || !value.length || value.some((m) => m !== null && typeof m !== 'string')) return null;
  if (!shown(layout, source.mod)) return null;
  const folded = new Set(value);
  return ({ address }) => {
    const slash = address.indexOf('/');
    return !folded.has(slash < 0 ? null : address.slice(0, slash));
  };
}

// Every agent is on a folded machine: the list is empty, though agents exist (filter: rowFilter's).
export const allHidden = (list, filter) => Boolean(filter) && list.length > 0 && !list.some(filter);

// spaceVisibility: a source advertises a shared array of space ids (remote ones "machine/id")
// whose agents show; anything else there (null included) shows every space. A filter narrows
// what you look at, it must not hide someone waiting for you: the focused agent stays, and so
// does every agent that needs you (`all`: every terminal, to find a blocked helper of any depth).
export function spaceFilter(source, layout, readShared, all = []) {
  if (typeof source?.key !== 'string' || !source.key || typeof source.mod !== 'string' || !source.mod) return null;
  const value = readShared(source.key);
  if (!Array.isArray(value) || value.some((s) => typeof s !== 'string')) return null;
  if (source.part !== undefined && typeof source.part !== 'string') return null;
  if (!shown(layout, source.mod, source.part)) return null;
  const spaces = new Set(value);
  const parentOf = new Map(all.filter((k) => k.parent).map((k) => [k.address, k.parent]));
  const needs = new Set();
  for (const k of all) {
    if (k.status !== 'blocked' && k.status !== 'error') continue;
    for (let at = k.address; at && !needs.has(at); at = parentOf.get(at)) needs.add(at);
  }
  return (a) => spaces.has(a.space) || a.focused || a.status === 'blocked' || needs.has(a.address);
}
