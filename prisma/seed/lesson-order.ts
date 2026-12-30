// The seeded lessons are played in the order they are written in
// lesson-templates.ts: each gets its place in that list as its `position`,
// counted per language from 1.
export const withPositions = <T extends Record<string, unknown>>(
  templates: T[],
): (T & { position: number })[] =>
  templates.map((template, index) => ({ ...template, position: index + 1 }));
