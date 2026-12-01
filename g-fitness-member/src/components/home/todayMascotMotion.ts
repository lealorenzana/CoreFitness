const spriteSize = 180;
const orbSelector = '[data-floating-chathead]';
const flagAnchors = [
  [76, 68, -8], [76, 68, -8], [80, 49, -11], [79, 70, -5], [76, 77, -13], [83, 51, -19],
];

interface Position { x: number; y: number; scale: number }

function setPose(sprite: HTMLElement, pose: number) {
  if (sprite.dataset.pose === String(pose)) return;
  sprite.dataset.pose = String(pose);
  sprite.style.setProperty('--mascot-col', `${(pose % 4) * 100 / 3}%`);
  sprite.style.setProperty('--mascot-row', pose < 4 ? '0%' : '100%');
  const anchor = flagAnchors[pose];
  if (anchor) {
    const [x, y, tilt] = anchor;
    sprite.style.setProperty('--flag-x', `${x}%`);
    sprite.style.setProperty('--flag-y', `${y}%`);
    sprite.style.setProperty('--flag-tilt', `${tilt}deg`);
  }
}

/** Keep the existing scroll handoff. The sprite follows the live chat head while it moves. */
export function installTodayMascotMotion(hero: HTMLElement) {
  const screen = hero.closest<HTMLElement>('#phone-screen');
  const scroller = hero.closest('main');
  if (!screen || !scroller) return;
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  let orb: HTMLElement | null = null;
  let sprite: HTMLElement | null = null;
  let flightPosition: Position | null = null;
  let flightFrame = 0;
  let idleTimer = 0;
  let idleIndex = 0;
  let inView = true;
  let docked = false;
  let arrival: Animation | undefined;

  function coordinates(node: HTMLElement): Position {
    const rect = node.getBoundingClientRect();
    const anchor = screen!.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2 - anchor.left,
      y: rect.top + rect.height / 2 - anchor.top,
      scale: rect.width / spriteSize,
    };
  }

  function stopFlight() {
    cancelAnimationFrame(flightFrame);
    flightFrame = 0;
    sprite?.remove();
    sprite = null;
    flightPosition = null;
  }

  function idle() {
    window.clearTimeout(idleTimer);
    setPose(hero, 0);
    delete hero.dataset.facing;
    if (docked || sprite || !inView || preference.matches || document.hidden) return;
    const poses = orb ? [[1, 150], [2, 650], [3, 480]] : [[1, 150], [2, 650]];
    idleTimer = window.setTimeout(() => {
      const [pose, hold] = poses[idleIndex++ % poses.length];
      if (pose === 3 && orb && coordinates(orb).x < coordinates(hero).x - 8) hero.dataset.facing = 'left';
      setPose(hero, pose);
      idleTimer = window.setTimeout(idle, hold);
    }, 1700);
  }

  function pastHeader(wasDocked: boolean) {
    const source = hero.getBoundingClientRect();
    const edge = screen!.querySelector(':scope > header')?.getBoundingClientRect().bottom
      ?? scroller!.getBoundingClientRect().top;
    return source.top + source.height * .21 < edge + (wasDocked ? 72 : 39);
  }

  function settle() {
    stopFlight();
    hero.style.visibility = docked ? 'hidden' : '';
    idle();
  }

  function fly(targetOrb: HTMLElement, toOrb: boolean) {
    const interrupted = flightPosition !== null;
    const start = flightPosition ?? coordinates(toOrb ? hero : targetOrb);
    stopFlight();
    window.clearTimeout(idleTimer);
    arrival?.cancel();
    if (!toOrb && !interrupted) start.scale = .08;
    const clone = hero.cloneNode(true) as HTMLElement;
    clone.classList.remove('today-hero-mascot');
    clone.classList.add('today-mascot-flight');
    clone.removeAttribute('data-today-mascot');
    delete clone.dataset.facing;
    clone.style.visibility = '';
    screen!.append(clone);
    sprite = clone;
    hero.style.visibility = 'hidden';
    const started = performance.now();
    const duration = toOrb ? 720 : 640;
    let facingLeft = coordinates(toOrb ? targetOrb : hero).x < start.x - 8;

    const tick = (now: number) => {
      if (!targetOrb.isConnected || targetOrb.getBoundingClientRect().width < 2) {
        docked = false;
        settle();
        return;
      }
      const progress = Math.min(1, (now - started) / duration);
      const target = coordinates(toOrb ? targetOrb : hero);
      if (toOrb) target.scale = .06;
      const launch = toOrb && !interrupted ? .20 : 0;
      const travel = Math.max(0, (progress - launch) / (1 - launch));
      const ease = travel * travel * (3 - 2 * travel);
      const arc = Math.sin(travel * Math.PI);
      const x = start.x + (target.x - start.x) * ease;
      const y = start.y + (target.y - start.y) * ease - arc * (toOrb ? 42 : 31);
      const scale = start.scale + (target.scale - start.scale) * ease;
      flightPosition = { x, y, scale };
      if (Math.abs(target.x - x) > 8) facingLeft = target.x < x;
      clone.dataset.facing = facingLeft ? 'left' : 'right';
      const frame = toOrb
        ? progress < .08 ? 3 : progress < launch ? 4 : travel < .45 ? 5 : travel < .76 ? 6 : 7
        : progress < .15 ? 7 : progress < .37 ? 6 : progress < .76 ? 5 : progress < .93 ? 4 : 2;
      setPose(clone, frame);
      const turn = arc * (toOrb ? 11 : -8) * (facingLeft ? -1 : 1);
      clone.style.transform = `translate(${x - spriteSize / 2}px, ${y - spriteSize / 2}px) rotate(${turn}deg) scale(${facingLeft ? -scale : scale}, ${scale})`;
      if (progress < 1) flightFrame = requestAnimationFrame(tick);
      else {
        settle();
        if (toOrb) arrival = targetOrb.animate([
          { filter: 'brightness(1)' }, { filter: 'brightness(1.3)' }, { filter: 'brightness(1)' },
        ], { duration: 380 });
      }
    };
    tick(started);
  }

  function syncOrb() {
    const next = screen!.querySelector<HTMLElement>(orbSelector);
    if (next === orb) return;
    orb = next;
    docked = !!orb && !preference.matches && pastHeader(false);
    settle();
  }

  function onScroll() {
    syncOrb();
    if (!orb || preference.matches || document.hidden) return;
    const next = pastHeader(docked);
    if (next === docked) return;
    docked = next;
    fly(orb, next);
  }

  function onPreference() {
    arrival?.cancel();
    docked = !!orb && !preference.matches && pastHeader(false);
    settle();
  }

  const changes = new MutationObserver(syncOrb);
  changes.observe(screen, { childList: true, subtree: true });
  const visibility = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
    if (!entry || inView === entry.isIntersecting) return;
    inView = entry.isIntersecting;
    idle();
  }, { root: scroller });
  visibility?.observe(hero);
  const onVisibility = () => {
    if (document.hidden) settle();
    else idle();
  };
  scroller.addEventListener('scroll', onScroll, { passive: true });
  preference.addEventListener('change', onPreference);
  document.addEventListener('visibilitychange', onVisibility);
  syncOrb();
  idle();
  return () => {
    scroller.removeEventListener('scroll', onScroll);
    preference.removeEventListener('change', onPreference);
    document.removeEventListener('visibilitychange', onVisibility);
    changes.disconnect();
    visibility?.disconnect();
    window.clearTimeout(idleTimer);
    arrival?.cancel();
    stopFlight();
    hero.style.visibility = '';
  };
}
