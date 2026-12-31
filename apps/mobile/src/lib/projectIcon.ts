import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import { ProjectIconColor, type ProjectIconOverride } from "@t3tools/contracts/project";
import { isProjectFaviconFallbackUrl } from "@t3tools/shared/projectFavicon";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import type { AppSymbolName } from "../components/ui/AppSymbol";

/** Lucide names projectLucideIcons.ts draws; kept here so this module stays native-free. */
const DRAWN_LUCIDE_ICON_NAMES: ReadonlySet<string> = new Set([
  "folder-code",
  "code-2",
  "code",
  "terminal",
  "globe-2",
  "globe",
  "server",
  "database",
  "bot",
  "sparkles",
  "smartphone",
  "monitor",
  "cloud-cog",
  "package",
  "book-open",
  "flask-conical",
  "shield-check",
  "rocket",
  "gamepad-2",
  "music",
  "image",
  "shopping-bag",
  "git-branch",
  "workflow",
  "wrench",
  "layers-3",
]);

export type ProjectIconGlyph =
  | { readonly kind: "emoji"; readonly emoji: string }
  | { readonly kind: "lucide"; readonly name: string; readonly color: ProjectIconColor }
  | { readonly kind: "monogram"; readonly text: string; readonly color: ProjectIconColor };

/** Hermes lacks Intl.Segmenter; fold combining marks into base characters instead. */
export function countGlyphs(text: string): number {
  return Array.from(text.replace(/\p{M}/gu, "")).length;
}

function projectMonogramColor(projectName: string): ProjectIconColor {
  // Same mapping as en-US, but Hermes on Android routes the locale-aware call through Java (~5 ms each).
  const seed = projectName.normalize("NFKC").trim().toLowerCase() || "project";
  let index = 0;
  for (const glyph of seed) {
    index = (index * 31 + (glyph.codePointAt(0) ?? 0)) % ProjectIconColor.literals.length;
  }
  return ProjectIconColor.literals[index] ?? "blue";
}

export function projectAutoMonogram(projectTitle: string): ProjectIconGlyph | null {
  if (!projectTitle.trim()) return null;
  return {
    kind: "monogram",
    text: projectMonogram(projectTitle),
    color: projectMonogramColor(projectTitle),
  };
}

/**
 * Picks what mobile draws for an assigned project icon. Lucide icons from web's
 * popular set draw a matching Tabler icon; any other Lucide name keeps its
 * color and falls back to the project's monogram instead of the folder glyph.
 */
export function resolveProjectIconGlyph(
  projectIcon: ProjectIconOverride | null | undefined,
  projectTitle: string,
): ProjectIconGlyph | null {
  switch (projectIcon?.kind) {
    case "emoji":
      return { kind: "emoji", emoji: projectIcon.emoji };
    case "monogram":
      return { kind: "monogram", text: projectIcon.text, color: projectIcon.color };
    case "lucide":
      return DRAWN_LUCIDE_ICON_NAMES.has(projectIcon.name)
        ? { kind: "lucide", name: projectIcon.name, color: projectIcon.color }
        : { kind: "monogram", text: projectMonogram(projectTitle), color: projectIcon.color };
    case undefined:
      return null;
  }
}

const SYMBOL_BY_LUCIDE_NAME: Partial<Record<string, AppSymbolName>> = {
  "message-square-dashed": "text.bubble",
};

export function resolveProjectIconSymbol(
  projectIcon: ProjectIconOverride | null | undefined,
): { readonly name: AppSymbolName; readonly color: ProjectIconColor } | null {
  if (projectIcon?.kind !== "lucide") return null;
  const name = SYMBOL_BY_LUCIDE_NAME[projectIcon.name];
  return name ? { name, color: projectIcon.color } : null;
}

export type ProjectChipIcon = { readonly kind: "favicon"; readonly uri: string } | ProjectIconGlyph;

interface ProjectChipIconSource {
  readonly title: string;
  readonly workspaceRoot: string;
  readonly projectIcon?: ProjectIconOverride | null;
}

export function resolveProjectChipIcon<Project extends ProjectChipIconSource>(
  project: Project,
  scratchWorkspaceRoot: string | null | undefined,
  faviconUrl: (source: Project) => string | null,
  fallbacks: ReadonlyArray<Project> = [],
): ProjectChipIcon | null {
  if (isScratchProject(project, scratchWorkspaceRoot)) return null;
  for (const source of [project, ...fallbacks]) {
    const glyph = resolveProjectIconGlyph(source.projectIcon, project.title);
    if (glyph) return glyph;
    const url = faviconUrl(source);
    if (url && !isProjectFaviconFallbackUrl(url)) return { kind: "favicon", uri: url };
  }
  return projectAutoMonogram(project.title);
}

const PROJECT_ICON_COLOR_CLASSES: Record<
  ProjectIconColor,
  {
    readonly text: string;
    readonly tint: string;
    readonly background: string;
    readonly swatch: string;
  }
> = {
  gray: {
    text: "text-gray-500",
    tint: "accent-gray-500",
    background: "bg-gray-500/15",
    swatch: "bg-gray-500",
  },
  red: {
    text: "text-red-500",
    tint: "accent-red-500",
    background: "bg-red-500/15",
    swatch: "bg-red-500",
  },
  orange: {
    text: "text-orange-500",
    tint: "accent-orange-500",
    background: "bg-orange-500/15",
    swatch: "bg-orange-500",
  },
  amber: {
    text: "text-amber-500",
    tint: "accent-amber-500",
    background: "bg-amber-500/15",
    swatch: "bg-amber-500",
  },
  yellow: {
    text: "text-yellow-500",
    tint: "accent-yellow-500",
    background: "bg-yellow-500/15",
    swatch: "bg-yellow-500",
  },
  lime: {
    text: "text-lime-500",
    tint: "accent-lime-500",
    background: "bg-lime-500/15",
    swatch: "bg-lime-500",
  },
  green: {
    text: "text-green-500",
    tint: "accent-green-500",
    background: "bg-green-500/15",
    swatch: "bg-green-500",
  },
  emerald: {
    text: "text-emerald-500",
    tint: "accent-emerald-500",
    background: "bg-emerald-500/15",
    swatch: "bg-emerald-500",
  },
  teal: {
    text: "text-teal-500",
    tint: "accent-teal-500",
    background: "bg-teal-500/15",
    swatch: "bg-teal-500",
  },
  cyan: {
    text: "text-cyan-500",
    tint: "accent-cyan-500",
    background: "bg-cyan-500/15",
    swatch: "bg-cyan-500",
  },
  sky: {
    text: "text-sky-500",
    tint: "accent-sky-500",
    background: "bg-sky-500/15",
    swatch: "bg-sky-500",
  },
  blue: {
    text: "text-blue-500",
    tint: "accent-blue-500",
    background: "bg-blue-500/15",
    swatch: "bg-blue-500",
  },
  indigo: {
    text: "text-indigo-500",
    tint: "accent-indigo-500",
    background: "bg-indigo-500/15",
    swatch: "bg-indigo-500",
  },
  violet: {
    text: "text-violet-500",
    tint: "accent-violet-500",
    background: "bg-violet-500/15",
    swatch: "bg-violet-500",
  },
  purple: {
    text: "text-purple-500",
    tint: "accent-purple-500",
    background: "bg-purple-500/15",
    swatch: "bg-purple-500",
  },
  fuchsia: {
    text: "text-fuchsia-500",
    tint: "accent-fuchsia-500",
    background: "bg-fuchsia-500/15",
    swatch: "bg-fuchsia-500",
  },
  pink: {
    text: "text-pink-500",
    tint: "accent-pink-500",
    background: "bg-pink-500/15",
    swatch: "bg-pink-500",
  },
  rose: {
    text: "text-rose-500",
    tint: "accent-rose-500",
    background: "bg-rose-500/15",
    swatch: "bg-rose-500",
  },
};

export function projectIconColorClassNames(color: ProjectIconColor) {
  return PROJECT_ICON_COLOR_CLASSES[color];
}

/**
 * A project colour as a native colour value, for drawing that cannot take a class (the
 * composer glow's computed alphas). Mirrors web's `--project-accent`: Tailwind's 500 shade
 * on light themes, 400 on dark ones.
 */
const PROJECT_ACCENT_COLORS: Record<
  ProjectIconColor,
  { readonly light: string; readonly dark: string }
> = {
  gray: { light: "#6a7282", dark: "#99a1af" },
  red: { light: "#fb2c36", dark: "#ff6467" },
  orange: { light: "#ff6900", dark: "#ff8904" },
  amber: { light: "#fe9a00", dark: "#ffb900" },
  yellow: { light: "#f0b100", dark: "#fdc700" },
  lime: { light: "#7ccf00", dark: "#9ae600" },
  green: { light: "#00c950", dark: "#05df72" },
  emerald: { light: "#00bc7d", dark: "#00d492" },
  teal: { light: "#00bba7", dark: "#00d5be" },
  cyan: { light: "#00b8db", dark: "#00d3f2" },
  sky: { light: "#00a6f4", dark: "#00bcff" },
  blue: { light: "#2b7fff", dark: "#51a2ff" },
  indigo: { light: "#615fff", dark: "#7c86ff" },
  violet: { light: "#8e51ff", dark: "#a684ff" },
  purple: { light: "#ad46ff", dark: "#c27aff" },
  fuchsia: { light: "#e12afb", dark: "#ed6aff" },
  pink: { light: "#f6339a", dark: "#fb64b6" },
  rose: { light: "#ff2056", dark: "#ff637e" },
};

export function projectAccentColor(color: ProjectIconColor, appearance: "light" | "dark"): string {
  return PROJECT_ACCENT_COLORS[color][appearance];
}

/** Every palette colour in web's picker order, for the project colour picker. */
export const PROJECT_COLORS = Object.keys(
  PROJECT_ICON_COLOR_CLASSES,
) as ReadonlyArray<ProjectIconColor>;

/** Colours other project folders already use, so the picker can mark them. */
export function projectColorsUsedElsewhere(
  groups: ReadonlyArray<{
    readonly key: string;
    readonly members: ReadonlyArray<{
      readonly project: { readonly projectColor?: ProjectIconColor | null | undefined };
    }>;
  }>,
  key: string,
): ReadonlySet<ProjectIconColor> {
  const used = new Set<ProjectIconColor>();
  for (const group of groups) {
    if (group.key === key) continue;
    const color = group.members.find((member) => member.project.projectColor != null)?.project
      .projectColor;
    if (color != null) used.add(color);
  }
  return used;
}
