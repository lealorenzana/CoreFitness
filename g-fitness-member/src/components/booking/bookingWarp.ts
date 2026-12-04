import type { WarpCard } from '../ui/warp-carousel';
import type { CoachCard } from '../../services/coachDirectoryService';

type RGB = [number, number, number];
const mixRgb = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (c: RGB) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const BLACK: RGB = [0, 0, 0];
/** A theme colour (hex, rgb() or anything CSS reads) to RGB, through a 1px canvas. */
function toRgb(css: string, fallback: RGB): RGB {
  const cx = document.createElement('canvas').getContext('2d');
  if (!css || !cx) return fallback;
  cx.fillStyle = css;
  cx.fillRect(0, 0, 1, 1);
  const d = cx.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}
const WHITE: RGB = [255, 255, 255];
/** Where each card's colour blooms, kept off the words at top left and bottom left. */
const SPOTS: [number, number][] = [[0.85, 0.95], [0.7, 0.72], [0.95, 0.5], [0.5, 0.78]];

function meshFor(c: RGB, c2: RGB, v: number, light: boolean): string[] {
  const [bx, by] = SPOTS[v % SPOTS.length];
  const deep = mixRgb(c, BLACK, light ? 0.45 : 0.88);
  const body = light ? mixRgb(c, BLACK, 0.12) : c;
  const hi = mixRgb(c, WHITE, light ? 0.06 : 0.45);
  const tint = mixRgb(c2, BLACK, light ? 0.3 : 0.55);
  const out: string[] = [];
  for (let j = 0; j < 7; j++) for (let i = 0; i < 6; i++) {
    const x = i / 5, y = j / 6;
    const t = Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / 0.2);
    const t2 = Math.exp(-((x - (1 - bx)) ** 2 + (y - 0.08) ** 2) / 0.1) * 0.45;
    let col = mixRgb(deep, body, t);
    if (t > 0.55) col = mixRgb(col, hi, ((t - 0.55) / 0.45) * 0.7);
    out.push(hex(mixRgb(col, tint, t2)));
  }
  return out;
}

function bookingTheme() {
  const root = document.documentElement;
  const light = root.dataset.mode === 'light';
  const css = getComputedStyle(root);
  const read = (name: string) => toRgb(css.getPropertyValue(name).trim(), [128, 128, 128]);
  const p = read(light ? '--color-primary-700' : '--color-primary');
  const s = read(light ? '--color-secondary-700' : '--color-secondary');
  const tones: RGB[] = [p, s, mixRgb(p, s, 0.5), light ? read('--color-primary-800') : mixRgb(p, WHITE, 0.3)];
  return { tones, light, stage: light ? css.getPropertyValue('--color-bg').trim() || '#f0f0f0' : '#000000' };
}

function paletteFor(ordinal: number, { tones, light }: ReturnType<typeof bookingTheme>) {
  const tone = tones[ordinal % tones.length];
  const other = tones[(ordinal + 1) % tones.length];
  return {
    glow: hex(tone),
    ink: hex(mixRgb(tone, WHITE, light ? 0.6 : 0.5)),
    ground: hex(mixRgb(tone, BLACK, light ? 0.6 : 0.85)),
    frame: hex(mixRgb(tone, WHITE, 0.5)),
    gem: hex(mixRgb(other, WHITE, 0.15)),
    mesh: meshFor(tone, other, ordinal, light),
  };
}

export function bookingCoachPalette(ordinal: number) {
  return paletteFor(Math.max(0, ordinal), bookingTheme());
}

export function bookingWarpCards(list: (Pick<CoachCard, 'name' | 'trainer' | 'rating'> & { ordinal: number })[], logo: string | null, ratingStatus?: string): { cards: WarpCard[]; stage: string } {
  const theme = bookingTheme();
  const cards = list.map((c, i): WarpCard => {
    const palette = paletteFor(c.ordinal, theme);
    const [first, ...rest] = c.name.trim().split(/\s+/);
    const years = c.trainer.years_experience ?? 0;
    const avg = c.rating?.average_stars ?? null;
    const initials = c.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
    // The tarot face (owner, 2026-12-04): what someone choosing a coach asks first, all read from the directory.
    const presence = c.trainer.presence && c.trainer.presence !== 'available' ? (c.trainer.presence === 'on_leave' ? 'On leave' : 'Away') : null;
    const count = c.rating?.rating_count ?? 0;
    const line = ratingStatus ?? (avg != null ? `★ ${avg.toFixed(1)} · ${count} ratings`
      : count ? `Not rated yet · ${count} ${count === 1 ? 'rating' : 'ratings'} so far` : 'Not rated yet');
    return {
      tarot: {
        label: 'Personal training', number: String(i + 1).padStart(2, '0'), name: c.name, initials,
        specialty: c.trainer.specialization ?? 'General training', line, cta: 'Choose this coach',
        badge: presence ?? undefined,
        ground: palette.ground, frame: palette.frame, gem: palette.gem,
      },
      back: { ground: palette.ground, frame: palette.frame, logo: logo ?? undefined },
      title: rest.length ? `${first}\n${rest.join(' ')}` : first,
      value: years > 0 ? String(years) : avg != null ? avg.toFixed(1) : initials,
      unit: years > 0 ? (years === 1 ? 'yr' : 'yrs') : avg != null ? '/5' : undefined,
      footer: c.trainer.specialization ?? 'General training',
      detail: i % 2 ? 'wave' : 'ring',
      image: c.trainer.photo_url ?? undefined,
      mesh: palette.mesh,
      numeral: [palette.ink, '#ffffff'],
      accent: palette.ink,
      glow: palette.glow,
    };
  });
  return { cards, stage: theme.stage };
}
