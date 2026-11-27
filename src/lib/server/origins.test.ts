// Tests for the ALLOWED_ORIGINS check.
// Run with `npm test`.

import { describe, expect, it } from 'vitest';
import { isAllowedOrigin } from './origins.ts';

describe('isAllowedOrigin', () => {
	it('allows everything when the list is empty', () => {
		expect(isAllowedOrigin('http://anything:3000', [])).toBe(true);
	});

	it('allows only listed origins, ignoring case', () => {
		const allowed = ['http://garage:3000', 'https://garage.tail1234.ts.net'];
		expect(isAllowedOrigin('http://garage:3000', allowed)).toBe(true);
		expect(isAllowedOrigin('https://GARAGE.tail1234.ts.net', allowed)).toBe(true);
		expect(isAllowedOrigin('https://garage:3000', allowed)).toBe(false); // wrong protocol
		expect(isAllowedOrigin('http://evil.example', allowed)).toBe(false);
	});
});
