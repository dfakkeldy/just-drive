import type { Plugin } from 'vite';

/**
 * The looks files name the road and the road group of every building. Only reviews and coverage reports read
 * those names; the game drops them (applyPropertyLookPack in src/property-looks-apply.ts). So the published build
 * leaves them out, and a player does not download them. The source files keep them.
 */
export function leanPropertyLooks(source: string): string {
  const { groups: _groups, overrides, ...pack } = JSON.parse(source);
  const lean = Object.entries(overrides as Record<string, Record<string, unknown>>)
    .map(([id, { group: _group, road: _road, ...look }]) => [id, look]);
  return JSON.stringify({ ...pack, overrides: Object.fromEntries(lean) });
}

export function propertyLooksBuild(): Plugin {
  return {
    name: 'lean-property-looks-in-published-build', apply: 'build', enforce: 'pre',
    transform(source, id) {
      if (/\/src\/property-looks\/\w+\.json$/.test(id)) return { code: leanPropertyLooks(source), map: null };
    },
  };
}
