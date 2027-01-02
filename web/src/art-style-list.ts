// The names of the looks, and which of them build with other shapes than today's.
//
// The sister game LS5 uses this file, art-styles.ts and art-map.ts too, at a fixed commit of this repository. So these
// three may import only each other. A new look starts with a name here and its settings in art-styles.ts.

export const ART_STYLES = [
  { id: 'poster', label: 'Poster' },
  { id: 'tide', label: 'Tide' },
  { id: 'village', label: 'Toy village' },
  { id: 'vivid', label: 'Vivid village' },
  { id: 'playdoh', label: 'Play-Doh' },
  { id: 'topo', label: 'Topographic' },
] as const;
export type ArtStyleId = typeof ART_STYLES[number]['id'];

/** What a style builds with other shapes than today's. These are known before the style's own file arrives, because the
 * land, the trees and the grass start to load first. A style that is not listed keeps every shape. */
export interface ArtShapes {
  /** 'dough': a smooth ball or cone with few faces. 'none': no trees at all, and far woods do not rise above the land.
   * Then nothing stands in the woods, and driving there is like driving on grass. */
  trees?: 'dough' | 'none';
  /** The land draws the map's kilometre grid. */
  grid?: true;
  /** False leaves the blades of grass out. */
  grass?: false;
  /** False: the water shows no mirror of the shore, so the land is not drawn a second time for it. */
  mirror?: false;
  /** Land away from the car is drawn with a wider mesh. The land under the wheels does not change. */
  wideLand?: true;
}
export const SHAPES: Partial<Record<ArtStyleId, ArtShapes>> = {
  playdoh: { trees: 'dough', grass: false, mirror: false, wideLand: true },
  topo: { trees: 'none', grid: true, grass: false, mirror: false },
};
