import type { Element, ElementContent, Root, RootContent } from "hast";

// `[label](/abs/path with spaces)` is not a CommonMark link (a bare destination cannot contain
// spaces), so agents' links to such files showed as raw text. Local paths only: / or ~/.
const SPACED_PATH_LINK = /\[([^[\]\n]+)\]\(((?:\/|~\/)[^()\n<>]*? [^()\n<>]*)\)/g;
const SKIPPED_TAGS = new Set(["a", "code", "pre"]);

function linkText(value: string): ElementContent[] | undefined {
  const parts: ElementContent[] = [];
  let last = 0;
  for (const match of value.matchAll(SPACED_PATH_LINK)) {
    if (match.index > last) parts.push({ type: "text", value: value.slice(last, match.index) });
    parts.push({
      type: "element",
      tagName: "a",
      properties: { href: match[2]!.trim() },
      children: [{ type: "text", value: match[1]! }],
    });
    last = match.index + match[0].length;
  }
  if (last === 0) return undefined;
  if (last < value.length) parts.push({ type: "text", value: value.slice(last) });
  return parts;
}

/** Turns `[label](/path with spaces)` left as text into links, outside code and existing links. */
export function linkSpacedPathText(node: Root | Element): void {
  const next: Array<RootContent> = [];
  let changed = false;
  for (const child of node.children) {
    if (child.type === "text") {
      const parts = linkText(child.value);
      if (parts) {
        next.push(...parts);
        changed = true;
        continue;
      }
    } else if (child.type === "element" && !SKIPPED_TAGS.has(child.tagName)) {
      linkSpacedPathText(child);
    }
    next.push(child);
  }
  if (changed) node.children = next as typeof node.children;
}
