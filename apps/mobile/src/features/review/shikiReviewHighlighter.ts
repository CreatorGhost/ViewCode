import { highlightCode, type HighlightScheme } from "../../lib/highlights";
import { resolveHighlightLanguage } from "../../lib/highlightLanguage";
import type { ReviewHighlightedToken } from "./reviewHighlightedToken.types";

// ViewCode colours chat code fences in the selectable markdown renderer. Upstream dropped Shiki
// on mobile, so fences use the same native @pierre/highlights lexer as the rest of the app.
export type ReviewDiffTheme = HighlightScheme;

const MAX_HIGHLIGHTED_SNIPPET_LENGTH = 100_000;

function plainLines(code: string): ReadonlyArray<ReadonlyArray<ReviewHighlightedToken>> {
  return code
    .split(/\r?\n/u)
    .map((content) => (content ? [{ content, color: null, fontStyle: null }] : []));
}

function highlightSnippet(input: {
  readonly code: string;
  readonly language?: string | null;
  readonly theme: ReviewDiffTheme;
}): ReadonlyArray<ReadonlyArray<ReviewHighlightedToken>> {
  const language = resolveHighlightLanguage({ language: input.language });
  if (language === "text" || input.code.length > MAX_HIGHLIGHTED_SNIPPET_LENGTH) {
    return plainLines(input.code);
  }
  return highlightCode(input.code, language, input.theme).map((line) =>
    line.map((token) => ({ ...token })),
  );
}

export async function highlightCodeSnippet(input: {
  readonly session?: object;
  readonly code: string;
  readonly language?: string | null;
  readonly theme: ReviewDiffTheme;
}): Promise<ReadonlyArray<ReadonlyArray<ReviewHighlightedToken>>> {
  return highlightSnippet(input);
}

// The native lexer is synchronous, so a warm block never waits a frame for its colours.
highlightCodeSnippet.read = (input: Parameters<typeof highlightCodeSnippet>[0]) =>
  highlightSnippet(input);
