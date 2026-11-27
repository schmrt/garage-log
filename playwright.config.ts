// Settings for the browser tests in tests/e2e: they build the app, start it on port 4173
// with an empty throwaway data folder, and click through it in Chromium.

import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
	testDir: 'tests/e2e',
	// The tests share one fresh instance and build on each other (setup first), so run in order.
	fullyParallel: false,
	workers: 1,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? 'github' : 'list',
	use: {
		baseURL: `http://localhost:${PORT}`,
		trace: 'retain-on-failure',
		launchOptions: {
			// Use an installed Chromium when given (e.g. CHROMIUM_PATH=/usr/bin/chromium on Linux
			// distributions Playwright does not ship browsers for); otherwise Playwright's own.
			executablePath: process.env.CHROMIUM_PATH || undefined
		}
	},
	projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }],
	webServer: {
		// A clean data folder every run, so first-run setup is always shown.
		command: 'rm -rf .e2e-data && npm run build && node server.js',
		url: `http://localhost:${PORT}/healthz`,
		reuseExistingServer: false,
		timeout: 120_000,
		env: { PORT: String(PORT), DATA_DIR: '.e2e-data', TZ: 'UTC' }
	}
});
