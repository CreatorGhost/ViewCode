// Adapted from J3 Code (MIT).
import { msg, type Msg } from "gt-react";

import {
  isDefaultThreadDetailsOrder,
  moveThreadDetailsBlock,
  type ThreadDetailsBlockId,
} from "./threadDetailsItems";

const TITLES = { environment: msg("Environment"), usage: msg("Usage") } as const;

type TitledSection = keyof typeof TITLES;

const SECTION_OF_BLOCK: Partial<Record<ThreadDetailsBlockId, TitledSection>> = {
  environment: "environment",
  workspace: "environment",
  openIn: "environment",
  scripts: "environment",
  branch: "environment",
  git: "environment",
  repositories: "environment",
  usage: "usage",
  context: "usage",
  machineLoad: "usage",
};

export interface ThreadDetailsSectionGroup {
  readonly id: string;
  /** Null when the block shows its own title (servers, tasks and the like). */
  readonly title: string | Msg | null;
  readonly blocks: ThreadDetailsBlockId[];
}

/** Groups blocks by section; a section sits where its first block is. */
export function threadDetailsSections(
  order: ReadonlyArray<ThreadDetailsBlockId>,
): ThreadDetailsSectionGroup[] {
  const sections = new Map<string, ThreadDetailsSectionGroup>();
  for (const block of order) {
    const name = SECTION_OF_BLOCK[block];
    // A titled section's id never equals a block id, so a lone block cannot join it.
    const id = name ? `section-${name}` : block;
    const section = sections.get(id);
    if (section) section.blocks.push(block);
    else sections.set(id, { id, title: name ? TITLES[name] : null, blocks: [block] });
  }
  return [...sections.values()];
}

/** Within its section a row moves alone; dropped on another section it takes its whole section. */
export function moveThreadDetailsSectionBlock(
  order: ReadonlyArray<ThreadDetailsBlockId>,
  block: ThreadDetailsBlockId,
  target: ThreadDetailsBlockId,
): ThreadDetailsBlockId[] {
  const sections = threadDetailsSections(order);
  const flat = sections.flatMap((section) => section.blocks);
  const from = sections.findIndex((section) => section.blocks.includes(block));
  const to = sections.findIndex((section) => section.blocks.includes(target));
  if (from === to)
    return [...moveThreadDetailsBlock(flat, block, target)] as ThreadDetailsBlockId[];
  sections.splice(to, 0, ...sections.splice(from, 1));
  const next = sections.flatMap((section) => section.blocks);
  return isDefaultThreadDetailsOrder(next) ? [] : next;
}
