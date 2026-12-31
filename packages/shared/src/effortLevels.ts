/**
 * One reading of reasoning-effort levels for every provider (ViewCode). ACP agents such as
 * Antigravity can report ids as labels ("HIGH") and list levels high to low; every effort
 * control reads levels through here so a level has one name and position whoever offers it.
 */

type EffortChoice = { readonly id: string; readonly label: string };

const LEVELS: ReadonlyArray<{
  readonly label: string;
  readonly rank: number;
  readonly keys: ReadonlyArray<string>;
}> = [
  { label: "None", rank: 0, keys: ["none"] },
  { label: "Off", rank: 0, keys: ["off"] },
  { label: "Minimal", rank: 1, keys: ["minimal"] },
  { label: "Low", rank: 2, keys: ["low"] },
  { label: "Medium", rank: 3, keys: ["medium", "med"] },
  { label: "High", rank: 4, keys: ["high"] },
  { label: "Extra High", rank: 5, keys: ["xhigh", "extrahigh"] },
  { label: "Max", rank: 6, keys: ["max", "maximum"] },
];

const levelFor = (text: string) => {
  const key = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  return LEVELS.find((level) => level.keys.includes(key));
};

/**
 * The shared name of a level when the provider's own label is just that level
 * again ("high", "HIGH", "xhigh"); a label that says something else is kept.
 */
function effortLevelLabel(label: string): string {
  return levelFor(label)?.label ?? label;
}

/**
 * The choices with shared names, lowest effort first. They are reordered only
 * when every one is a known level; a list with a provider's own levels keeps
 * the provider's order. No choice is added or dropped.
 */
export function normalizeEffortChoices<Choice extends EffortChoice>(
  choices: ReadonlyArray<Choice>,
): ReadonlyArray<Choice> {
  const named = choices.map((choice) => ({ ...choice, label: effortLevelLabel(choice.label) }));
  const ranks = choices.map((choice) => (levelFor(choice.id) ?? levelFor(choice.label))?.rank);
  if (ranks.includes(undefined) || new Set(ranks).size !== ranks.length) return named;
  return named
    .map((choice, index) => ({ choice, rank: ranks[index]! }))
    .sort((left, right) => left.rank - right.rank)
    .map(({ choice }) => choice);
}
