// The web app manifest, so the site can be added to a phone's home screen and open full-screen.
// Built here rather than as a static file so the name comes from APP_NAME, defined in one place.

import { APP_NAME } from '#lib/app-info.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () =>
	new Response(
		JSON.stringify({
			name: APP_NAME,
			short_name: APP_NAME,
			start_url: '/',
			scope: '/',
			display: 'standalone',
			// Matches the light page background; the app follows the device's theme once open.
			background_color: '#f2f2f7',
			theme_color: '#f2f2f7',
			icons: [
				{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
				{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
				{ src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
			]
		}),
		{
			headers: {
				'content-type': 'application/manifest+json',
				'cache-control': 'public, max-age=3600'
			}
		}
	);
