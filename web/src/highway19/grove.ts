import * as THREE from 'three';
import type { Trees } from '../trees';
import { sequence } from './stretch';

// A pair of distinct silhouettes per species. Each fork carries shaded leaf clusters,
// with small sunlit sprays breaking the edge. Draw once, then share across all tiles.
function foliage(conifer: boolean, low: boolean) {
  const canvas = document.createElement('canvas');
  const size = low ? 256 : 512;
  canvas.width = size * 2; canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.scale(size / 512, size / 512);
  const rand = sequence(conifer ? 79 : 48);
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
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, alphaTest: .39, side: THREE.DoubleSide });
}

// Use the original surveyed roots and heights after all driveway, sidewalk and building exclusions.
// Crossed branch layers keep depth around a bend. Farther hills retain the game's usual trees.
export function villageGrove(low: boolean, inside: (x: number, z: number, width: number) => boolean): NonNullable<Trees['grove']> {
  const geometry = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [];
  const count = low ? 2 : 3;
  for (let i = 0; i < count; i++) {
    const a = Math.PI * i / count;
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) {
      const r = (u * 2 - 1) * 1.12;
      pos.push(Math.cos(a) * r, v, Math.sin(a) * r);
      uv.push((u + i % 2) * .5, v);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const materials = [foliage(false, low), foliage(true, low)];
  // On Phone, replace whole tiles in the view from the road. Mixing two trees
  // with twenty standard batches in every tile would add calls in landscape.
  const radius = low ? 640 : 305;
  const up = new THREE.Vector3(0, 1, 0);
  const colours = [0xc55024, 0xdb8631, 0xac7e38, 0xbe4224, 0x98382b, 0xcd8e3a, 0x8f8731, 0x788949];
  return (left, top) => {
    if (!inside(left + 128, top + 128, radius + (low ? 0 : 182))) return null;
    const batches: { matrix: THREE.Matrix4; colour: THREE.Color }[][] = [[], []];
    return {
      add(x, y, z, h, r, kind, seed) {
        if (!low && (h < .8 || !inside(x, z, radius))) return false;
        const cone = kind === 0 || kind === 3;
        const width = Math.max(.55, Math.min(r, cone ? h * .19 + .42 : h * .36 + .6));
        const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, y - .2, z),
          new THREE.Quaternion().setFromAxisAngle(up, seed * 2.4), new THREE.Vector3(width, h, width));
        const colour = new THREE.Color(kind === 0 ? 0x648564 : kind === 2 ? colours[(seed * 3 + 1) % 8] :
          kind === 3 ? 0xb99a33 : kind === 4 ? 0x8c9041 : colours[seed % colours.length]);
        colour.multiplyScalar((.85 + ((seed * 47) % 61) * .01) * (cone ? 1.04 : 1.31));
        batches[Number(cone)].push({ matrix, colour });
        return true;
      },
      meshes() {
        const list = [];
        for (const [i, batch] of batches.entries()) if (batch.length) {
          const mesh = new THREE.InstancedMesh(geometry, materials[i], batch.length);
          mesh.name = i ? 'Highway 19 spruce' : 'Highway 19 hardwoods';
          mesh.userData.shadowSet = true;
          mesh.castShadow = !low;
          batch.forEach(({ matrix, colour }, j) => { mesh.setMatrixAt(j, matrix); mesh.setColorAt(j, colour); });
          list.push(mesh);
        }
        return list;
      },
    };
  };
}
