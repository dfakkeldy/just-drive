// Swaps each matched game camera still on the public Just Drive front page to its winter picture
// when Open-Meteo's live weather reading for that camera's area reports snow on the ground.
// Never reads 511 camera pixels, never polls 511 and never stores 511 images.
import { fetchLiveWeather, hasSnowOnGround, type FetchLiveWeatherOptions } from './live-weather';

export interface HomeCameraSeasonOptions {
  fetchImpl?: typeof fetch;
  storage?: FetchLiveWeatherOptions['storage'];
  nowMs?: number;
  timeoutMs?: number;
  forceRefresh?: boolean;
}

interface SeasonImageLike {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  dataset?: Record<string, string | undefined>;
}

interface SeasonDocumentLike {
  querySelectorAll(selector: string): Iterable<SeasonImageLike>;
}

/** Update every `.camGame[data-area][data-autumn-src][data-winter-src]` image from Open-Meteo snow depth. */
export async function applyHomeCameraSeason(
  doc: SeasonDocumentLike,
  options: HomeCameraSeasonOptions = {},
): Promise<void> {
  const images = [...doc.querySelectorAll('img.camGame[data-area][data-autumn-src][data-winter-src]')];
  if (images.length === 0) return;

  const byArea = new Map<string, SeasonImageLike[]>();
  for (const img of images) {
    const areaId = (img.getAttribute('data-area') ?? '').trim().toLowerCase();
    if (!areaId) continue;
    const list = byArea.get(areaId);
    if (list) list.push(img);
    else byArea.set(areaId, [img]);
  }

  await Promise.all([...byArea.entries()].map(async ([areaId, areaImages]) => {
    const reading = await fetchLiveWeather({
      areaId,
      fetchImpl: options.fetchImpl,
      storage: options.storage,
      nowMs: options.nowMs,
      timeoutMs: options.timeoutMs,
      forceRefresh: options.forceRefresh,
    });
    const snow = hasSnowOnGround(reading);
    for (const img of areaImages) {
      const autumnSrc = img.getAttribute('data-autumn-src');
      const winterSrc = img.getAttribute('data-winter-src');
      const target = snow ? winterSrc : autumnSrc;
      if (target && img.getAttribute('src') !== target) {
        img.setAttribute('src', target);
      }
      if (img.dataset) {
        img.dataset.season = snow ? 'winter' : 'autumn';
      } else {
        img.setAttribute('data-season', snow ? 'winter' : 'autumn');
      }
    }
  }));
}

if (
  typeof document !== 'undefined'
  && typeof window !== 'undefined'
  && !(window as { __MMM_DISABLE_HOME_CAMERA_SEASON?: boolean }).__MMM_DISABLE_HOME_CAMERA_SEASON
) {
  const run = () => { void applyHomeCameraSeason(document); };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
  } else {
    run();
  }
}
