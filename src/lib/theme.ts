// The three theme choices (Auto, Light, Dark) and how they are stored in a cookie.
// Shared by the server hook and the toggle in the top bar.

export const THEMES = ['auto', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** Turns whatever was in the cookie into a valid theme, falling back to "auto". */
export function parseTheme(value: string | undefined): Theme {
	return THEMES.includes(value as Theme) ? (value as Theme) : 'auto';
}

/** Cookie string written by the browser when the user picks a theme (kept for one year). */
export function themeCookie(theme: Theme): string {
	return `theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
