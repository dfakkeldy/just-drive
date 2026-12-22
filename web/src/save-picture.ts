import { HALIFAX } from './light-study';

export interface PictureOptions {
  canvas: HTMLCanvasElement;
  /** Draw to the canvas synchronously, including any final effects. */
  render: () => void;
  hide?: readonly ({ visible: boolean } | null | undefined)[];
  /** A public place label, such as the area's name. */
  place: string;
  touch: boolean;
  /** The instant used in the Halifax filename stamp. Defaults to the current time. */
  when?: Date;
  prefix?: string;
  /** A WebGL canvas whose picture may carry alpha other than 1 (an art style keeps outline strength there): set it
   * to 1 after drawing, so the saved picture is solid. Today's look draws alpha 1 and needs nothing. */
  solid?: WebGL2RenderingContext;
  /** An image scaled to the picture, or a callback that draws over it at full resolution. */
  overlay?: CanvasImageSource | ((ctx: CanvasRenderingContext2D, width: number, height: number) => void);
}

let pictureFormat: Intl.DateTimeFormat | undefined;

function pictureName(prefix: string, place: string, when: Date): string {
  const slug = place.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
  pictureFormat ??= new Intl.DateTimeFormat('en-CA', {
    timeZone: HALIFAX, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const parts = pictureFormat.formatToParts(when);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)!.value;
  return `${prefix}-${slug || 'explore'}-${part('year')}-${part('month')}-${part('day')}-${part('hour')}${part('minute')}.png`;
}

/** Render and read one frame. Returns false when the player cancels sharing. */
export async function savePicture({
  canvas, render, hide = [], place, touch, when = new Date(), prefix = 'just-drive', overlay, solid,
}: PictureOptions): Promise<boolean> {
  const name = pictureName(prefix, place, when);
  const blob = await new Promise<Blob>((resolve, reject) => {
    // Leave objects that are already hidden alone. Restore before PNG encoding finishes.
    const shown = new Set(hide.filter((object): object is { visible: boolean } => !!object?.visible));
    for (const object of shown) object.visible = false;
    let picture = canvas;
    try {
      render();
      if (solid) solidAlpha(solid);
      if (overlay) {
        picture = document.createElement('canvas');
        picture.width = canvas.width; picture.height = canvas.height;
        const context = picture.getContext('2d');
        if (!context) throw new Error('Picture canvas unavailable');
        context.drawImage(canvas, 0, 0);
        if (typeof overlay === 'function') overlay(context, picture.width, picture.height);
        else context.drawImage(overlay, 0, 0, picture.width, picture.height);
      }
      // Read the WebGL buffer now, before the browser can clear it for the next frame.
      picture.toBlob(image => image?.size ? resolve(image) : reject(new Error('No picture to save')), 'image/png');
    } finally {
      // toBlob has taken its snapshot. Release any extra pixels even if drawing or encoding fails.
      if (picture !== canvas) picture.width = picture.height = 0;
      for (const object of shown) object.visible = true;
    }
  });
  if (touch && navigator.share && navigator.canShare) {
    const files = [new File([blob], name, { type: 'image/png' })];
    try {
      if (navigator.canShare({ files })) { await navigator.share({ files }); return true; }
    } catch (error) {
      if ((error as { name?: unknown } | null)?.name === 'AbortError') return false;
      // Sharing can be denied if user activation expires while the PNG encodes.
    }
  }
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name, hidden: true });
  try { document.body.append(link); link.click(); }
  finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  return true;
}

/** Set the alpha of the drawn picture to 1 and keep its colours. The canvas has alpha (three.js asks for it), so a
 * see-through pixel would stay see-through in the file; pasting onto a solid colour instead could lose its colour,
 * because the browser keeps colours premultiplied by alpha. Only alpha is written; the GL state is put back. */
export function solidAlpha(gl: WebGL2RenderingContext): void {
  if (gl.isContextLost()) return;
  const mask = gl.getParameter(gl.COLOR_WRITEMASK) as boolean[] | null, clear = gl.getParameter(gl.COLOR_CLEAR_VALUE) as Float32Array | null;
  if (!mask || !clear) return;
  const scissor = gl.isEnabled(gl.SCISSOR_TEST), discard = gl.isEnabled(gl.RASTERIZER_DISCARD);
  const target = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.RASTERIZER_DISCARD);   // it would make clear() do nothing
  gl.colorMask(false, false, false, true);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.colorMask(mask[0], mask[1], mask[2], mask[3]);
  gl.clearColor(clear[0], clear[1], clear[2], clear[3]);
  if (scissor) gl.enable(gl.SCISSOR_TEST);
  if (discard) gl.enable(gl.RASTERIZER_DISCARD);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
}
