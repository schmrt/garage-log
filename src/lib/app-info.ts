// App name and version, defined once so the app is easy to rename.
// Safe to import from both server and browser code.

import pkg from '../../package.json' with { type: 'json' };

/** Placeholder name (see Open questions in docs/REQUIREMENTS.md). Change it here only. */
export const APP_NAME = 'Garage Log';

/** Comes from package.json so the changelog, Docker tag and export manifest agree. */
export const APP_VERSION: string = pkg.version;
