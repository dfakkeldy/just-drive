import * as THREE from 'three';
import { areaSignLabel } from './area-crossings-rules';

const BOARD_WIDTH = 7.4;
const BOARD_HEIGHT_JUST = 3.2;
const BOARD_HEIGHT_MAIL = 3.6;
const CLEARANCE = 4.6;
const POST_FOOT_DEPTH = 3.2;
const POST_SIZE = 0.26;
const BEAM_SIZE = 0.2;

/** Merge a small list of axis-aligned boxes into one BufferGeometry (1 draw call for the gantry frame). */
function mergeBoxes(boxes: readonly { w: number; h: number; d: number; x: number; y: number; z: number }[]): THREE.BufferGeometry {
  const parts = boxes.map((b) => {
    const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
    geo.translate(b.x, b.y, b.z);
    return geo;
  });
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of parts) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index!.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint16Array(totalIdx);
  let vOff = 0;
  let iOff = 0;
  for (const g of parts) {
    const pos = g.attributes.position.array as Float32Array;
    const norm = g.attributes.normal.array as Float32Array;
    const idx = g.index!.array;
    positions.set(pos, vOff * 3);
    normals.set(norm, vOff * 3);
    for (let i = 0; i < idx.length; i++) indices[iOff + i] = idx[i] + vOff;
    vOff += g.attributes.position.count;
    iOff += idx.length;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** Crisp highway-standard upward arrow drawn as vector geometry (independent of font glyphs). */
function drawUpArrow(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
  const halfStem = size * 0.16;
  const halfHead = size * 0.44;
  const top = cy - size * 0.5;
  const headBase = cy - size * 0.04;
  const bottom = cy + size * 0.5;
  ctx.beginPath();
  ctx.moveTo(cx, top);
  ctx.lineTo(cx + halfHead, headBase);
  ctx.lineTo(cx + halfStem, headBase);
  ctx.lineTo(cx + halfStem, bottom);
  ctx.lineTo(cx - halfStem, bottom);
  ctx.lineTo(cx - halfStem, headBase);
  ctx.lineTo(cx - halfHead, headBase);
  ctx.closePath();
  ctx.fill();
}

function fitBoldText(ctx: CanvasRenderingContext2D, text: string, startPx: number, maxWidth: number): number {
  let px = startPx;
  while (px > 32) {
    ctx.font = `900 ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) return px;
    px -= 4;
  }
  return px;
}

/**
 * Paint a Nova Scotia-style green highway guide sign texture.
 * In Just Drive mode: real place name, upward arrow, and "Drive on to continue".
 * In Mail mode: amber "ROUTE ENDS HERE" header over the green guide panel with "Continue in Just Drive".
 */
export function createCrossingSignTexture(targetAreaId: string, mailMode: boolean): THREE.CanvasTexture {
  const label = areaSignLabel(targetAreaId);
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = mailMode ? 544 : 512;
  const ctx = canvas.getContext('2d')!;
  const W = canvas.width;
  const H = canvas.height;

  // Classic Nova Scotia highway green background.
  ctx.fillStyle = '#00663d';
  ctx.fillRect(0, 0, W, H);

  if (mailMode) {
    // Top amber band: clearly marks the end of the mail route.
    ctx.fillStyle = '#e8a21a';
    ctx.fillRect(0, 0, W, 128);
    ctx.fillStyle = '#121514';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitBoldText(ctx, 'ROUTE ENDS HERE', 74, W - 80);
    ctx.fillText('ROUTE ENDS HERE', W / 2, 68);
    // White divider between amber header and green guide body.
    ctx.fillStyle = '#f5f7f2';
    ctx.fillRect(16, 128, W - 32, 12);
  }

  // Crisp white rounded outer highway border.
  ctx.strokeStyle = '#f5f7f2';
  ctx.lineWidth = 20;
  roundRectPath(ctx, 16, 16, W - 32, H - 32, 26);
  ctx.stroke();

  const bodyTop = mailMode ? 142 : 26;
  const bodyBottom = H - 26;
  const bodyH = bodyBottom - bodyTop;
  const maxTextW = W - 96;

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lines = label.signLines;
  if (lines.length === 1) {
    fitBoldText(ctx, lines[0], mailMode ? 140 : 162, maxTextW);
    ctx.fillText(lines[0], W / 2, bodyTop + bodyH * 0.27);
  } else {
    const px = Math.min(...lines.map((line) => fitBoldText(ctx, line, mailMode ? 94 : 108, maxTextW)));
    ctx.font = `900 ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    const gap = px * 1.04;
    const midY = bodyTop + bodyH * 0.27;
    ctx.fillText(lines[0], W / 2, midY - gap * 0.5);
    ctx.fillText(lines[1], W / 2, midY + gap * 0.5);
  }

  // Large white forward arrow centred between place name and bottom line.
  drawUpArrow(ctx, W / 2, bodyTop + bodyH * 0.60, mailMode ? 96 : 114);

  const subtitle = mailMode ? 'Continue in Just Drive' : 'Drive on to continue';
  fitBoldText(ctx, subtitle, mailMode ? 68 : 74, maxTextW);
  ctx.fillText(subtitle, W / 2, bodyTop + bodyH * 0.85);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export class CrossingSignFactory {
  private readonly frameMaterial = new THREE.MeshLambertMaterial({ color: 0x6b747a });
  private readonly faceMaterials = new Map<string, THREE.MeshLambertMaterial>();

  private faceMaterial(targetAreaId: string, mailMode: boolean): THREE.MeshLambertMaterial {
    const key = `${targetAreaId}|${mailMode ? 1 : 0}`;
    let mat = this.faceMaterials.get(key);
    if (!mat) {
      const tex = createCrossingSignTexture(targetAreaId, mailMode);
      // Retroreflective highway sheeting stays vivid and crisp even when backlit or at night.
      mat = new THREE.MeshLambertMaterial({
        map: tex,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: 0.30,
      });
      this.faceMaterials.set(key, mat);
    }
    return mat;
  }

  /**
   * Build one overhead Nova Scotia highway guide sign spanning across the road shoulders.
   * Local -z faces approaching traffic (matching Edge's rotation convention: node.rotation.y = Math.PI - heading).
   * Total cost: 2 draw calls (1 steel gantry + 1 sign face) and ~62 triangles.
   */
  build(targetAreaId: string, roadHalfWidth: number, mailMode: boolean): THREE.Group {
    const boardH = mailMode ? BOARD_HEIGHT_MAIL : BOARD_HEIGHT_JUST;
    const halfSpan = Math.max(4.4, roadHalfWidth + 1.35);
    const postTop = CLEARANCE + boardH - 0.15;
    const postH = postTop + POST_FOOT_DEPTH;
    const postY = (postTop - POST_FOOT_DEPTH) * 0.5;
    const boardCenterY = CLEARANCE + boardH * 0.5;
    const beamSpan = halfSpan * 2;

    const frameGeo = mergeBoxes([
      // Left and right galvanized shoulder columns rooted well below road grade.
      { w: POST_SIZE, h: postH, d: POST_SIZE, x: -halfSpan, y: postY, z: 0.18 },
      { w: POST_SIZE, h: postH, d: POST_SIZE, x: halfSpan, y: postY, z: 0.18 },
      // Two horizontal overhead truss chords connecting the columns behind the sign.
      { w: beamSpan, h: BEAM_SIZE, d: BEAM_SIZE, x: 0, y: CLEARANCE + 0.45, z: 0.18 },
      { w: beamSpan, h: BEAM_SIZE, d: BEAM_SIZE, x: 0, y: CLEARANCE + boardH - 0.45, z: 0.18 },
      // Solid galvanized backing plate behind the sign face.
      { w: BOARD_WIDTH + 0.12, h: boardH + 0.12, d: 0.08, x: 0, y: boardCenterY, z: 0.04 },
    ]);

    const frame = new THREE.Mesh(frameGeo, this.frameMaterial);
    frame.name = `crossing-gantry-${targetAreaId}`;

    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD_WIDTH, boardH),
      this.faceMaterial(targetAreaId, mailMode),
    );
    face.name = `crossing-sign-${targetAreaId}`;
    face.position.set(0, boardCenterY, -0.01);
    face.rotation.y = Math.PI; // front face looks along local -z toward approaching driver

    const node = new THREE.Group();
    node.name = `area-crossing-${targetAreaId}`;
    node.add(frame, face);
    return node;
  }
}
