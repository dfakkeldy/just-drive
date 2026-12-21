// The art styles as settings. art-style.ts turns one of these into shader text; nothing here draws.
// A new style is one more entry here and one more name in art-style-choice.ts.
// Colours are screen colours (0xrrggbb): an even, sunlit surface shows exactly the colour written here.

import type { ArtStyleId } from './art-style-choice';

/** The colours of the air and the water at one time of day. The same shape as the films' own colour table. */
export interface ArtAir {
  /** Sky overhead, half way down, and at the horizon. */
  top: number; mid: number; low: number;
  sun: number; cloud: number;
  /** What far land sinks into. It stays apart from `low`, so that hills never melt into the sky. */
  far: number;
  /** Open water near and far, and the lines drawn on it. */
  deep: number; water: number; glint: number;
  /** The tint on a surface in the shade, in the sun, and turned straight to the sun; and how bright the land is. */
  shade: number; lit: number; bright: number; level: number;
}

export interface ArtStyle {
  air: { day: ArtAir; dusk: ArtAir; night: ArtAir; grey: ArtAir };
  /** A screen print uses two faces of each ink, cut clouds, short wave crests and fixed paper grain.
   * Each pair gives the near and middle hills. The far colour comes from the air. */
  print: { hills: Record<'day' | 'dusk' | 'night' | 'grey' | 'winter', [near: number, middle: number]>;
    inks: Record<'tar' | 'navy' | 'marine' | 'slate' | 'cream' | 'white' | 'teal' | 'aqua' | 'red' | 'orange' | 'gold' | 'timber', number>;
    autumn: { rust: number; gold: number };
    winter: ArtAir; snow: [shade: number, level: number, light: number];
    sides: { cream: number; red: number; gold: number }; paper: number } | null;
  ground: { grass: number; grass2: number; rough: number; forest: number; conifer: number; green: number; red: number; gold: number };
  road: { asphalt: number; gravel: number; white: number; yellow: number };
  /** Colours that models lean to, and how strongly (0 keeps their own). A print uses its named inks instead. */
  palette: number[];
  snap: number;
  /** 0: paint is flat. 1: the land keeps all of its fine grain. */
  grain: number;
  /** How soft the step from shade to light is (0.02 is a cut edge, 0.5 a smooth round form). */
  soft: number;
  /** Colour strength of everything that keeps its own colour. */
  colour: number;
  /** Far land goes back in this many flat layers (0: a smooth haze), and how thick the air is against today's. */
  layers: number; haze: number;
  /** The sun's disc: its radius in degrees, its soft ring, and the rays around it. */
  sun: { size: number; halo: number; rays: number };
  /** Drawn clouds (0 to 1), and stars at night. */
  clouds: number; stars: number;
  /** Lines on the water: strength, and metres between them. Light on the water toward the sun. Mirror of the shore. */
  waves: { lines: number; spacing: number; path: number; mirror: number };
  /** Outline: colour, strength near, strength far, shares on trees and land, width in pixels of a 1080-line picture. */
  ink: { colour: number; near: number; far: number; trees: number; land: number; width: number };
  /** Lamps at night. */
  lamp: number;
  /** The picture pass on a desktop: shade where things meet, glow, its starting brightness, dark corners, film grain. */
  finish: { shade: number; glow: number; from: number; corners: number; grain: number };
}

export const STYLES: Record<ArtStyleId, ArtStyle> = {
  // The Train Came Over on a Boat: flat inks, dark outlines, a big pale sun, hills in layers.
  poster: {
    air: {
      day: { top: 0x4abec7, mid: 0x8fd3bd, low: 0xffdf9b, sun: 0xffefae, cloud: 0xfff6d3, far: 0x8eaaa1, deep: 0x0a516c, water: 0x21a8a7, glint: 0xbdf5d3,
        shade: 0x7193a6, lit: 0xfff9ee, bright: 0xfff8df, level: 1 },
      dusk: { top: 0xb73d3b, mid: 0xe0693b, low: 0xffb539, sun: 0xffefac, cloud: 0xffb154, far: 0xb15a47, deep: 0x40304a, water: 0xf46d39, glint: 0xffdc71,
        shade: 0x64688c, lit: 0xffce94, bright: 0xffebba, level: 0.96 },
      night: { top: 0x0b1836, mid: 0x1d3d60, low: 0x366687, sun: 0xffedb4, cloud: 0x426780, far: 0x435776, deep: 0x0b223c, water: 0x1e5b73, glint: 0x68c5c5,
        shade: 0x364f79, lit: 0x668eb3, bright: 0xabcecb, level: 0.85 },
      grey: { top: 0x68899b, mid: 0xa9bab8, low: 0xe6dfc9, sun: 0xfdf3cf, cloud: 0xe0e6db, far: 0xabc1be, deep: 0x244559, water: 0x86a8a8, glint: 0xf4e8bd,
        shade: 0x839eaf, lit: 0xf0eee2, bright: 0xfff8df, level: 0.95 },
    },
    print: {
      inks: { tar: 0x091929, navy: 0x10253a, marine: 0x214861, slate: 0x698d98, cream: 0xffebba, white: 0xfff8df,
        teal: 0x087582, aqua: 0x25b1ac, red: 0xc73728, orange: 0xf35b30, gold: 0xffb732, timber: 0x5b3a2e },
      autumn: { rust: 0xa15538, gold: 0xd19948 },
      hills: { day: [0x1b6068, 0x538e88], dusk: [0x352f4b, 0x693e4a], night: [0x132a49, 0x213d60],
        grey: [0x53737f, 0x89a6ac], winter: [0x334963, 0x627c98] },
      winter: { top: 0x214165, mid: 0x7899ae, low: 0xc6dadd, sun: 0xfef2c7, cloud: 0xced9db, far: 0x8fadb8, deep: 0x162e4e, water: 0x568898, glint: 0xbbdfe1,
        shade: 0x7796bb, lit: 0xfffbef, bright: 0xfff8df, level: 1 },
      snow: [0x8fadb8, 0xc6dadd, 0xfff8df], sides: { cream: 0x849dbf, red: 0xa5a0ac, gold: 0xdba875 }, paper: 0.037,
    },
    ground: { grass: 0x73a580, grass2: 0x95b271, rough: 0xb89a57, forest: 0x367968, conifer: 0x1b6068, green: 0x41937e, red: 0xe34a2c, gold: 0xffb732 },
    road: { asphalt: 0x31536a, gravel: 0xa77c3a, white: 0xfff8df, yellow: 0xffb732 },
    palette: [],
    snap: 0.94, grain: 0, soft: 0.035, colour: 1.12, layers: 0, haze: 1.3,
    sun: { size: 5.8, halo: 0.12, rays: 0.075 }, clouds: 0.84, stars: 0.88,
    waves: { lines: 0.55, spacing: 7, path: 0.88, mirror: 0 },
    ink: { colour: 0x091929, near: 0.98, far: 0, trees: 0, land: 0, width: 2.5 }, lamp: 0xffda86,
    finish: { shade: 0, glow: 0.04, from: 1, corners: 0.08, grain: 0 },
  },
  // The Tide in the Mine: dark green water, warm low sky, thin bright lines, light that glows.
  tide: {
    print: null,
    air: {
      day: { top: 0x0c3a48, mid: 0x2f797a, low: 0xa9d9b6, sun: 0xffefc4, cloud: 0x6fb3a4, far: 0x1e5257, deep: 0x04222f, water: 0x0d6a68, glint: 0x7df0c8,
        shade: 0x234a59, lit: 0x9cc4b4, bright: 0xe2eccb, level: 0.82 },
      dusk: { top: 0x213752, mid: 0x9a5a58, low: 0xffb878, sun: 0xfff0c8, cloud: 0xc97d62, far: 0x4b3a4e, deep: 0x1a2030, water: 0x5f4450, glint: 0xffcc82,
        shade: 0x3a3a52, lit: 0xd79a78, bright: 0xffcf9a, level: 0.82 },
      night: { top: 0x03101c, mid: 0x07303c, low: 0x155968, sun: 0xfff0c8, cloud: 0x114450, far: 0x0b2a36, deep: 0x020f18, water: 0x0a4b4c, glint: 0x55e0b4,
        shade: 0x163543, lit: 0x2f6a6a, bright: 0x4b9488, level: 0.75 },
      grey: { top: 0x1d3f49, mid: 0x4b7c7d, low: 0xa7c4b4, sun: 0xf4eccb, cloud: 0x86aaa2, far: 0x2f5a5f, deep: 0x0a2a35, water: 0x28625f, glint: 0x9fe6cc,
        shade: 0x30525d, lit: 0x92b5aa, bright: 0xc6dcc8, level: 0.8 },
    },
    ground: { grass: 0x3f7a5e, grass2: 0x66905f, rough: 0x77805a, forest: 0x1f4f48, conifer: 0x0f3f43, green: 0x2a6a58, red: 0x9c4a3a, gold: 0xc98a48 },
    road: { asphalt: 0x24394a, gravel: 0x8b8570, white: 0xf4ecd0, yellow: 0xffc45e },
    palette: [0xb03a30, 0xe0703c, 0xf0b860, 0xefe6c8, 0x2da594, 0x0b5560, 0x0c1d2a, 0x4e342e, 0x52707a],
    snap: 0.5, grain: 0.15, soft: 0.16, colour: 1, layers: 0, haze: 1.7,
    sun: { size: 6.5, halo: 0.35, rays: 0.12 }, clouds: 0.35, stars: 1,
    waves: { lines: 0.7, spacing: 7, path: 1, mirror: 0.45 },
    ink: { colour: 0x6fe0bd, near: 0.5, far: 0.2, trees: 0.2, land: 1, width: 1 }, lamp: 0xffb45c,
    finish: { shade: 0.6, glow: 0.4, from: 0.62, corners: 0.3, grain: 0.016 },
  },
  // Where Two Rivers Meet: a clay village on a table, soft shadows, strong happy colours.
  village: {
    print: null,
    air: {
      day: { top: 0x59cfee, mid: 0x9ce0e6, low: 0xfff1c9, sun: 0xffd93b, cloud: 0xfffaf0, far: 0x86bfa6, deep: 0x3fa9c4, water: 0x6cd0dc, glint: 0xe6fbf4,
        shade: 0x9c9ec2, lit: 0xfffef0, bright: 0xffffff, level: 1 },
      dusk: { top: 0x875593, mid: 0xc9715f, low: 0xffa329, sun: 0xffe08a, cloud: 0xffc79a, far: 0x994966, deep: 0x5b4a78, water: 0x8a6a94, glint: 0xffd9a0,
        shade: 0x8a7fa6, lit: 0xffdcb4, bright: 0xffecc8, level: 0.97 },
      night: { top: 0x1d1b4b, mid: 0x3b3478, low: 0x6f5aa0, sun: 0xfff2c4, cloud: 0x5b5296, far: 0x403a7c, deep: 0x1f2a63, water: 0x35509a, glint: 0xa9c4f0,
        shade: 0x44457f, lit: 0x7d82c0, bright: 0x9ba2d8, level: 0.8 },
      grey: { top: 0x93b8c8, mid: 0xc0d2d2, low: 0xeee9da, sun: 0xfff6d8, cloud: 0xf2f4ee, far: 0x9dbab4, deep: 0x5d9db0, water: 0x8dc0c6, glint: 0xf2fbf6,
        shade: 0xa6abc4, lit: 0xf0efe6, bright: 0xfaf8f0, level: 0.97 },
    },
    ground: { grass: 0x9ccc4e, grass2: 0xb9d65a, rough: 0xd6c45a, forest: 0x4f9a58, conifer: 0x1f8a6a, green: 0x71ba55, red: 0xe44f34, gold: 0xfaa02d },
    road: { asphalt: 0x826f83, gravel: 0xe2bd95, white: 0xfff8e6, yellow: 0xffd23c },
    palette: [0xc9203a, 0xe44f34, 0xfaa92d, 0xfff3dc, 0x6fdcb4, 0x15695f, 0x2b2140, 0x8a5638, 0xf58aa6, 0x59b4d8],
    snap: 0.65, grain: 0, soft: 0.5, colour: 1.22, layers: 0, haze: 0.9,
    sun: { size: 5, halo: 0.12, rays: 0 }, clouds: 0.8, stars: 0.8,
    waves: { lines: 0.5, spacing: 6, path: 0.35, mirror: 0.3 },
    ink: { colour: 0x2b2140, near: 0, far: 0, trees: 0, land: 1, width: 1 }, lamp: 0xffd98a,
    finish: { shade: 1, glow: 0.05, from: 1, corners: 0.1, grain: 0 },
  },
};
