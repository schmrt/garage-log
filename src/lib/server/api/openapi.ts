// The OpenAPI description served at /api/v1/openapi.json. Request bodies are generated from the
// same zod schemas the endpoints check with, so the document cannot drift from the code.

import { z } from 'zod';
import { APP_NAME, APP_VERSION } from '../../app-info.ts';
import { readingBody, serviceBody } from './v1.ts';

function body(schema: z.ZodType) {
	const { $schema: _ignored, ...json } = z.toJSONSchema(schema, { io: 'input' }) as Record<
		string,
		unknown
	>;
	void _ignored;
	return { required: true, content: { 'application/json': { schema: json } } };
}

const error = { $ref: '#/components/responses/Error' };
const idParam = {
	name: 'id',
	in: 'path',
	required: true,
	description: 'Asset ID (a UUID, shown in the asset page address).',
	schema: { type: 'string' }
};

const dueState = { type: 'string', enum: ['ok', 'due_soon', 'overdue', 'done'] };
const meterSummary = {
	type: ['object', 'null'],
	properties: {
		name: { type: 'string' },
		unit: { type: 'string', enum: ['mi', 'km', 'h'] },
		value: { type: ['number', 'null'] }
	}
};
const assetSummary = {
	type: 'object',
	properties: {
		id: { type: 'string' },
		name: { type: 'string' },
		type: { type: 'string' },
		year: { type: ['integer', 'null'] },
		make: { type: 'string' },
		model: { type: 'string' },
		status: { type: 'string', enum: ['active', 'archived', 'sold'] },
		role: { type: 'string', enum: ['owner', 'editor', 'viewer'] },
		meter: meterSummary,
		due: {
			type: 'object',
			properties: { state: dueState, item: { type: ['string', 'null'] } }
		}
	}
};
const dueItem = {
	type: 'object',
	properties: {
		id: { type: 'string' },
		name: { type: 'string' },
		category: { type: 'string' },
		state: dueState,
		meter: {
			type: ['object', 'null'],
			properties: {
				id: { type: 'string' },
				name: { type: 'string' },
				unit: { type: 'string' },
				dueAt: { type: ['number', 'null'] },
				remaining: { type: ['number', 'null'], description: 'Negative when overdue.' },
				estimatedDate: { type: ['string', 'null'], format: 'date' }
			}
		},
		time: {
			type: ['object', 'null'],
			properties: {
				dueDate: { type: 'string', format: 'date' },
				daysRemaining: { type: 'integer', description: 'Negative when overdue.' }
			}
		}
	}
};

export function openApiDocument(serverUrl: string | null) {
	return {
		openapi: '3.1.0',
		info: {
			title: `${APP_NAME} API`,
			version: APP_VERSION,
			description:
				'Read due maintenance and add mileage or service from scripts and Home Assistant. ' +
				'Create a token under Account → API tokens and send it as "Authorization: Bearer glt_…". ' +
				"A token has exactly its user's permissions."
		},
		servers: [{ url: `${serverUrl ?? ''}/api/v1` }],
		security: [{ bearer: [] }],
		components: {
			securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
			responses: {
				Error: {
					description: 'Something went wrong; the message says what.',
					content: {
						'application/json': {
							schema: { type: 'object', properties: { message: { type: 'string' } } }
						}
					}
				}
			}
		},
		paths: {
			'/assets': {
				get: {
					summary: 'List assets with their due status',
					parameters: [
						{
							name: 'include',
							in: 'query',
							description: '"inactive" also lists archived and sold assets.',
							schema: { type: 'string', enum: ['inactive'] }
						}
					],
					responses: {
						'200': {
							description: 'Assets in the garage order.',
							content: {
								'application/json': {
									schema: {
										type: 'object',
										properties: { assets: { type: 'array', items: assetSummary } }
									}
								}
							}
						},
						'401': error
					}
				}
			},
			'/assets/{id}': {
				get: {
					summary: 'Get one asset with meters and schedule',
					parameters: [idParam],
					responses: {
						'200': {
							description: 'The asset.',
							content: {
								'application/json': {
									schema: {
										allOf: [
											assetSummary,
											{
												type: 'object',
												properties: {
													meters: { type: 'array', items: { type: 'object' } },
													schedule: { type: 'array', items: dueItem }
												}
											}
										]
									}
								}
							}
						},
						'401': error,
						'404': error
					}
				}
			},
			'/due': {
				get: {
					summary: 'Items due soon or overdue, with counts',
					description:
						'For a Home Assistant REST sensor: value_template "{{ value_json.overdueCount }}".',
					responses: {
						'200': {
							description: 'Most urgent first.',
							content: {
								'application/json': {
									schema: {
										type: 'object',
										properties: {
											overdueCount: { type: 'integer' },
											dueSoonCount: { type: 'integer' },
											items: { type: 'array', items: dueItem }
										}
									}
								}
							}
						},
						'401': error
					}
				}
			},
			'/assets/{id}/readings': {
				post: {
					summary: 'Add a meter reading',
					description:
						'Uses the primary meter unless meterId is given; the date defaults to today.',
					parameters: [idParam],
					requestBody: body(readingBody),
					responses: {
						'201': {
							description:
								'Saved. "warning" is set when the value is lower than an earlier reading.'
						},
						'400': error,
						'401': error,
						'403': error,
						'404': error
					}
				}
			},
			'/assets/{id}/service': {
				post: {
					summary: 'Log a service record',
					description:
						'Each item either completes a schedule item (scheduleItemId) or is free text. A cost creates the linked expense.',
					parameters: [idParam],
					requestBody: body(serviceBody),
					responses: {
						'201': { description: 'Saved.' },
						'400': error,
						'401': error,
						'403': error,
						'404': error
					}
				}
			}
		}
	};
}
