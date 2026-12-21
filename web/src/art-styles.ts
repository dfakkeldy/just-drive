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
  /** Paints for the rounded clay look. Null keeps the flat inks. */
  clay: { melon: number; lemon: number; cream: number; mint: number; rose: number; sky: number;
    berry: number; glass: number; bark: number; snow: number; winterGravel: number } | null;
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
    clay: null,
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
    clay: null,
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
    clay: { melon: 0xed3d49, lemon: 0xffca36, cream: 0xfff1cc, mint: 0x72d5ac, rose: 0xff8ba1, sky: 0x8cdbea,
      berry: 0xbe2150, glass: 0x326394, bark: 0x90503f, snow: 0x98bee6, winterGravel: 0xa69d9d },
    air: {
      day: { top: 0x47c8ef, mid: 0x78d9ef, low: 0xfff1c9, sun: 0xffdc51, cloud: 0xfff1cc, far: 0xa4cdbb, deep: 0x35b6d6, water: 0x78d5df, glint: 0xcdffeb,
        shade: 0x8689b3, lit: 0xfffef2, bright: 0xfffbe7, level: 1 },
      dusk: { top: 0x875593, mid: 0xe57666, low: 0xffaa34, sun: 0xffe08a, cloud: 0xffd7a0, far: 0xcf7976, deep: 0x5866a3, water: 0x9975a0, glint: 0xffdf86,
        shade: 0x825586, lit: 0xffd4a5, bright: 0xffe3ae, level: 0.97 },
      night: { top: 0x0b1746, mid: 0x1c417a, low: 0x558baf, sun: 0xfff2c4, cloud: 0x36649a, far: 0x224a76, deep: 0x14406b, water: 0x28859c, glint: 0x99dded,
        shade: 0x354f85, lit: 0x759edc, bright: 0x9dceff, level: 0.65 },
      grey: { top: 0x8197ad, mid: 0xa9bbcc, low: 0xe0e5e7, sun: 0xfff6d8, cloud: 0xe7edf0, far: 0x9fb0bf, deep: 0x3b95b1, water: 0x81bdcd, glint: 0xf2fbf6,
        shade: 0xb2c1d7, lit: 0xe2ebf7, bright: 0xf3f7ff, level: 0.70 },
    },
    ground: { grass: 0x9cc854, grass2: 0xb4ce5a, rough: 0xbac760, forest: 0x34896b, conifer: 0x105b62, green: 0x71ba55, red: 0xe44f34, gold: 0xfaa02d },
    road: { asphalt: 0x806c80, gravel: 0xe2b892, white: 0xfffbe5, yellow: 0xffda46 },
    palette: [0xbe2150, 0xe43f27, 0xffaf24, 0xfff1cc, 0x72d5ac, 0x105b62, 0x292043, 0x90503f, 0xff8ba1, 0x326394],
    snap: 0.55, grain: 0, soft: 0.65, colour: 1.18, layers: 0, haze: 4.5,
    sun: { size: 6, halo: 0.09, rays: 0 }, clouds: 1, stars: 0.95,
    waves: { lines: 0.73, spacing: 11, path: 0.25, mirror: 0.10 },
    ink: { colour: 0x292043, near: 0, far: 0, trees: 0, land: 1, width: 1 }, lamp: 0xffd275,
    finish: { shade: 1, glow: 0.08, from: 0.94, corners: 0.055, grain: 0 },
  },
};
