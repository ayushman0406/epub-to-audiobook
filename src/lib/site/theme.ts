/** The looks of the site, one for each part of the day. */
export const THEMES = ['day', 'sunset', 'night'] as const;
export type Theme = (typeof THEMES)[number];

export const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme);

/** The theme for an hour of the visitor's own clock, 0 to 23. */
export function themeAt(hour: number): Theme {
  if (hour >= 6 && hour < 17) return 'day';
  return hour >= 17 && hour < 20 ? 'sunset' : 'night';
}

/** Where the browser keeps the theme picked at the foot of a page. There's nothing there while the site follows the clock. */
export const THEME_KEY = 'theme';

/** The colour of each theme's sky, `--sky` in global.css, for the browser's own bar. */
export const SKY: Record<Theme, string> = { day: '#1B3C9C', sunset: '#3A1C5C', night: '#0A1130' };
