// Shared form-action code for uploading and deleting files, used on the service record,
// expense and Files pages. Editors and owners only.

import { normalizeTags } from '../tags.ts';
import { requireAsset } from './access.ts';
import { addAttachments, deleteAttachment } from './attachments.ts';
import { getConfig } from './config.ts';
import { getDb } from './db/index.ts';
import { UserError } from './errors.ts';
import { requireUser } from './guards.ts';

/** Saves the files in a form's "files" field. Returns a message to show, or null on success. */
export async function uploadFromForm(
	locals: App.Locals,
	formData: FormData,
	target: {
		assetId: string;
		serviceRecordId?: string;
		expenseId?: string;
		projectCardId?: string;
		inspectionResultId?: string;
	}
): Promise<{ uploadError: string } | { uploaded: number }> {
	const user = requireUser(locals);
	requireAsset(getDb(), user.id, target.assetId, 'editor');
	const files = formData.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
	if (files.length === 0) return { uploadError: 'Choose a file first.' };
	const tags = normalizeTags(
		typeof formData.get('tags') === 'string' ? (formData.get('tags') as string) : ''
	);
	try {
		const loaded = await Promise.all(
			files.map(async (f) => ({ name: f.name, bytes: Buffer.from(await f.arrayBuffer()) }))
		);
		const saved = await addAttachments(getDb(), getConfig().dataDir, target, loaded, tags);
		return { uploaded: saved.length };
	} catch (e) {
		if (e instanceof UserError) return { uploadError: e.message };
		throw e;
	}
}

export function deleteFromForm(locals: App.Locals, formData: FormData, assetId: string): void {
	const user = requireUser(locals);
	requireAsset(getDb(), user.id, assetId, 'editor');
	const id = formData.get('attachmentId');
	if (typeof id === 'string') deleteAttachment(getDb(), getConfig().dataDir, assetId, id);
}
