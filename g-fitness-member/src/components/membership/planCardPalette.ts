import type { WarpCard } from '../ui/WarpCarousel';
type RGB = [number, number, number];
const blend = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as RGB;
const rgb = (c: RGB) => `rgb(${c.join(', ')})`;
/** Monochromatic finishes derived from the owner's actual two theme colors. */
export function planCardPalette(tier: string, price: number, name: string, primary: RGB, secondary: RGB): Pick<WarpCard, 'mesh' | 'numeral' | 'glow' | 'accent'> {
  const black: RGB = [8, 10, 12], white: RGB = [255, 255, 255];
  if (price === 0 || tier === 'free') return {
    mesh: Array(6).fill(rgb(blend(black, primary, .28))), numeral: ['#ffffff', '#ffffff'], glow: rgb(blend(black, primary, .4)), accent: rgb(blend(primary, white, .7)),
  };
  const premium = tier === 'premium' || /premium/i.test(name);
  const base = premium ? primary : tier === 'freemium' ? secondary : blend(primary, secondary, .4);
  return {
    mesh: [rgb(blend(black, base, .32)), rgb(blend(black, base, .68)), rgb(base), rgb(blend(base, white, premium ? .5 : .28)), rgb(blend(black, base, .72)), rgb(blend(black, base, .38))],
    numeral: ['#ffffff', rgb(blend(base, white, .8))], glow: rgb(blend(base, white, .2)), accent: rgb(blend(base, white, .65)),
  };
}
