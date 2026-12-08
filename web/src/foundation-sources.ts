export const FOUNDATIONS_FILE = 'building-foundations.json';

// The public site ships these companions with the land, including in the offline Mabou pack.
// Keep only their source hashes so a saved page can avoid requesting files its pack does not have.
const served = __PUBLIC_APP__ ? import.meta.glob<string>(
  ['../../data/baked/terrain/building-foundations.json', '../../data/baked/areas/*/building-foundations.json'],
  { eager: true, import: 'source', query: '?served' },
) : {};

// A private build can use its bundled copy when the land host does not serve the companion.
const bundled = __PUBLIC_APP__ ? {} : import.meta.glob<unknown>(
  ['../../data/baked/terrain/building-foundations.json', '../../data/baked/areas/*/building-foundations.json'],
  { import: 'default' },
);

export function readFoundations(areaBase: string, getJson: (name: string) => Promise<unknown>): Promise<unknown> | undefined {
  const path = `../../data/baked/${areaBase}/${FOUNDATIONS_FILE}`;
  if (__PUBLIC_APP__) return path in served ? getJson(FOUNDATIONS_FILE) : undefined;
  return bundled[path]?.();
}
