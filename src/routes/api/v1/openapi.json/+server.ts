// GET /api/v1/openapi.json: the API description, readable without a token so tools can load it.
// It holds no data, only the shape of each endpoint.

import { json } from '@sveltejs/kit';
import { openApiDocument } from '#lib/server/api/openapi.ts';
import { getConfig } from '#lib/server/config.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => json(openApiDocument(getConfig().baseUrl || null));
