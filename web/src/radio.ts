// The car radio: the readout in the car and its place among the game's panels. The songs are the author's own, or free
// to share (tools/radio_stations.json has each one's credit). The playing itself (the station clocks, the songs in
// memory, the join in the middle of a song) is the engine in radio-player.ts, which the Just Listen page shares.
// The songs are data (audio/radio.json and its files), not code: without them there is no radio and the game runs.
// Built in script, so the test page and the published page cannot drift apart.
// Reception by place lives here too: where the car is decides how much of its station comes in (radio-reception.ts has
// the rules). The Just Listen page stands on the engine alone and hears every station. main.ts chooses where the rules
// apply: it takes the map away in explore mode (just driving), so only the mail shift has reception.

import { LIBRARY_KEY, readLibrary } from './playlist-library';
import { localSongs, stationPlan } from './playlist-stations';
import { saveButton } from './save-song';
import { windGain } from './damage-rules';
import { placePhoneReadout } from './phone-layout';
import { RadioPlayer, fetchStations, type RadioStation } from './radio-player';
import { RECEPTION, bandOf, comesIn, flutter, mix, nextOnDial, signalAt, type Band, type ReceptionMap } from './radio-reception';
import { christmasRadioAddress, saveChristmasRadioChoice, type ChristmasChoice, type ChristmasRadioSeason } from './radio-season';

export { readRadio, readStart } from './radio-player';
export type { RadioStation, RadioTrack } from './radio-player';

/** How a page asks for its radio. The defaults are the mail game's; the drive-around game names its own list and its own storage. */
export interface RadioOptions {
  /** The list's file name in the audio folder. */
  list?: string;
  /** Where the player's station and volume are kept. */
  storageKey?: string;
  /** True when Christmas stations and seasonal songs should be on the dial. */
  christmas?: boolean;
  /** Season settings for the Settings panel toggle (skipped when the Christmas look lane already mounts #christmasSet). */
  season?: ChristmasRadioSeason;
}

/**
 * Fetches a station list and makes the radio. With no list, or a list with no usable station, there is no radio at all:
 * the answer is null and nothing is put on the page. One list never stands in for another.
 */
export async function loadRadio(base: string, options: RadioOptions = {}): Promise<Radio | null> {
  const got = await fetchStations(base, options.list, options.christmas);
  try {
    if (!got) return null;
    const plan = async () => {
      const local = readLibrary().playlists.some(p => p.files.some(file => file.startsWith('local:')));
      return stationPlan(got.stations, local ? await localSongs() : new Map());
    };
    const radio = new Radio(await plan(), base, got.start, options.storageKey ?? 'mmm.radio');
    // The organizer opens in another tab. Never interrupt playback to save a song.
    let revision = 0;
    window.addEventListener('storage', async event => {
      if (event.key !== LIBRARY_KEY && event.key !== null) return;
      const ticket = ++revision, stations = await plan();
      if (revision === ticket) radio.applyStations(stations, got.start);
    });
    if (options.season) mountChristmasRadioSetting(options.season);
    return radio;
  } catch {
    return null;
  }
}

const SEASON_CSS = `
#christmasSet{font:13px/1.4 var(--text);margin-top:12px}
#christmasSet summary{cursor:pointer;font-weight:700;display:list-item}
#christmasSet .xmasBody{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
#settings #christmasSet label{flex:1 1 130px;min-width:130px;margin:0}
#settings #christmasSet select{display:block;box-sizing:border-box;min-width:0;width:100%;max-width:100%;min-height:40px;padding:5px;color:inherit;background:var(--panel-solid);border:1px solid #89afa2;border-radius:4px;font:inherit;color-scheme:dark}
#christmasSet button{flex:1 1 100%;font:700 13px var(--text);min-height:40px;padding:5px 14px;background:#20362e;border:1px solid #89afa2;border-radius:5px;color:inherit;cursor:pointer}
#christmasSet button:disabled{opacity:.5;cursor:default}
#christmasSet small{display:block;flex-basis:100%;font-size:11px;line-height:1.4}
body.tcOn #settings #christmasSet select{min-height:56px;font-size:16px}
body.tcOn #christmasSet button{min-height:48px}
`;

/** Mounts a Christmas season toggle in Settings if the Christmas look panel has not already mounted #christmasSet. */
export function mountChristmasRadioSetting(
  season: ChristmasRadioSeason,
  go: (href: string) => void = (href) => { location.assign(href); },
): HTMLDetailsElement | null {
  const panel = document.getElementById('settings');
  if (!panel || document.getElementById('christmasSet')) return null;
  if (!document.getElementById('christmasSetStyle')) {
    document.head.appendChild(Object.assign(document.createElement('style'), { id: 'christmasSetStyle', textContent: SEASON_CSS }));
  }
  const control = document.createElement('details');
  control.id = 'christmasSet';
  control.innerHTML = `<summary>Christmas radio</summary><div class="xmasBody">
    <label>Season<select aria-label="Christmas season">
      <option value="auto">Automatic (1 Dec – 6 Jan)</option>
      <option value="on">On</option>
      <option value="off">Off</option>
    </select></label>
    <button type="button" id="christmasApply" disabled>Apply season</button>
    <small>Automatic turns on from 1 Dec to 6 Jan by the game date. Switching reloads the page.</small>
  </div>`;
  const select = control.querySelector<HTMLSelectElement>('[aria-label="Christmas season"]')!;
  const apply = control.querySelector<HTMLButtonElement>('#christmasApply')!;
  select.value = season.choice;
  const sync = () => { apply.disabled = select.value === season.choice && !season.fromUrl; };
  sync();
  select.addEventListener('change', sync);
  apply.addEventListener('click', () => {
    const next = select.value as ChristmasChoice;
    const stored = saveChristmasRadioChoice(next);
    go(christmasRadioAddress(location.href, next, stored).href);
  });
  control.addEventListener('keydown', (ev) => ev.stopPropagation());
  control.open = season.active || season.choice !== 'auto';
  panel.insertBefore(control, document.getElementById('startOver'));
  return control;
}

/** A call to the talk show, played into a pause of its station (party-line.ts). */
export interface CallIn {
  /** The files to play in turn, as addresses in memory: the call, and the nickname that ends it. */
  readonly urls: readonly string[];
  /** The readout's song line while it plays. */
  readonly line: string;
  /** Called once, when the call is over or cut off. */
  done(): void;
}

const STATIC_TRIM = 0.12;   // how loud full static is beside a song
const STATIC_SECONDS = 2;   // the length of the static that goes round and round
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const;

const CSS = `
#radio{position:fixed;z-index:3;left:max(10px,env(safe-area-inset-left,0px));top:calc(424px + var(--safe-top,env(safe-area-inset-top,0px)));
  display:flex;align-items:center;gap:8px;min-height:26px;max-width:min(300px,calc(100% - 20px));padding:0 8px;border:1px solid rgba(238,242,246,.22);border-radius:6px;
  background:var(--panel,rgba(8,14,20,.72));color:var(--ink,#eef2f6);font:700 10.5px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.08em;
  user-select:none;-webkit-user-select:none;cursor:pointer;touch-action:manipulation;white-space:nowrap;overflow:hidden}
#radio[hidden]{display:none}
#radio:focus-visible{outline:2px solid var(--maple,#d0632e);outline-offset:2px}
#radio b{font-weight:700;color:#e9b65c}
#radio.off b{color:var(--ink-dim,#b9c3cc)}
/* The station name keeps its width while the song title gives way; only a very narrow readout cuts the name short. */
#radio b{flex:none;max-width:100%;overflow:hidden;text-overflow:ellipsis}
#radio span{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;font-weight:500;letter-spacing:.02em;color:var(--ink-dim,#b9c3cc)}
#radio.off span{display:none}
#radio:not(.live) span{color:#9aa6b1}
#radio.lost b{color:var(--ink-dim,#b9c3cc)}
#radio.lost span{letter-spacing:.08em}
body.indoorOn #radio{display:none}
/* A call about the run: its line (the player's name) is shown whole, on a line of its own under the station. */
#radio.call{flex-wrap:wrap;row-gap:1px;padding:3px 8px}
#radio.call span{flex:1 0 100%;text-align:left;white-space:normal;overflow-wrap:anywhere;color:var(--ink,#eef2f6);opacity:1}
body:not(.tcOn) #radio{box-sizing:border-box;width:178px;flex-wrap:wrap;padding-block:4px}
body:not(.tcOn) #radio b{white-space:normal}
@media (max-width:519px),(max-height:519px){body:not(.tcOn) #radio{width:126px}}
body:not(.tcOn) #radio span{white-space:normal;overflow:visible;text-overflow:clip;flex:1 0 100%;line-height:1.4;text-align:left}
body.droneOn.droneSticks #radio{z-index:6;width:var(--droneCol,158px);max-width:none;min-height:56px;padding:6px 8px;gap:2px;flex-direction:column;align-items:flex-start;justify-content:center;flex-wrap:nowrap;box-sizing:border-box;border:1px solid rgba(238,242,246,.3);border-radius:10px;text-align:left;letter-spacing:.04em;pointer-events:auto}
body.droneOn.droneSticks #radio b{flex:none;width:100%;white-space:normal;line-height:13px;overflow:hidden}
body.droneOn.droneSticks #radio span{flex:none;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:13px;font-size:10px}
body.droneOn.droneSticks #radio.droneRadioCompact{min-height:44px;max-height:44px;padding:4px 6px}
body.droneOn.droneSticks #radio.droneRadioCompact b{white-space:nowrap;text-overflow:ellipsis;font-size:9.5px;line-height:12px}
body.droneOn.droneSticks #radio.droneRadioCompact span{display:none}
body.droneOn.droneSticks #radio.droneRadioHide{display:none}
body.droneOn.droneSticks:has(#settings.open) #radio{visibility:hidden}
body.droneOn:has(#miniMap.enlarged) #radio{visibility:hidden}
body.tcOn #phoneHud #radio,body.tcOn #settings #radio{position:relative}
#phoneReadouts>.saveSong{display:none}
body.tcOn:not(.indoorOn) #phoneReadouts>#radio:not([hidden])+.saveSong:not([hidden]){
  display:block;grid-column:1/-1;grid-row:5;min-height:44px;min-width:44px;max-width:100%;
  color:#ffd389;background:var(--panel,#080e14da);border:1px solid #ffffff40;border-radius:6px;
  font:700 12px system-ui;touch-action:manipulation;pointer-events:auto;cursor:pointer}
#phoneReadouts>.saveSong[data-icon="+"]::after{content:" Save"}
#phoneReadouts>.saveSong[data-icon="✓"]::after{content:" Saved"}
#phoneReadouts>.saveSong[data-icon="!"]::after{content:" Failed"}
body.tcOn:has(#settings.open) #phoneHud .saveSong{visibility:hidden}
#radio button{position:absolute;inset:0;background:transparent;color:inherit;border:0;padding:0;cursor:pointer;touch-action:manipulation}
#radio button:focus-visible{outline:2px solid #ffd389;outline-offset:-3px}
#radio .saveSong{left:auto;width:44px;color:#ffcc7a;font:700 21px system-ui;border-left:1px solid #ffffff35}
.saveSong[data-icon]::before{content:attr(data-icon)}
body #radio:has(.saveSong:not([hidden])){padding-right:47px!important;min-height:44px}
#radio:has(.saveSong:not([hidden])) .changeStation{right:44px}
#radio b,#radio span{overflow-wrap:anywhere}
#playlistLink{display:block;color:inherit;line-height:44px;font-weight:bold}
#radioVolume{display:block;margin-top:12px}
`;

export class Radio extends RadioPlayer {
  private readonly chip = document.createElement('div');
  private readonly change = document.createElement('button');
  private readonly save = saveButton(true);
  private readonly tourSave = document.body.classList.contains('tourMode') ? saveButton() : null;
  private readonly dial = document.createElement('b');
  private readonly song = document.createElement('span');
  private indoors = false;
  private externalHold = false;
  private externalTune: { dial: string; name: string; title: string; song?: string } | null = null;
  private onExternalTuneClick: (() => void) | null = null;
  private playing = false;
  /** Music is really coming out now, turned up: the driving sounds duck under it. */
  get audible(): boolean { return this.playing && this.level() > 0; }
  private wind = 1;
  setWind(stuck: boolean, speed: number): void {
    this.wind = windGain(stuck, speed); this.audio.volume = this.level();
  }
  private map: ReceptionMap | null = RECEPTION;
  private e = NaN;          // where the car is, in map metres; not known until the game says
  private n = NaN;
  private initial = true;   // before the first known place or manual tune: a saved out-of-range station can fall back
  private signal = 1;       // how much of the station comes in here, from 0 to 1
  private band: Band = 'clear';
  private music = 1;        // the share of the music that is left, and of the static that covers it
  private crackle = 0;
  private noiseLoop: { ctx: AudioContext; source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private noiseLevel = 0;
  /** A phone lets Web Audio run only from inside a tap, and stops it for a phone call: a later tap or key starts the static again. */
  private readonly wake = (): void => {
    const ctx = this.noiseLoop?.ctx;
    if (ctx && !document.hidden && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => { /* the next tap tries again */ });
  };
  private layout = 1;
  private expandedUntil = 0;
  private flight = false;
  private flightHome: Comment | null = null;
  private flightProbe: HTMLElement | null = null;
  private flightResizeObserver: ResizeObserver | null = null;
  private flightMutationObserver: MutationObserver | null = null;
  private flightResizeHandler: (() => void) | null = null;
  private flightFrame = 0;
  /** The song line while a call plays ('' when none). */
  private callLine = '';
  /** Asked at the end of each piece, before the next: a call to play into that gap, or null (party-line.ts). */
  onEnd: (() => CallIn | null) | null = null;

  /** `storageKey`: where this radio keeps the player's station and volume. A second radio list (another game on the same site) takes its own. */
  constructor(stations: RadioStation[], base: string, start?: string, storageKey = 'mmm.radio') {
    super(stations, base, start, storageKey);
    document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }));
    this.held = document.hidden;   // out of the car, or the page is hidden

    // The tour notice fades after a few seconds. Pause still offers the current song.
    if (this.tourSave) document.getElementById('pauseRadio')?.after(this.tourSave.button);
    this.chip.id = 'radio';
    this.chip.setAttribute('role', 'group');
    this.chip.title = 'Radio: next station (T)';
    this.change.className = 'changeStation';
    this.chip.append(this.dial, this.song, this.change, this.save.button);
    this.chip.addEventListener('click', () => this.next());
    this.chip.hidden = true;
    placePhoneReadout(this.chip);
    this.label();

    // A phone sets its own volume; a mouse gets a slider in the settings panel.
    const panel = document.getElementById('settings');
    if (panel) {
      const link = Object.assign(document.createElement('a'), {
        id: 'playlistLink', textContent: 'Saved songs & playlists ↗', href: '/listen/#playlists', target: '_blank', rel: 'noopener',
      });
      panel.insertBefore(link, document.getElementById('startOver'));
    }
    if (panel && !matchMedia('(pointer: coarse)').matches) {
      const wrap = Object.assign(document.createElement('label'), { id: 'radioVolume', textContent: 'Radio volume' });
      const slider = Object.assign(document.createElement('input'), { type: 'range', min: '0', max: '1', step: '0.05', value: String(this.volume) });
      slider.addEventListener('input', () => this.setVolume(slider.value));
      wrap.appendChild(slider);
      panel.insertBefore(wrap, document.getElementById('startOver'));
    }
    document.addEventListener('visibilitychange', () => this.hold());
    for (const type of GESTURES) document.addEventListener(type, this.wake, { capture: true, passive: true });
  }

  applyStations(stations: RadioStation[], start?: string): void {
    this.revise(stations, start);
    this.receive(true);
    this.save.set(this.currentSong, true);
  }

  get currentSong(): string | undefined {
    if (this.externalTune) return this.externalTune.song;
    if (this.station < 0 || this.band === 'lost' || this.callLine || this.externalHold) return;
    const s = this.stations[this.station];
    return s.dial === '94.9' ? undefined : s.tracks[this.track]?.file;
  }

  /** The dial and name of a station, by dial; null when the list has no such station. */
  stationNamed(dial: string): string | null {
    const s = this.stations.find((x) => x.dial === dial);
    return s ? s.playlist ? s.name : `${s.dial} ${s.name}` : null;
  }

  /** The dial the radio is on, when that station comes in here; null when it is off or lost. */
  get tunedDial(): string | null { return this.station >= 0 && this.band !== 'lost' ? this.stations[this.station].dial : null; }

  /** The tuned station and where its piece is now, while it really sounds here (not off, lost, loading or in a call). */
  position(): { dial: string; file: string; at: number } | null {
    const heard = this.heard();
    return heard && this.band !== 'lost' ? { dial: this.stations[this.station].dial, ...heard } : null;
  }

  /** Plays a call now, into the pause the station is in. False when the radio cannot (off, held, not on its own piece). */
  callIn(call: CallIn): boolean { return this.startCall(call, false); }

  protected override atEnd(): boolean {
    const call = this.station >= 0 && this.band !== 'lost' ? this.onEnd?.() : null;
    if (!call) return false;
    if (this.startCall(call, true)) return true;
    call.done();
    return false;
  }

  private startCall(call: CallIn, ended: boolean): boolean {
    // The board hears first: whatever the words do, the call is over.
    const started = this.interject(call.urls, () => { this.callLine = ''; call.done(); this.label(); }, ended);
    if (started) { this.callLine = call.line; this.label(); }
    return started;
  }

  /** The wind through a stuck window takes some of the volume, and a weak signal takes some of the music. */
  protected override level(): number { return this.volume * this.wind * this.music; }

  /** The song title is dim until sound is really coming out: not while a song loads, and not where the station is lost. */
  protected override sounding(live: boolean): void {
    this.playing = live;
    if (this.externalTune) return;
    this.chip.classList.toggle('live', live && this.band !== 'lost');
  }

  /**
   * The T key, or a tap on the readout: the next station round the dial that comes in where the car is, and after a
   * full turn from the starting one, off. The dial never leaves a station by itself: one that fades stays, under static.
   */
  next(): void {
    if (this.externalTune) {
      this.onExternalTuneClick?.();
      return;
    }
    if (!this.stations.length) return;
    this.turnTo(nextOnDial(this.stations.length, this.station, this.first,
      (i) => comesIn(signalAt(this.map, this.stations[i].dial, this.e, this.n))));
  }

  /** The dial's own burst of static is as loud from a weak station as from a clear one; then the new station is heard as it comes in here. */
  protected override turnTo(station: number): void {
    this.initial = false;
    this.music = 1;
    super.turnTo(station);
    this.receive(true);
  }

  /** Where the car is, in map metres (east, north). The game says so every frame. */
  setPlace(e: number, n: number): void {
    const firstPlace = this.initial && Number.isFinite(e) && Number.isFinite(n);
    if (firstPlace) this.initial = false;
    this.e = e; this.n = n;
    // A saved station from Just drive (where every station comes in) may not reach where a mail shift starts.
    // Tune to the first station that comes in here for this visit, without overwriting the saved choice or playing static.
    if (firstPlace && this.station >= 0 && !comesIn(signalAt(this.map, this.stations[this.station].dial, e, n))) {
      this.station = nextOnDial(this.stations.length, -1, this.first,
        (i) => comesIn(signalAt(this.map, this.stations[i].dial, e, n)));
      if (this.on) this.audio.pause();
      if (this.station >= 0) this.tuneLive();
      else { this.track = 0; this.sounding(false); this.label(); }
    }
    this.receive(firstPlace);
  }

  /** Another reception map, or none (every station comes in everywhere): just driving and ?reception=0 take none, and the checks give their own. */
  useReception(map: ReceptionMap | null): void { this.map = map; this.receive(true); }

  /** Tune to a dial for this visit without overwriting the player's saved station or playing static. */
  tuneTemporarily(dial: string): boolean {
    const i = this.stations.findIndex(s => s.dial === dial);
    if (i < 0) return false;
    this.initial = false;
    this.station = i;
    if (this.on) this.audio.pause();
    this.tuneLive();
    this.receive(true);
    return true;
  }

  /** For the checks: what the car hears of its station now. `static` is the level of the static that sounds (0: none). */
  get reception(): { e: number; n: number; signal: number; band: Band; music: number; hiss: number; static: number; context: string } {
    return { e: this.e, n: this.n, signal: this.signal, band: this.band, music: this.music, hiss: this.crackle,
      static: this.noiseLoop ? this.noiseLevel : 0, context: this.noiseLoop?.ctx.state ?? 'none' };
  }

  /** `fresh`: the station was just tuned, so the readout's last word does not hold. */
  private receive(fresh = false): void {
    this.signal = this.station < 0 ? 1 : signalAt(this.map, this.stations[this.station].dial, this.e, this.n);
    const band = bandOf(this.signal, fresh ? undefined : this.band);
    const heard = mix(flutter(this.signal, this.e, this.n), band);
    this.music = heard.music; this.crackle = heard.hiss;
    if (band !== this.band) {
      this.band = band;
      // Out of range during a call: nobody hears the rest of it, so it ends (a muted call would still end as played).
      if (band === 'lost') this.endCall();
      this.label(); this.sounding(this.playing);
    }
    this.sound();
  }

  /**
   * Sets the levels of the music and of the static. A phone does not let a page set the music's volume (its own buttons
   * do that), so a lost station is also muted: on a phone the music is whole under the static, and then gone.
   */
  private sound(): void {
    this.audio.volume = this.level();
    this.audio.muted = this.music <= 0;
    const wanted = this.on && !this.held && this.station >= 0 && !document.hidden && this.volume > 0 && this.signal < 1;
    this.setStatic(wanted ? this.volume * this.wind * this.crackle * STATIC_TRIM : 0, wanted);
  }

  /**
   * The static of a weak station goes round for as long as it is wanted, and stops when it is not. `keep`: the station
   * is not whole here, so a level of zero only turns the static down. Near the limit the level comes and goes with the
   * flutter many times a second, and a new loop for each would be work for nothing.
   */
  private setStatic(level: number, keep: boolean): void {
    try {
      if (!keep) {
        const old = this.noiseLoop;
        if (!old) return;
        this.noiseLoop = null; this.noiseLevel = 0;
        old.gain.gain.setTargetAtTime(0, old.ctx.currentTime, 0.03);
        old.source.stop(old.ctx.currentTime + 0.25);
        return;
      }
      if (!this.noiseLoop) {
        if (level <= 0) return;
        const ctx = this.staticContext();
        if (!ctx) return;
        if (!this.noiseBuffer) {
          const size = Math.floor(ctx.sampleRate * STATIC_SECONDS);
          this.noiseBuffer = ctx.createBuffer(1, size, ctx.sampleRate);
          const data = this.noiseBuffer.getChannelData(0);
          for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
        }
        const source = ctx.createBufferSource(), band = ctx.createBiquadFilter(), gain = ctx.createGain();
        source.buffer = this.noiseBuffer; source.loop = true;
        band.type = 'bandpass'; band.frequency.value = 2400; band.Q.value = 0.5;
        gain.gain.value = 0;
        source.connect(band).connect(gain).connect(ctx.destination);
        source.onended = () => { source.disconnect(); band.disconnect(); gain.disconnect(); };
        source.start();
        this.noiseLoop = { ctx, source, gain };
        if (ctx.state === 'suspended') void ctx.resume().catch(() => { /* a tap or a key starts it (wake) */ });
      }
      if (level <= 0 ? this.noiseLevel > 0 : Math.abs(level - this.noiseLevel) > 0.002) {
        this.noiseLevel = level;
        this.noiseLoop.gain.gain.setTargetAtTime(level, this.noiseLoop.ctx.currentTime, 0.08);
      }
    } catch { /* no static, then */ }
  }

  /** `visible`: the driving view is up. `indoors`: the carrier has left the car, and the radio with it. */
  update(visible: boolean, indoors: boolean): void {
    this.chip.hidden = !visible;
    this.chip.classList.toggle('expanded', performance.now() < this.expandedUntil);
    if (indoors !== this.indoors) { this.indoors = indoors; this.hold(); }
    const flight = visible && document.body.classList.contains('droneOn') && document.body.classList.contains('droneSticks');
    if (flight !== this.flight) this.setFlight(flight);
    // The compact phone column may be only 68px wide. Keep its whole dial
    // tappable and put Save on a separate row. A drone has its own wider readout.
    const separate = !flight && this.chip.parentElement?.id === 'phoneReadouts' && document.body.classList.contains('tcOn');
    if (separate && this.save.button.parentElement === this.chip) this.chip.after(this.save.button);
    if (!separate && this.save.button.parentElement !== this.chip) this.chip.append(this.save.button);
    // Sit under the bladder gauge, wherever the layout has put it.
    if (!flight && visible && !document.body.classList.contains('tcOn') && --this.layout <= 0) {
      this.layout = 15;
      const gauge = document.getElementById('relief');
      const box = gauge && !gauge.hidden ? gauge.getBoundingClientRect() : null;
      if (box && box.height) {
        this.chip.style.top = `${Math.round(box.bottom + 6)}px`;
        this.chip.style.left = `${Math.round(box.left)}px`;
        this.chip.style.maxWidth = `${Math.max(90, Math.min(300, Math.floor(innerWidth - box.left - 10)))}px`;
      }
    }
  }

  /** Standalone drone flight on phones lifts the radio chip out of the hidden driving HUD and places it clear of HUD, map and sticks. */
  private setFlight(on: boolean): void {
    if (this.flight === on) return;
    this.flight = on;
    if (on) {
      if (this.chip.parentElement && this.chip.parentElement !== document.body) {
        this.flightHome = document.createComment('flight radio home');
        this.chip.before(this.flightHome);
        document.body.append(this.chip);
      }
      const probe = Object.assign(document.createElement('span'), { ariaHidden: 'true' });
      probe.style.cssText = 'position:fixed;inset:var(--drone-safe-top,var(--safe-top,env(safe-area-inset-top,0px))) var(--drone-safe-right,env(safe-area-inset-right,0px)) var(--drone-safe-bottom,env(safe-area-inset-bottom,0px)) var(--drone-safe-left,env(safe-area-inset-left,0px));pointer-events:none;visibility:hidden';
      document.body.append(probe);
      this.flightProbe = probe;
      const schedule = () => this.scheduleFlightPlace();
      this.flightResizeHandler = schedule;
      addEventListener('resize', schedule);
      if (typeof ResizeObserver === 'function') {
        this.flightResizeObserver = new ResizeObserver(schedule);
        this.flightResizeObserver.observe(probe);
        for (const id of ['hud', 'miniMap', 'droneLeft', 'droneRight']) {
          const el = document.getElementById(id);
          if (el) this.flightResizeObserver.observe(el);
        }
      }
      if (typeof MutationObserver === 'function') {
        this.flightMutationObserver = new MutationObserver(schedule);
        this.flightMutationObserver.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
        const map = document.getElementById('miniMap');
        if (map) this.flightMutationObserver.observe(map, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
      }
      this.placeDroneRadio();
      schedule();
    } else {
      this.flightResizeObserver?.disconnect(); this.flightResizeObserver = null;
      this.flightMutationObserver?.disconnect(); this.flightMutationObserver = null;
      if (this.flightResizeHandler) { removeEventListener('resize', this.flightResizeHandler); this.flightResizeHandler = null; }
      if (this.flightFrame) { cancelAnimationFrame(this.flightFrame); this.flightFrame = 0; }
      this.flightProbe?.remove(); this.flightProbe = null;
      this.chip.classList.remove('droneRadioCompact', 'droneRadioHide');
      for (const prop of ['top', 'left', 'right', 'bottom', 'width', 'maxWidth'] as const) this.chip.style[prop] = '';
      this.flightHome?.replaceWith(this.chip); this.flightHome = null;
    }
  }

  private scheduleFlightPlace(): void {
    if (!this.flight) return;
    if (typeof requestAnimationFrame !== 'function') { this.placeDroneRadio(); return; }
    if (this.flightFrame) return;
    this.flightFrame = requestAnimationFrame(() => { this.flightFrame = 0; this.placeDroneRadio(); });
  }

  private placeDroneRadio(): void {
    if (!this.flight || this.chip.hidden) return;
    const mapEl = document.getElementById('miniMap');
    if (mapEl?.classList.contains('enlarged')) return;
    this.chip.classList.remove('droneRadioHide');
    const box = (sel: string): DOMRect | null => {
      const e = document.querySelector<HTMLElement>(sel);
      if (!e || e.hidden || !e.getClientRects().length) return null;
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') return null;
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? r : null;
    };
    const probe = this.flightProbe?.getBoundingClientRect();
    const safe = probe && probe.width > 0 && probe.height > 0
      ? probe
      : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    const hud = box('#hud');
    const map = box('#miniMap');
    const leftStick = box('#droneLeft'), rightStick = box('#droneRight');
    const blockers: [number, number, number, number][] = [];
    for (const sel of ['#hud', '#shiftHud', '#gear', '#pauseButton', '#placesButton', '#bigMapButton', '#savePictureButton', '#droneReturn']) {
      const r = box(sel); if (r) blockers.push([r.left - 4, r.top - 4, r.right + 4, r.bottom + 4]);
    }
    if (map) blockers.push([map.left - 4, map.top - 4, map.right + 4, map.bottom + 4]);
    for (const sel of ['#droneLeft', '#droneLeft span', '#droneRight', '#droneRight span']) {
      const r = box(sel); if (r) blockers.push([r.left - 4, r.top - 4, r.right + 4, r.bottom + 4]);
    }
    type Pos = { left?: string; right?: string; top?: string; bottom?: string; width?: string; compact?: boolean };
    const apply = (pos: Pos) => {
      this.chip.classList.toggle('droneRadioCompact', !!pos.compact);
      this.chip.style.left = pos.left ?? '';
      this.chip.style.right = pos.right ?? 'auto';
      this.chip.style.top = pos.top ?? 'auto';
      this.chip.style.bottom = pos.bottom ?? 'auto';
      this.chip.style.width = pos.width ?? '';
      this.chip.style.maxWidth = '';
    };
    const fits = (): boolean => {
      const r = this.chip.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      if (r.left < safe.left - 0.5 || r.top < safe.top - 0.5 || r.right > safe.right + 0.5 || r.bottom > safe.bottom + 0.5) return false;
      return blockers.every(([l, t, ri, b]) => r.right <= l || r.left >= ri || r.bottom <= t || r.top >= b);
    };
    const tries: Pos[] = [];
    const stacked = !!hud && !!map && map.top >= hud.bottom - 1;
    let rightLimit = safe.right - 8, buttonsBottom = safe.top;
    for (const sel of ['#bigMapButton', '#pauseButton', '#placesButton', '#savePictureButton', '#gear']) {
      const r = box(sel); if (r) { rightLimit = Math.min(rightLimit, r.left - 8); buttonsBottom = Math.max(buttonsBottom, r.bottom); }
    }
    if (stacked && hud && map) {
      tries.push({ left: `${Math.round(hud.left)}px`, top: `${Math.round(map.bottom + 8)}px`, width: `${Math.round(hud.width)}px` });
      tries.push({ left: `${Math.round(hud.left)}px`, top: `${Math.round(map.bottom + 8)}px`, width: `${Math.round(hud.width)}px`, compact: true });
    } else if (hud) {
      tries.push({ left: `${Math.round(hud.left)}px`, top: `${Math.round(hud.bottom + 8)}px`, width: `${Math.round(hud.width)}px` });
      tries.push({ left: `${Math.round(hud.left)}px`, top: `${Math.round(hud.bottom + 8)}px`, width: `${Math.round(hud.width)}px`, compact: true });
      if (map) {
        const underMapW = Math.floor(Math.min(158, rightLimit - map.left));
        if (underMapW >= 72) {
          tries.push({ left: `${Math.round(map.left)}px`, top: `${Math.round(map.bottom + 8)}px`, width: `${underMapW}px`, compact: true });
        }
      }
    }
    if (leftStick && rightStick) {
      const gap = Math.floor(rightStick.left - leftStick.right - 16);
      if (gap >= 72) {
        const w = Math.min(168, gap);
        const left = Math.round((leftStick.right + rightStick.left - w) / 2);
        const bottom = Math.round(innerHeight - leftStick.bottom);
        tries.push({ left: `${left}px`, bottom: `${bottom}px`, width: `${w}px` });
        tries.push({ left: `${left}px`, bottom: `${bottom}px`, width: `${w}px`, compact: true });
      }
    }
    if (map) {
      const sideW = Math.floor(rightLimit - (map.right + 8));
      if (sideW >= 88) {
        const w = Math.min(158, sideW);
        tries.push({ left: `${Math.round(map.right + 8)}px`, top: `${Math.round(map.top)}px`, width: `${w}px` });
        tries.push({ left: `${Math.round(map.right + 8)}px`, top: `${Math.round(map.top)}px`, width: `${w}px`, compact: true });
      }
      const belowBtnsW = Math.floor(safe.right - 8 - (map.right + 8));
      if (belowBtnsW >= 72 && buttonsBottom > safe.top) {
        const w = Math.min(158, belowBtnsW), top = Math.round(Math.max(map.top, buttonsBottom + 8));
        tries.push({ left: `${Math.round(map.right + 8)}px`, top: `${top}px`, width: `${w}px` });
        tries.push({ left: `${Math.round(map.right + 8)}px`, top: `${top}px`, width: `${w}px`, compact: true });
      }
    }
    for (const pos of tries) {
      apply(pos);
      if (fits()) return;
    }
    this.chip.classList.add('droneRadioHide');
  }

  /** Temporarily yields the car radio to another audio source (such as a drive-in film) without altering the station. */
  setExternalHold(held: boolean): void {
    if (held === this.externalHold) return;
    this.externalHold = held;
    this.hold();
    this.save.set(this.currentSong);
  }

  /**
   * Auto-tunes the car radio readout to an external feed (such as a 24/7 looping drive-in theatre)
   * while yielding normal station audio without altering the player's saved station or externalHold.
   * Passing null restores the player's station readout (and audio if nothing else holds the radio).
   */
  setExternalTune(tune: { dial: string; name: string; title: string; song?: string } | null, onClick?: () => void): void {
    if (!tune) {
      if (!this.externalTune) return;
      this.externalTune = null;
      this.onExternalTuneClick = null;
      this.chip.title = 'Radio: next station (T)';
      this.hold();
      this.label();
      this.sounding(this.playing);
      return;
    }
    const changed = !this.externalTune
      || this.externalTune.dial !== tune.dial
      || this.externalTune.name !== tune.name
      || this.externalTune.title !== tune.title;
    this.externalTune = { ...tune };
    this.onExternalTuneClick = onClick ?? null;
    this.chip.title = `Auto-tuned to ${tune.name}`;
    this.hold();
    if (changed) {
      this.label();
      this.chip.classList.add('live');
    }
  }

  /** Stops the sound while the carrier is indoors, another media plays, an external feed is tuned, or the page is hidden, and picks the station up again after. */
  private hold(): void { this.setHeld(this.indoors || this.externalHold || !!this.externalTune || document.hidden); this.sound(); }

  private describe(text: string): void {
    this.chip.setAttribute('aria-label', text);
    this.change.setAttribute('aria-label', text);
  }

  protected override label(): void {
    this.save.set(this.currentSong);
    this.tourSave?.set(this.currentSong, true);
    this.expandedUntil = performance.now() + 4000;
    const phone = document.body.classList.contains('tcOn') || document.body.classList.contains('droneSticks');
    if (this.externalTune) {
      this.chip.classList.remove('off', 'lost', 'weak', 'call');
      this.chip.classList.add('live');
      this.dial.textContent = `${this.externalTune.dial} ${this.externalTune.name}${phone ? ' ♪' : ''}`;
      this.song.textContent = this.externalTune.title;
      this.describe(`Radio auto-tuned to ${this.externalTune.name}, playing ${this.externalTune.title}.`);
      if (this.flight) this.placeDroneRadio();
      return;
    }
    const off = this.station < 0, lost = !off && this.band === 'lost', weak = !off && this.band === 'weak';
    this.chip.classList.toggle('off', off);
    this.chip.classList.toggle('lost', lost);
    this.chip.classList.toggle('weak', weak);
    this.chip.classList.toggle('call', !off && !lost && !!this.callLine);
    // The station's name keeps its place when the signal goes, so the readout keeps its size; only the song's line changes.
    this.dial.textContent = !this.stations.length ? 'NO STATIONS · SETTINGS' : off ? '♪ RADIO OFF' : `${this.stationNamed(this.stations[this.station].dial)}${phone ? ' ♪' : ''}`;
    const title = off ? '' : this.callLine || this.stations[this.station].tracks[this.track].title;
    // A call line is shown as it is: the player's name has the room.
    this.song.textContent = lost ? 'NO SIGNAL' : weak && !this.callLine ? `WEAK · ${title}` : title;
    this.describe(off ? 'Radio is off. Press for the first station.'
      : lost ? `Radio: ${this.stations[this.station].name} does not come in here. Press for the next station.`
        : `Radio: ${this.stations[this.station].name}, ${weak ? 'weak signal, ' : ''}playing ${title}. Press for the next station.`);
    if (this.flight) this.placeDroneRadio();
  }
}
