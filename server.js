// Production entry point: starts a plain HTTP server around the built SvelteKit app.
// Run with `node server.js` after `npm run build` (the Docker image does this).

// Why this file exists instead of `node build`:
// SvelteKit compares a form post's Origin header with the address it thinks it is served
// from. Without a fixed ORIGIN, adapter-node assumes every request is https://, which would
// reject every form on plain-HTTP tailnet addresses. Here we tell it the real protocol:
// "http" for direct requests, or whatever a proxy such as `tailscale serve` reports in
// X-Forwarded-Proto. That lets any host name work (tailnet IP, MagicDNS, LAN address)
// while cross-site protection stays on.

import http from 'node:http';

process.env.PROTOCOL_HEADER = 'x-forwarded-proto';
// ORIGIN would pin the app to one address, which is what we are avoiding.
delete process.env.ORIGIN;
// No global body limit here: hooks.server.ts allows 130 MB per request (125 MB files plus form
// overhead), except the import upload, which streams to disk and has its own, larger cap.
process.env.BODY_SIZE_LIMIT = 'Infinity';

const { handler } = await import('./build/handler.js');

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';

const server = http.createServer((req, res) => {
	if (!req.headers['x-forwarded-proto']) req.headers['x-forwarded-proto'] = 'http';
	handler(req, res, () => {
		res.writeHead(404).end('Not found');
	});
});

server.listen(port, host, () => {
	console.log(`Listening on http://${host}:${port}`);
});

// Docker sends SIGTERM on `docker compose down`; finish open requests, then exit.
/** @param {string} signal */
function shutdown(signal) {
	console.log(`${signal} received, shutting down.`);
	server.close(() => process.exit(0));
	server.closeIdleConnections();
	setTimeout(() => process.exit(0), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
