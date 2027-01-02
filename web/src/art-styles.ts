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
  /** Style accents default to off. Snow keeps its original paint unless a colour is given. */
  etchedSky?: boolean; taperedWaves?: boolean; rimOnly?: boolean;
  fieldRelief?: boolean; snow?: number;
  /** Window light, traffic lamps and reflective lane and bridge paint. */
  reflectors?: boolean;
  /** Modelling dough. Every surface is exactly one of these paints, never a mix of two; light and shade do the rest.
   * Roads, strips and sheets of ground get rounded edges. Needs `clay`, whose colours must come from this list. */
  tubs?: readonly number[];
  /** A printed map (art-map.ts). `ground.grass` is the paper at the sea's height; open land turns to `mid` and `high` as
   * it climbs, and `wood` is laid over it. Roads have a casing. The lines and windows have their own night colours. */
  map?: { mid: number; high: number; wood: number; sand: number; rock: number; lot: number; yard: number;
    contour: number; grid: number; blue: number; casing: number; white: number; highway: number; local: number;
    wall: number; roof: number; glass: number; church: number;
    /** The heights written on the land (topo-labels.ts), and the pale edge around a figure. */
    figure: number; halo: number;
    night: { contour: number; grid: number; window: number; casing: number; figure: number; halo: number } };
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

const FILM_STYLES = {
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
    ink: { colour: 0x091929, near: 0.98, far: 0, trees: 0, land: 0, width: 1.6 }, lamp: 0xffda86,
    finish: { shade: 0, glow: 0.04, from: 1, corners: 0.08, grain: 0 },
  },
  // The Tide in the Mine: dark green water, warm low sky, thin bright lines, light that glows.
  tide: {
    print: null,
    clay: null,
    etchedSky: true, taperedWaves: true, rimOnly: true, fieldRelief: true, snow: 0xcddbe3, reflectors: true,
    air: {
      day: { top: 0x10394b, mid: 0x326274, low: 0xffcf94, sun: 0xffebbf, cloud: 0xffe1af, far: 0x213e4f, deep: 0x041a2b, water: 0x118980, glint: 0x93fbd9,
        shade: 0x28495b, lit: 0xf5e3c8, bright: 0xffe5af, level: 0.92 },
      dusk: { top: 0x1a2d49, mid: 0xb76c5c, low: 0xffcc82, sun: 0xffebbf, cloud: 0xffca91, far: 0x352c40, deep: 0x091829, water: 0x544354, glint: 0xffcf91,
        shade: 0x2b2d45, lit: 0xffae6b, bright: 0xffda99, level: 0.49 },
      night: { top: 0x030c15, mid: 0x062132, low: 0x0e4052, sun: 0xffebbf, cloud: 0x286776, far: 0x061928, deep: 0x020e18, water: 0x084047, glint: 0x55e0b4,
        shade: 0x173449, lit: 0x294b62, bright: 0x52928f, level: 0.68 },
      grey: { top: 0x3c5460, mid: 0x6c828a, low: 0xa8bdb9, sun: 0xffebbf, cloud: 0xc6d4d1, far: 0x49606b, deep: 0x071e30, water: 0x256764, glint: 0x99dccc,
        shade: 0x344d5c, lit: 0xc0d0d4, bright: 0xe4e7e8, level: 0.72 },
    },
    ground: { grass: 0x123539, grass2: 0x3b6554, rough: 0x36554a, forest: 0x112b37, conifer: 0x0e2d38, green: 0x254f47, red: 0x93412e, gold: 0xab693b },
    road: { asphalt: 0x304159, gravel: 0xaa906a, white: 0xfff6da, yellow: 0xffc050 },
    palette: [0xb84436, 0xbf6244, 0xffba5d, 0xffebbf, 0x179983, 0x056570, 0x062132, 0x233956, 0x507083],
    snap: 0.24, grain: 0.32, soft: 0.24, colour: 1.08, layers: 0, haze: 4.8,
    sun: { size: 6.25, halo: 0.20, rays: 0.053 }, clouds: 0.10, stars: 0.52,
    waves: { lines: 0.35, spacing: 9, path: 0.88, mirror: 0.16 },
    ink: { colour: 0x93fbd9, near: 0.31, far: 0.03, trees: 0.19, land: 1, width: 1 }, lamp: 0xffb45c,
    finish: { shade: 0.46, glow: 0.32, from: 0.80, corners: 0.32, grain: 0.022 },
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
} satisfies Record<string, ArtStyle>;

/** The sixteen tubs of dough: every paint in the Play-Doh look. */
export const TUBS = { black: 0x1b1922, white: 0xffffff, yellow: 0xffd500, orange: 0xff7a00, red: 0xf2142d, pink: 0xff4fa8, purple: 0x7d2ff0, blue: 0x0b55ff,
  sky: 0x22b8ff, teal: 0x00c8b0, lime: 0x93e000, green: 0x14b83a, pine: 0x007d4c, brown: 0x93491a, sand: 0xffb35a, plum: 0xb1006f } as const;
/** The same paint with less light on it: for the sky and the water at dusk and at night. */
const dim = (paint: number, light: number): number =>
  [16, 8, 0].reduce((sum, at) => sum | Math.round((paint >> at & 255) * light) << at, 0);

export const STYLES: Record<ArtStyleId, ArtStyle> = {
  ...FILM_STYLES,
  // The sister game LS5's look: Toy village's round light, clouds and waves in bold colours and clear air.
  // The day air, the palette and the other ground and road colours are LS5's. LS5 has one time of day per look, so the
  // dusk, night and grey air were made here. Three more values are this game's own: warm gravel, which stands apart from
  // pavement; brighter gold, for October leaves; and a light haze, because the land here goes on for kilometres.
  vivid: {
    ...FILM_STYLES.village,
    air: {
      day: { top: 0x205ee2, mid: 0x239fff, low: 0x89ddff, sun: 0xffcf19, cloud: 0xffffff, far: 0x484ea6, deep: 0x0760b9, water: 0x09a8c4, glint: 0xbcfff8,
        shade: 0x8c959f, lit: 0xfffef8, bright: 0xfff9da, level: 1.06 },
      dusk: { top: 0x4b3bb0, mid: 0xff6f61, low: 0xffc13d, sun: 0xfff0a0, cloud: 0xffc9a3, far: 0x8a4fa0, deep: 0x4a3fb5, water: 0xff8a76, glint: 0xffe79a,
        shade: 0x7a5fb0, lit: 0xffdcae, bright: 0xffe9b8, level: 1.04 },
      night: { top: 0x0a1670, mid: 0x1746a8, low: 0x3c8fd0, sun: 0xfff2c4, cloud: 0x3566b8, far: 0x1d3f8c, deep: 0x0b3a86, water: 0x1484b4, glint: 0x8ff0ff,
        shade: 0x33509a, lit: 0x6f9cf0, bright: 0x9dceff, level: 0.68 },
      grey: { top: 0x6a90bd, mid: 0x98b9d8, low: 0xd9e9f2, sun: 0xfff6d8, cloud: 0xeef5fa, far: 0x7c93b8, deep: 0x1d7fae, water: 0x4db3c9, glint: 0xeafcff,
        shade: 0xa4b6d2, lit: 0xe8f0fb, bright: 0xf7faff, level: 0.80 },
    },
    ground: { grass: 0x16b762, grass2: 0x85d03b, rough: 0x7bca2b, forest: 0x0b8469, conifer: 0x064e55, green: 0x27a549, red: 0xe83d26, gold: 0xffa01f },
    road: { asphalt: 0x505476, gravel: 0xe0a566, white: 0xfffefa, yellow: 0xffcd12 },
    // A stronger saturation boost before matching would pull orange signs toward red.
    palette: [0xe7003d, 0xff7200, 0xffc606, 0x9c4634, 0xfff9ed, 0x00b881, 0x008ddd, 0x4150c2, 0x8a26d9, 0xd92881, 0x10213d],
    snap: 0.45, colour: 1.05, haze: 1.2,
    sun: { ...FILM_STYLES.village.sun, halo: 0 },
    finish: { shade: 1, glow: 0, from: 1, corners: 0, grain: 0 },
  },
  // Modelling dough: sixteen bright paints, rolled flat and laid on top of each other. A road is a black sheet with
  // yellow and white strips on it. The sky is three sheets, and each sheet of ground has a rounded edge.
  playdoh: {
    ...FILM_STYLES.village,
    tubs: Object.values(TUBS),
    clay: { melon: TUBS.red, lemon: TUBS.yellow, cream: TUBS.white, mint: TUBS.teal, rose: TUBS.pink, sky: TUBS.sky,
      berry: TUBS.purple, glass: TUBS.blue, bark: TUBS.brown, snow: TUBS.white, winterGravel: TUBS.sand },
    air: {
      day: { top: TUBS.blue, mid: TUBS.sky, low: TUBS.white, sun: TUBS.yellow, cloud: TUBS.white, far: TUBS.purple, deep: TUBS.blue, water: TUBS.sky, glint: TUBS.white,
        shade: 0xa49cc4, lit: 0xfffefa, bright: 0xffffff, level: 1.03 },
      dusk: { top: TUBS.purple, mid: TUBS.pink, low: TUBS.orange, sun: TUBS.yellow, cloud: TUBS.white, far: TUBS.plum, deep: dim(TUBS.purple, 0.8), water: TUBS.pink, glint: TUBS.yellow,
        shade: 0x9a74b8, lit: 0xffe0b4, bright: 0xffebc4, level: 1 },
      night: { top: dim(TUBS.purple, 0.3), mid: dim(TUBS.blue, 0.42), low: dim(TUBS.blue, 0.66), sun: TUBS.white, cloud: dim(TUBS.sky, 0.55), far: dim(TUBS.purple, 0.46), deep: dim(TUBS.blue, 0.3), water: dim(TUBS.blue, 0.5), glint: dim(TUBS.sky, 0.8),
        shade: 0x3c5196, lit: 0x779ce8, bright: 0x9dceff, level: 0.72 },
      grey: { top: dim(TUBS.sky, 0.72), mid: dim(TUBS.sky, 0.84), low: TUBS.white, sun: TUBS.white, cloud: TUBS.white, far: TUBS.purple, deep: dim(TUBS.blue, 0.8), water: dim(TUBS.sky, 0.85), glint: TUBS.white,
        shade: 0xaeb4d2, lit: 0xeef2fb, bright: 0xf7faff, level: 0.86 },
    },
    ground: { grass: TUBS.lime, grass2: TUBS.green, rough: TUBS.lime, forest: TUBS.green, conifer: TUBS.pine, green: TUBS.green, red: TUBS.red, gold: TUBS.orange },
    road: { asphalt: TUBS.black, gravel: TUBS.sand, white: TUBS.white, yellow: TUBS.yellow },
    palette: Object.values(TUBS),
    snap: 1, colour: 1, haze: 0.9, lamp: TUBS.yellow,
    sun: { size: 6, halo: 0, rays: 0 }, waves: { lines: 0.9, spacing: 12, path: 0, mirror: 0 },
    finish: { shade: 1, glow: 0, from: 1, corners: 0, grain: 0 },
  },
  // A survey map you can drive on: no trees, contour lines, layer tints, a kilometre grid and roads with a casing. At
  // night the paper is dark and the lines glow.
  topo: {
    print: null, clay: null,
    map: { mid: 0xf7eabf, high: 0xe3bd86, wood: 0xc9e3b4, sand: 0xf9ecbe, rock: 0xb9aa9c, lot: 0xcfcdcb, yard: 0xe9e4d8,
      contour: 0xa5642f, grid: 0x3f78b0, blue: 0x2c83c4, casing: 0x4b3f3c, white: 0xffffff, highway: 0xf59d76, local: 0xffd45e,
      wall: 0xfff8ea, roof: 0x4a4d5a, glass: 0x8fc1dd, church: 0x2f3340, figure: 0x7d4013, halo: 0xfdf8e6,
      night: { contour: 0x4fb9c9, grid: 0x2f6fa8, window: 0xffdf8f, casing: 0x8fa9c4, figure: 0x9fe8f0, halo: 0x0c1c2e } },
    air: {
      day: { top: 0x8cc4e6, mid: 0xc4e2ef, low: 0xfbf7ea, sun: 0xfff3c4, cloud: 0xffffff, far: 0xb4cad6, deep: 0xa4d3ee, water: 0xbfe2f4, glint: 0xffffff,
        shade: 0xaab6d2, lit: 0xfffefa, bright: 0xffffff, level: 1 },
      dusk: { top: 0x6f78a8, mid: 0xe0a694, low: 0xffdba6, sun: 0xfff0c0, cloud: 0xffe2c0, far: 0xb698a8, deep: 0x8a9cc4, water: 0xc9b3c4, glint: 0xffe9c0,
        shade: 0x8d82ab, lit: 0xffe3c2, bright: 0xfff0d2, level: 0.96 },
      night: { top: 0x050b18, mid: 0x0b1a30, low: 0x14304e, sun: 0xe9f3ff, cloud: 0x1f3b5a, far: 0x10243c, deep: 0x06111f, water: 0x0a1a2d, glint: 0x4fb9c9,
        shade: 0x16263e, lit: 0x2a4464, bright: 0x35557a, level: 0.8 },
      grey: { top: 0xb9c6ce, mid: 0xd6dee0, low: 0xf3f2eb, sun: 0xfffbe8, cloud: 0xf2f4f2, far: 0xb8c5cb, deep: 0xa6c6d8, water: 0xbdd6e2, glint: 0xffffff,
        shade: 0xbcc4d2, lit: 0xf3f4f2, bright: 0xfafaf7, level: 0.97 },
    },
    ground: { grass: 0xeff3da, grass2: 0xeff3da, rough: 0xeff3da, forest: 0xc2d9a8, conifer: 0x8fb58a, green: 0xa9cf94, red: 0xd9673f, gold: 0xf0b64f },
    road: { asphalt: 0xffd45e, gravel: 0xffffff, white: 0xffffff, yellow: 0x4b3f3c },
    palette: [0xfff8ea, 0xffffff, 0x4b3f3c, 0xf0744f, 0xffd45e, 0x2c83c4, 0x8fb58a, 0x4a4d5a, 0xd33c34],
    snap: 0.55, grain: 0, soft: 0.5, colour: 1.05, layers: 0, haze: 1.6,
    sun: { size: 4, halo: 0.25, rays: 0 }, clouds: 0, stars: 0.5,
    waves: { lines: 0, spacing: 12, path: 0, mirror: 0 },
    ink: { colour: 0x4b3f3c, near: 0.75, far: 0.30, trees: 0, land: 0.5, width: 1 }, lamp: 0xffe2a0,
    finish: { shade: 0.55, glow: 0, from: 1, corners: 0, grain: 0 },
  },
};
