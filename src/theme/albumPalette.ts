/**
 * Colours for the experimental album art theme, built from one colour of the
 * cover. Only the app's own panels and accent change: the map, the yellow
 * highlight and the red and green call colours stay as they are.
 */

type Rgb = [number, number, number];

function parse(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return null;
  const value = parseInt(match[1], 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

function hueAndSaturation([r, g, b]: Rgb): [number, number] {
  const max = Math.max(r, g, b);
  const span = max - Math.min(r, g, b);
  if (span === 0) return [0, 0];
  const sixth = max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return [sixth * 60, span / max];
}

function hsl(hue: number, saturation: number, lightness: number) {
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

export function contrast(first: string, second: string) {
  const luminance = (hex: string) => {
    const [r, g, b] = (parse(hex) ?? [0, 0, 0]).map((value) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high, low] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

/** Lightens or darkens a colour until it can be read on the given background. */
function readable(hue: number, saturation: number, start: number, step: number, on: string) {
  let lightness = start;
  while (contrast(hsl(hue, saturation, lightness), on) < 4.5 && lightness > 0.05 && lightness < 0.95) {
    lightness += step;
  }
  return hsl(hue, saturation, lightness);
}

/** Null when the colour is unusable, so the normal theme stays. */
export function albumColors(accent: string, mode: 'dark' | 'light') {
  const rgb = parse(accent);
  if (!rgb) return null;
  const [hue, strength] = hueAndSaturation(rgb);
  if (strength === 0) return null;
  const tone = Math.min(0.55, Math.max(0.3, strength * 0.6));
  const vivid = Math.min(0.85, Math.max(0.55, strength));
  const dark = mode === 'dark';
  const surface = (darkL: number, lightL: number) => hsl(hue, tone, dark ? darkL : lightL);

  const surfaces = {
    background: surface(0.09, 0.95),
    surface: surface(0.09, 0.95),
    surfaceDim: surface(0.06, 0.9),
    surfaceBright: surface(0.26, 0.99),
    surfaceContainerLowest: surface(0.07, 0.93),
    surfaceContainerLow: surface(0.12, 0.98),
    surfaceContainer: surface(0.15, 0.98),
    surfaceContainerHigh: surface(0.2, 0.92),
    surfaceContainerHighest: surface(0.25, 0.88),
    surfaceVariant: surface(0.27, 0.82),
    outlineVariant: surface(0.28, 0.82),
  };
  // Judged against the surface hardest to read on.
  const worst = surfaces.surfaceContainerHighest;
  const primary = readable(hue, vivid, dark ? 0.66 : 0.4, dark ? 0.02 : -0.02, worst);
  const onPrimary = dark ? hsl(hue, tone, 0.08) : '#ffffff';
  const onSurface = dark ? '#f8fafc' : hsl(hue, tone, 0.12);

  return {
    ...surfaces,
    primary,
    onPrimary,
    primaryContainer: surface(0.32, 0.85),
    onPrimaryContainer: onSurface,
    tertiary: primary,
    onBackground: onSurface,
    onSurface,
    onSurfaceVariant: hsl(hue, tone * 0.5, dark ? 0.84 : 0.25),
    outline: hsl(hue, tone * 0.5, dark ? 0.66 : 0.42),
  };
}
