// The public site ships these companions with the land, including in the offline Mabou pack.
// Keep only their source hashes so a saved page can avoid requesting files its pack does not have.
export const foundationSources = import.meta.glob<string>(
  ['../../data/baked/terrain/building-foundations.json', '../../data/baked/areas/*/building-foundations.json'],
  { eager: true, import: 'source' },
);
