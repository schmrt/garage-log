// Tests for reading environment variables into the app's configuration.
// Run with `npm test`.

import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseConfig } from './config.ts';

describe('parseConfig', () => {
	it('uses defaults when nothing is set', () => {
		const config = parseConfig({});
		expect(config.dataDir).toBe(path.resolve('./data'));
		expect(config.databaseFile).toBe(path.resolve('./data/garage-log.db'));
		expect(config.allowedOrigins).toEqual([]);
		expect(config.registration).toBe('invite');
		expect(config.cookieSecure).toBe('auto');
		expect(config.backupRetention).toBe(7);
		expect(config.baseUrl).toBeUndefined();
	});

	it('treats blank values as unset', () => {
		const config = parseConfig({ BASE_URL: '', BACKUP_RETENTION: '', REGISTRATION: '' });
		expect(config.baseUrl).toBeUndefined();
		expect(config.backupRetention).toBe(7);
		expect(config.registration).toBe('invite');
	});

	it('splits ALLOWED_ORIGINS and trims spaces and trailing slashes', () => {
		const config = parseConfig({
			ALLOWED_ORIGINS: 'http://garage:3000/, https://garage.tail1234.ts.net ,'
		});
		expect(config.allowedOrigins).toEqual(['http://garage:3000', 'https://garage.tail1234.ts.net']);
	});

	it('rejects bad values with a message naming the variable', () => {
		expect(() => parseConfig({ REGISTRATION: 'everyone' })).toThrow(/REGISTRATION/);
		expect(() => parseConfig({ BACKUP_RETENTION: '0' })).toThrow(/BACKUP_RETENTION/);
		expect(() => parseConfig({ BASE_URL: 'not a url' })).toThrow(/BASE_URL/);
		expect(() => parseConfig({ NOTIFY_TIME: '8am' })).toThrow(/NOTIFY_TIME/);
		expect(() => parseConfig({ NOTIFY_TIME: '24:00' })).toThrow(/NOTIFY_TIME/);
		expect(parseConfig({}).notifyTime).toBe('08:00');
		expect(parseConfig({ NOTIFY_TIME: '06:30' }).notifyTime).toBe('06:30');
	});
});
