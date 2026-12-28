import * as THREE from 'three';
import { seeded } from '../yard-kit';

// A pair of distinct silhouettes per species. Each fork carries shaded leaf clusters,
// with small sunlit sprays breaking the edge. Draw once, then share across all tiles.
function foliage(c: CanvasRenderingContext2D, conifer: boolean) {
  const rand = seeded(conifer ? 79 : 48);
  function twig(x: number, y: number, u: number, v: number, width: number) {
    c.lineWidth = width;
    c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke();
  }
  function spray(x: number, y: number, r: number, shade: number) {
    for (let i = 0; i < 19; i++) {
      const angle = rand() * Math.PI * 2, d = Math.sqrt(rand());
      const dx = Math.cos(angle) * d, dy = Math.sin(angle) * d;
      const light = Math.round(shade * (.88 + rand() * .38 - .27 * dy - .14 * dx));
      c.fillStyle = 'rgb(' + light + ',' + light + ',' + light + ')';
      const scale = r * (.08 + .16 * rand());
      const u = x + r * dx, v = y + r * dy * (conifer ? .45 : .72);
      c.fillRect(u, v, scale, scale * .77);
      for (let j = 0; j < 5; j++) {
        c.fillRect(u + scale * (rand() * 2.6 - 1), v + scale * (rand() * 1.9 - .7), 1.3 + rand() * 3, 2.2);
      }
    }
  }
  for (let face = 0; face < 2; face++) {
    const lean = (rand() - .5) * 32;
    c.save(); c.translate(face * 512, 0);
    c.beginPath(); c.rect(1, 1, 510, 510); c.clip();
    c.strokeStyle = '#403e37'; c.lineCap = 'round';
    twig(256, 511, 256 + lean * .35, 337, conifer ? 13 : 10);
    twig(254, 511, 253 + lean * .35, 337, 3);
    twig(256 + lean * .35, 337, 256 + lean, 57, 6);
    if (conifer) {
      for (let i = 0; i < 90; i++) {
        const t = 1 - i / 90, side = i % 2 ? -1 : 1;
        const x = 256 + lean * (1 - t), y = 12 + t * 365;
        const reach = (14 + t * 203) * (.48 + rand() * .52) * side;
        const droop = (rand() * 60 + 16) * t;
        twig(x, y, x + reach, y + droop, 2.5);
        for (let b = 0; b <= 8; b++) {
          const u = b / 8;
          spray(x + reach * u, y + droop * u - u ** 5 * 14 * t, (8 + t * 32) * (1 - .56 * u),
            (75 + 68 * u + 26 * (1 - t)) * (.72 + rand() * .63));
        }
      }
    } else {
      for (let i = 0; i < 32; i++) {
        const angle = i * 2.4, radius = .32 + .64 * rand();
        const x = 256 + lean + Math.cos(angle) * 189 * radius;
        const y = 193 + Math.sin(angle) * 146 * radius;
        const mx = 256 + (x - 256) * .47, my = 246 + (y - 193) * .6;
        twig(256 + lean * .35, 335 + rand() * 50, mx, my, 2 + rand() * 5);
        twig(mx, my, x, y, 2.4);
        for (let j = 0; j < 15; j++) {
          const a = rand() * Math.PI * 2, d = Math.sqrt(rand());
          const u = Math.cos(a) * 47 * d, v = Math.sin(a) * 37 * d;
          spray(x + u, y + v, 8 + rand() * 16, 167 - .24 * y - .84 * v + rand() * 63);
        }
      }
    }
    c.restore();
  }
}

// Use one sheet for both species. A phone keeps two branch layers from
// the start. A third layer fades in close to the camera on full detail.
function layers(conifer: boolean, count: number, shrub = false) {
  const geometry = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [];
  for (let i = 0; i < count; i++) {
    // The two main silhouettes keep their angle through a detail change.
    const a = i === 2 ? Math.PI / 4 : Math.PI * i / 2;
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) {
      const r = (u * 2 - 1) * 1.12;
      pos.push(Math.cos(a) * r, v, Math.sin(a) * r);
      // Start shrubs at the crown. Their instance height and pivot are also used by vehicle contact.
      const t = shrub ? .31 + .69 * v : v;
      uv.push((u + i % 2) * .5, (t + (conifer ? 0 : 1)) * .5);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // Each layer uses the tree's full instance tint. Keep the same attribute
  // for seasonal shading and reflections as the solid crowns.
  geometry.setAttribute('leafTint', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1));
  geometry.computeVertexNormals();
  return geometry;
}

export function autumnTrees(low: boolean, sun: THREE.Color, sky: THREE.Color, summer = false, shrubs = false) {
  const canvas = document.createElement('canvas');
  const size = low ? 256 : 512;
  canvas.width = canvas.height = size * 2;
  const c = canvas.getContext('2d')!;
  c.scale(size / 512, size / 512);
  foliage(c, false);
  c.translate(0, 512);
  foliage(c, true);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map, alphaTest: .39, side: THREE.DoubleSide });
  const shapes = (count: number) => {
    const list = [layers(false, count), layers(true, count)];
    if (shrubs) list.push(layers(false, count, true));
    return list;
  };
  const colours = summer
    ? [0x62824d, 0x799541, 0x65874a, 0x54804c, 0x71834e, 0x5e753c, 0x81984f, 0x648558]
    : [0xc55024, 0xdb8631, 0xac7e38, 0xbe4224, 0x98382b, 0xcd8e3a, 0x8f8731, 0x788949];
  return {
    material,
    // Both sides of a branch layer need the same light. A surface normal
    // would make the crossed planes obvious. Balance sky and direct light
    // against the clear October drive at 16:55 and dim the fill at night.
    updateLight() {
      const fill = Math.min(1, .45 + sun.r);
      material.color.setRGB(
        Math.min(1.1, (sky.r + .2 * sun.r) / .865) * fill,
        Math.min(1.1, (sky.g + .2 * sun.g) / .811) * fill,
        Math.min(1.1, (sky.b + .2 * sun.b) / .914) * fill,
      );
    },
    shapes: shapes(2),
    near: low ? [] : shapes(3),
    species: (kind: number, planted = false) => shrubs && planted && kind === 4 ? 2 : Number(kind === 0 || kind === 3),
    paint(colour: THREE.Color, kind: number, seed: number, cone: boolean) {
      colour.setHex(kind === 0 ? 0x648564 : kind === 2 ? colours[(seed * 3 + 1) % 8] :
        kind === 3 ? (summer ? 0x759353 : 0xb99a33) : kind === 4 ? (summer ? 0x77964a : 0x8c9041) : colours[seed % colours.length]);
      colour.multiplyScalar((.85 + ((seed * 47) % 61) * .01) * (cone ? 1.04 : 1.31));
    },
  };
}
