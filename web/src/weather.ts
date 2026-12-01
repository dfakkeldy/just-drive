// The player's Atlantic clock, sky, precipitation and ground cover.
import { HALIFAX, halifaxTime, validStudyDate, type StudyPosition } from './light-study';
import { isTestVisit } from './visit';

export const DEFAULT_DATE = '2026-10-10', DEFAULT_HOUR = 16.75;
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const validTime = (time: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

let cachedAtlanticFormat: Intl.DateTimeFormat | undefined;
/** Current Atlantic (America/Halifax) date, HH:mm wall time and fractional hour. Returns null if Intl lacks zone data. */
export function atlanticNow(now = new Date()): { date: string; time: string; hour: number } | null {
  if (!Number.isFinite(+now)) return null;
  try {
    if (!cachedAtlanticFormat) {
      cachedAtlanticFormat = new Intl.DateTimeFormat('en-CA', {
        timeZone: HALIFAX, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
      });
    }
    const parts = cachedAtlanticFormat.formatToParts(now);
    const part = (name: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === name)!.value;
    const year = part('year').padStart(4, '0'), month = part('month'), day = part('day');
    const hh = part('hour'), mm = part('minute'), ss = part('second');
    const date = `${year}-${month}-${day}`, time = `${hh}:${mm}`;
    if (!validStudyDate(date) || !validTime(time)) return null;
    return { date, time, hour: +hh + +mm / 60 + +ss / 3600 };
  } catch {
    return null;
  }
}

/** An Atlantic wall-clock hour on a date, as an instant. Halifax clock changes follow the light study's tested policy.
 * Winter is AST (UTC-4) and summer is ADT (UTC-3). The fraction of a minute is kept: on the default date every hour
 * gives the instant of the old fixed UTC-3 formula exactly, so tool views with `hour=` keep their light. */
export function atlanticMoment(date: string, hour: number): Date {
  const minutes = Math.min(1439, Math.floor(hour * 60));
  const day = Date.parse(`${date}T00:00:00Z`);
  const offset = +halifaxTime(date, clock(minutes)).when - (day + minutes * 60000);
  return new Date(day + offset + hour * 3600e3);
}

export type Mood = 'clear' | 'overcast' | 'fog' | 'rain' | 'snow';
export type Season = 'date' | 'winter' | 'off';
export type Rain = 'drizzle' | 'steady' | 'downpour';
export const MOODS: readonly (readonly [Mood, string])[] = [
  ['clear', 'Clear'], ['overcast', 'Overcast'], ['fog', 'Fog / haze'], ['rain', 'Rain'], ['snow', 'Snow'],
];
export interface Weather {
  date: string;
  /** The player's HH:mm (`playerTime`), or '' when the tool control `hour` (or nothing) sets the clock. */
  time: string;
  hour: number;
  /** Exact instant captured when `live` is true (preserves the true UTC instant across autumn DST fall-back). */
  instant?: Date;
  /** A valid player date/time or live Atlantic clock is active (enables real night look when sun is below horizon). */
  chosen: boolean;
  /** Live Atlantic clock and live area weather (default for modern player visits). */
  live: boolean;
  mood: Mood;
  season: Season;
  rain: Rain;
}
export interface WeatherSettingsOptions {
  now?: Date;
  modern?: boolean;
  testVisit?: boolean;
}
/** `playerDate`, `playerTime` and `weather` are player choices. `hour` stays a tool control (visit.ts): it sets the
 * clock only when no valid `playerTime` is given. Modern player visits with no fixed date/time/weather default to the
 * live Atlantic clock and live area weather; tool/check visits, 1884, daily runs and light studies keep the fixed default. */
export function weatherSettings(params: URLSearchParams, options?: WeatherSettingsOptions): Weather {
  const modern = (options?.modern ?? true) && params.get('era') !== '1884';
  const daily = params.get('daily') === '1';
  const testVisit = options?.testVisit ?? isTestVisit(params);
  const asked = params.get('weather');
  const askedSeason = params.get('season');
  const hasExplicitClock = params.has('playerDate') || params.has('playerTime')
    || params.has('date') || params.has('time');
  const hasFixedSeason = askedSeason === 'winter' || askedSeason === 'off';
  const hasFixedChoice = hasExplicitClock || hasFixedSeason || (asked !== null && asked !== 'live');
  const explicitLive = modern && !daily && asked === 'live' && !hasExplicitClock && !hasFixedSeason;
  const wantLive = explicitLive || (modern && !daily && !testVisit && !hasFixedChoice);
  if (wantLive) {
    const moment = options?.now ?? new Date();
    const now = atlanticNow(moment);
    if (now) {
      return {
        date: now.date, time: now.time, hour: now.hour, instant: new Date(+moment), chosen: true, live: true,
        mood: 'clear', season: 'date', rain: 'steady',
      };
    }
    return {
      date: DEFAULT_DATE, time: '', hour: DEFAULT_HOUR, chosen: false, live: true,
      mood: 'clear', season: 'date', rain: 'steady',
    };
  }
  const askedDate = params.get('playerDate') ?? '', askedTime = params.get('playerTime') ?? '';
  const time = validTime(askedTime) ? askedTime : '';
  const toolHour = parseFloat(params.get('hour') ?? '');
  const hour = time ? +time.slice(0, 2) + +time.slice(3) / 60
    : Number.isFinite(toolHour) && toolHour >= 0 && toolHour < 24 ? toolHour : DEFAULT_HOUR;
  const date = validStudyDate(askedDate) ? askedDate : DEFAULT_DATE;
  const season = params.get('season'), rain = params.get('rain');
  return {
    date, time, hour, chosen: date === askedDate || !!time, live: false,
    mood: MOODS.find(([mood]) => mood === asked)?.[0] ?? 'clear',
    season: season === 'winter' || season === 'off' ? season : 'date',
    rain: rain === 'downpour' || rain === 'drizzle' ? rain : 'steady',
  };
}
export function winterCover({ date, mood, season }: Weather): boolean {
  const month = +date.slice(5, 7);
  return season === 'winter' || (season === 'date' && (mood === 'snow' || month === 12 || (month >= 1 && month <= 3)));
}
export const rainAmount = (rain: Rain): number => rain === 'drizzle' ? 0.35 : rain === 'downpour' ? 1 : 0.65;
/** The clock shown in the settings: the player's own time, or the tool hour to the nearest minute. */
export const weatherClock = (weather: Weather): string => weather.time || clock(Math.min(1439, Math.round(weather.hour * 60)));
/** The instant the sun is computed for. Live mode keeps its captured UTC instant (exact across DST fall-back).
 * Without time-zone data the game keeps its old fixed UTC-3 light. */
export function weatherMoment(weather: Weather): Date {
  if (weather.live && weather.instant && Number.isFinite(+weather.instant)) return new Date(+weather.instant);
  try { return weather.time ? halifaxTime(weather.date, weather.time).when : atlanticMoment(weather.date, weather.hour); }
  catch { return new Date(Date.UTC(2026, 9, 10, 3) + weather.hour * 3600e3); }
}

/** What a mood does to the existing light numbers. `null` (clear) leaves every value as it was. */
export interface MoodLook {
  /** Direct sun that is left. */
  sun: number;
  /** How far the sky fill moves to the haze colour (a flat, grey light). */
  flat: number;
  /** Haze density of the land and sea shaders. */
  haze: number;
  /** How much the haze takes the colour of a low sun and dims with it (0 to 1). */
  dusk: number;
  /** Sky dome: turbidity, Rayleigh and Mie coefficients, and how tightly the glow hugs the sun (clear is 0.82). */
  turbidity: number; rayleigh: number; mie: number; glow: number;
  /** Share of a night's stars that still show. */
  stars: number;
}
export const CLEAR_HAZE = 0.000032;
/** Only the land, sea and grass shaders take the haze; trees, roads and buildings do not. So the fog mood is a haze
 * a few kilometres deep, not a dense fog: denser, and far trees and houses stand in full colour on whitened ground. */
export function moodLook(mood: Mood, rain: Rain = 'steady'): MoodLook | null {
  // A pale, even cloud sheet: the glow is spread over the whole dome, and the land gets little direct sun.
  if (mood === 'overcast') return { sun: 0.22, flat: 0.8, haze: CLEAR_HAZE, dusk: 0, turbidity: 20, rayleigh: 0.4, mie: 0.05, glow: 0.3, stars: 0 };
  // A milky sky whose horizon has the colour of the haze, so far hills fade into it.
  if (mood === 'fog') return { sun: 0.6, flat: 0.5, haze: 0.0003, dusk: 1, turbidity: 10, rayleigh: 2.2, mie: 0.01, glow: 0.82, stars: 0.4 };
  if (mood === 'rain') {
    const amount = rainAmount(rain);
    return { sun: 0.55 - 0.38 * amount, flat: 0.76, haze: CLEAR_HAZE + amount * 0.00014, dusk: 0.75, turbidity: 18, rayleigh: 0.65, mie: 0.04, glow: 0.44, stars: 0 };
  }
  if (mood === 'snow') return { sun: 0.44, flat: 0.70, haze: 0.00013, dusk: 0.85, turbidity: 15, rayleigh: 0.9, mie: 0.04, glow: 0.45, stars: 0.1 };
  return null;
}

const CSS = `
#weatherSet{font:13px/1.4 var(--text)}
#weatherSet summary{cursor:pointer;font-weight:700;display:list-item}
#weatherSet form{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
#settings #weatherSet label{flex:1 1 120px;min-width:120px;margin:0}
#settings #weatherSet label.wide{flex-basis:100%}
#settings #weatherSet :is(input,select){display:block;box-sizing:border-box;min-width:0;width:100%;max-width:100%;min-height:40px;padding:5px;color:inherit;background:var(--panel-solid);border:1px solid #89afa2;border-radius:4px;font:inherit;color-scheme:dark}
#weatherSet button{flex:1 1 100%;font:700 13px var(--text);min-height:40px;padding:5px 14px;background:#20362e;border:1px solid #89afa2;border-radius:5px;color:inherit;cursor:pointer}
#weatherSet small{display:block;flex-basis:100%;font-size:11px;line-height:1.4}
#weatherSet small a{color:inherit}
#weatherSet .weatherLive{margin:0;flex-basis:100%;font-size:12px;line-height:1.4;color:#cbe4db}
#weatherSet .weatherLive[hidden],#weatherSet label[hidden]{display:none}
body.tcOn #weatherSet{max-width:none}
body.tcOn #settings #weatherSet :is(input,select){min-height:56px;font-size:16px}
`;
/** The address Apply loads uses player keys, with no tool or light-study clock beside them.
 * Selecting 'live' clears fixed clock/weather keys (and writes weather=live only if tool keys remain).
 * With a finite pose (drive around) the player's place goes along as `driveAt`, a player key. */
export function weatherAddress(href: string, date: string, time: string, mood: string, pose?: StudyPosition, season: Season = 'date', rain: Rain = 'steady'): URL {
  const url = new URL(href);
  for (const key of ['hour', 'date', 'time', 'season', 'rain']) url.searchParams.delete(key);
  if (mood === 'live') {
    for (const key of ['playerDate', 'playerTime', 'weather']) url.searchParams.delete(key);
    if (isTestVisit(url.searchParams)) url.searchParams.set('weather', 'live');
  } else {
    url.searchParams.set('playerDate', date); url.searchParams.set('playerTime', time); url.searchParams.set('weather', mood);
    if (season !== 'date') url.searchParams.set('season', season);
    if (mood === 'rain' && rain !== 'steady') url.searchParams.set('rain', rain);
  }
  if (pose && [pose.e, pose.n, pose.heading].every(Number.isFinite)) url.searchParams.set('driveAt', [pose.e, pose.n, pose.heading].join(','));
  return url;
}
const escHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
/** Menu label for live weather in the Settings weather selector. */
export function liveWeatherOptionLabel(areaName = 'Mabou'): string {
  const place = areaName.trim() || 'Mabou';
  return `Live (${place} now)`;
}
export interface WeatherUIHandle {
  setLiveStatus(text: string): void;
  setAreaName(areaName: string): void;
}
/** A closed section in the settings panel, like the light study. The panel owns opening, closing and pointer isolation. */
export function weatherUI(
  weather: Weather,
  getPosition?: () => StudyPosition,
  effects = true,
  initialLiveStatus = '',
  areaName = 'Mabou',
): WeatherUIHandle | null {
  const panel = document.getElementById('settings');
  if (!panel) return null;
  let currentAreaName = areaName.trim() || 'Mabou';
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }));
  const control = document.createElement('details'); control.id = 'weatherSet';
  control.innerHTML = `<summary>Date, time and weather</summary><form>
    <label>Weather<select aria-label="Weather"></select></label>
    <p class="weatherLive" hidden></p>
    <label>Date<input aria-label="Date, Atlantic time" type="date" min="1880-01-01" max="2200-12-31" required></label>
    <label>Time<input aria-label="Time, Atlantic time" type="time" lang="en-GB" step="60" required></label>
    <label>Season<select aria-label="Season"><option value="date">Automatic</option><option value="winter">Winter</option><option value="off">Autumn</option></select></label>
    <label class="wide" hidden>Rain intensity<select aria-label="Rain intensity"><option value="drizzle">Drizzle</option><option value="steady">Steady rain</option><option value="downpour">Downpour</option></select></label>
    <button type="submit">Apply</button><small>Atlantic time. Automatic season shows snow on the ground from December to March or when you choose Snow. Apply reloads the page.</small></form>`;
  const form = control.querySelector('form')!, day = control.querySelector<HTMLInputElement>('[type=date]')!;
  const time = control.querySelector<HTMLInputElement>('[type=time]')!;
  const select = control.querySelector<HTMLSelectElement>('[aria-label="Weather"]')!;
  const season = control.querySelector<HTMLSelectElement>('[aria-label="Season"]')!;
  const rain = control.querySelector<HTMLSelectElement>('[aria-label="Rain intensity"]')!;
  const liveNote = control.querySelector<HTMLParagraphElement>('.weatherLive')!;
  const note = control.querySelector<HTMLElement>('small')!;
  day.value = weather.date; time.value = weatherClock(weather);
  let liveOption: HTMLOptionElement | null = null;
  if (effects) {
    liveOption = Object.assign(document.createElement('option'), {
      value: 'live',
      text: liveWeatherOptionLabel(currentAreaName),
      selected: weather.live,
    });
    select.add(liveOption);
  }
  for (const [value, text] of MOODS) {
    if (!effects && (value === 'rain' || value === 'snow')) continue;
    select.add(Object.assign(document.createElement('option'), { value, text, selected: !weather.live && value === weather.mood }));
  }
  season.value = weather.season;
  rain.value = weather.rain;
  liveNote.textContent = initialLiveStatus;
  const syncFields = () => {
    const isLive = effects && select.value === 'live';
    day.closest('label')!.hidden = isLive;
    time.closest('label')!.hidden = isLive;
    day.disabled = isLive;
    time.disabled = isLive;
    season.closest('label')!.hidden = !effects || isLive;
    rain.closest('label')!.hidden = !effects || isLive || select.value !== 'rain';
    liveNote.hidden = !isLive || !liveNote.textContent;
    if (!effects) {
      note.textContent = 'Atlantic time. Apply reloads the page.';
    } else if (isLive) {
      note.innerHTML = `Live ${escHtml(currentAreaName)} weather adapted into game conditions from <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (<a href="https://open-meteo.com/en/license" target="_blank" rel="noopener">CC BY 4.0</a>) and Atlantic time. Choose another weather to set a fixed date and time. Apply reloads the page.`;
    } else {
      note.textContent = 'Atlantic time. Automatic season shows snow on the ground from December to March or when you choose Snow. Apply reloads the page.';
    }
  };
  select.addEventListener('change', syncFields);
  syncFields();
  control.addEventListener('keydown', event => event.stopPropagation());   // typing a date must not drive; key releases still clear held keys
  form.addEventListener('submit', event => {
    event.preventDefault();
    const isLive = effects && select.value === 'live';
    if (!isLive && (!validStudyDate(day.value) || !validTime(time.value.slice(0, 5)))) return;
    let pose: StudyPosition | undefined;
    try { pose = getPosition?.(); } catch { /* the car is not made yet (still loading): apply without a place */ }
    location.assign(weatherAddress(location.href, day.value, time.value.slice(0, 5), isLive ? 'live' : select.value, pose,
      effects ? season.value as Season : 'date', rain.value as Rain));
  });
  control.open = !weather.live && (select.value !== 'clear' || weather.date !== DEFAULT_DATE || !!weather.time || (effects && weather.season !== 'date'));
  // Light study is installed first. Keep the clock block above it.
  panel.insertBefore(control, panel.querySelector('#lightStudy') ?? panel.querySelector('label[for="exag"]'));
  return {
    setLiveStatus(text: string) {
      liveNote.textContent = text;
      liveNote.hidden = !(effects && select.value === 'live') || !text;
    },
    setAreaName(nextAreaName: string) {
      currentAreaName = nextAreaName.trim() || 'Mabou';
      if (liveOption) liveOption.text = liveWeatherOptionLabel(currentAreaName);
      syncFields();
    },
  };
}
