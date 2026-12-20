// One surface owns both fingers. A second touch on the glass can turn the
// camera while the walking thumb is still down. No pointer lock is needed.
export function ferryControls(touch: boolean, paused: () => boolean, leave: () => void) {
  const controls = document.createElement('div');
  controls.id = 'ferryControls';
  controls.innerHTML = `<style>
    body.aboard > :not(#c,#ferryControls,#pauseScreen,#gameError,.ferryShow) { visibility:hidden!important; pointer-events:none!important }
    body.aboard :is(#pauseSettings,#pauseKeys,#pauseSun,#pauseReplay,#pauseState,#pauseRadio,#pauseHome,#pauseSwitch) { display:none!important }
    #ferryControls {
      position:fixed; inset:0; z-index:7; touch-action:none; user-select:none; -webkit-user-select:none;
      cursor:grab; color:#ffecc2; font:600 14px/1.45 system-ui,sans-serif;
      --left:max(18px,env(safe-area-inset-left)); --bottom:max(20px,env(safe-area-inset-bottom));
    }
    #ferryControls:active { cursor:grabbing }
    #ferryControls button, #ferryControls p {
      position:absolute; color:inherit; font:inherit; background:#10283ef5; border:1.5px solid #ffebba;
      border-radius:7px; box-shadow:0 2px 0 #091929; margin:0; padding:9px 15px;
    }
    #ferryControls button { top:max(16px,var(--safe-top,env(safe-area-inset-top,0px))); left:var(--left); cursor:pointer; min-height:44px; display:flex; align-items:center; gap:9px }
    #ferryControls button:hover { background:#28506a }
    #ferryControls button:focus-visible { outline:3px solid #ffba39 }
    #ferryControls p { bottom:var(--bottom); left:50%; transform:translateX(-50%); width:max-content; max-width:85%; text-align:center; pointer-events:none }
    #ferryControls .stick {
      position:absolute; bottom:var(--bottom); left:var(--left); box-sizing:border-box; border-radius:50%; width:112px; height:112px;
      background:#10283e66; border:2px solid #fff8dfb8; box-shadow:0 0 0 2px #10283e99; display:grid; place-items:center;
    }
    #ferryControls .stick span { display:block; width:46px; height:46px; border:2px solid #10283e; background:#ffebbadb; border-radius:50% }
    #ferryControls .stick[hidden] { display:none }
    #ferryControls .stick:not([hidden]) + p { left:auto; transform:none; right:max(16px,env(safe-area-inset-right)); max-width:calc(100% - 202px); font-size:13px }
    body.aboard:has(#pauseScreen:not([hidden])) #ferryControls { visibility:hidden }
  </style>
  <button type="button" aria-label="Return from the ferry">
    <svg width="18" height="16" viewBox="0 0 18 16" fill="none" stroke="#ffba39" stroke-width="2.3" aria-hidden="true"><path d="M8 1L1.5 8L8 15M2 8H18"/></svg>Return
  </button>
  <div class="stick" hidden><span></span></div>
  <p>${touch ? 'Use the stick to walk. Drag to look.' : 'W A S D to walk &nbsp; · &nbsp; Drag to look &nbsp; · &nbsp; Esc to return'}</p>`;
  const stick = controls.querySelector<HTMLElement>('.stick')!;
  const thumb = stick.querySelector('span')!, hint = controls.querySelector('p')!;
  const back = controls.querySelector('button')!;
  stick.hidden = !touch;
  document.body.classList.add('aboard');
  document.body.append(controls);
  back.addEventListener('click', leave);
  const held = new Set<string>(), events = new AbortController();
  const { signal } = events;
  let walkId = -1, lookId = -1, prevX = 0, prevY = 0;
  let across = 0, forward = 0, yaw = 0, pitch = 0, age = 0;
  function release() {
    held.clear();
    walkId = lookId = -1;
    across = forward = yaw = pitch = 0;
    thumb.style.transform = '';
  }
  window.addEventListener('blur', release, { signal });
  document.addEventListener('visibilitychange', release, { signal });
  function keyDown(e: KeyboardEvent) {
    if (e.target instanceof HTMLElement && e.target.closest('.ferryShow') && (e.code === 'Enter' || e.code === 'Space')) return;
    e.stopImmediatePropagation();
    if (paused() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Tab' || e.target === back && (e.code === 'Enter' || e.code === 'Space')) return;
    e.preventDefault();
    if (e.code === 'Escape' && !e.repeat) { leave(); return; }
    if (!e.repeat) held.add(e.code);
  }
  window.addEventListener('keyup', e => held.delete(e.code), { capture: true, signal });
  function steer(e: PointerEvent) {
    const rect = stick.getBoundingClientRect();
    const dx = e.clientX - rect.left - rect.width / 2, dy = e.clientY - rect.top - rect.height / 2;
    const scale = Math.max(33, Math.hypot(dx, dy));
    across = dx / scale; forward = -dy / scale;
    thumb.style.transform = `translate(${33 * across}px,${-33 * forward}px)`;
  }
  controls.addEventListener('pointerdown', e => {
    if (paused() || back.contains(e.target as Node) || e.button !== 0) return;
    if (stick.contains(e.target as Node) && walkId < 0) {
      walkId = e.pointerId; steer(e);
    } else if (lookId < 0) {
      lookId = e.pointerId; prevX = e.clientX; prevY = e.clientY;
    } else return;
    controls.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  controls.addEventListener('pointermove', e => {
    if (e.pointerId === walkId) steer(e);
    if (e.pointerId === lookId) {
      const scale = 3.1 / Math.min(innerWidth, 840);
      yaw += (e.clientX - prevX) * scale; pitch -= (e.clientY - prevY) * scale;
      prevX = e.clientX; prevY = e.clientY;
    }
  });
  function up(e: PointerEvent) {
    if (e.pointerId === walkId) { walkId = -1; across = forward = 0; thumb.style.transform = ''; }
    if (e.pointerId === lookId) lookId = -1;
  }
  controls.addEventListener('pointerup', up);
  controls.addEventListener('pointercancel', up);
  controls.addEventListener('lostpointercapture', up);
  const key = (code: string) => Number(held.has(code));
  return {
    keyDown,
    read(dt: number) {
      age += dt;
      const right = across + key('KeyD') - key('KeyA');
      const ahead = forward + key('KeyW') + key('ArrowUp') - key('KeyS') - key('ArrowDown');
      const turn = yaw + (key('ArrowRight') - key('ArrowLeft')) * dt * 1.75;
      const tilt = pitch + (key('PageUp') - key('PageDown')) * dt * 1.3;
      yaw = pitch = 0;
      if (age > 6 || right || ahead || turn || tilt) hint.hidden = true;
      const stride = (key('ShiftLeft') || key('ShiftRight') ? 5.2 : 3.35) * dt / Math.max(1, Math.hypot(right, ahead));
      return { right: right * stride, ahead: ahead * stride, turn, tilt };
    },
    release,
    dispose() { events.abort(); controls.remove(); document.body.classList.remove('aboard'); },
  };
}
