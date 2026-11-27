<!-- Upload one or more files. On a phone the picker offers both the camera and the photo
     library (no "capture" attribute). Sizes are checked in the browser before sending. -->
<script lang="ts">
	import { enhance } from '$app/forms';

	let {
		action = '?/upload',
		error = null,
		tagOptions = []
	}: { action?: string; error?: string | null; tagOptions?: string[] } = $props();

	// Matches the server's limits: 125 MB per file, 130 MB per upload (BODY_SIZE_LIMIT).
	const FILE_LIMIT = 125 * 1024 * 1024;
	const TOTAL_LIMIT = 130 * 1024 * 1024;

	let problem = $state<string | null>(null);
	let busy = $state(false);
	const listId = `tags-${Math.random().toString(36).slice(2)}`;

	function check(input: HTMLInputElement): string | null {
		const files = [...(input.files ?? [])];
		const big = files.find((f) => f.size > FILE_LIMIT);
		if (big) return `${big.name} is larger than 125 MB.`;
		if (files.reduce((s, f) => s + f.size, 0) > TOTAL_LIMIT)
			return 'Too much at once. Upload fewer files at a time (130 MB total).';
		return null;
	}
</script>

<form
	method="POST"
	{action}
	enctype="multipart/form-data"
	class="upload"
	use:enhance={({ formElement, cancel }) => {
		problem = check(formElement.querySelector('input[type=file]') as HTMLInputElement);
		if (problem) return cancel();
		busy = true;
		return async ({ update }) => {
			await update();
			busy = false;
		};
	}}
>
	<label class="label">
		Add files
		<input
			type="file"
			name="files"
			multiple
			required
			accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,application/pdf"
		/>
	</label>
	<div class="row">
		<input
			name="tags"
			list={listId}
			placeholder="Tags (optional)"
			aria-label="Tags for these files"
		/>
		<datalist id={listId}>
			{#each tagOptions as t (t)}<option value={t}></option>{/each}
		</datalist>
		<button class="button secondary" disabled={busy}>{busy ? 'Uploading…' : 'Upload'}</button>
	</div>
	<p class="hint">
		Photos (JPEG, PNG, WebP, iPhone HEIC) and PDFs, up to 125 MB each. Location data is removed from
		photos.
	</p>
	{#if problem || error}<p class="form-message" role="alert">{problem ?? error}</p>{/if}
</form>

<style>
	.upload {
		display: grid;
		gap: 0.6rem;
		padding: 0.75rem 1rem 1rem;
	}
	.row {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.5rem;
	}
</style>
