<!-- A grid of attached files: image thumbnails that open full size in a viewer, and PDFs
     that open in a new tab. Editors see a delete button on each. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { tagList } from '#lib/tags.ts';

	type File = {
		id: string;
		fileName: string;
		mimeType: string;
		sizeBytes: number;
		hasThumbnail: boolean;
		tags: string;
	};

	let {
		files,
		canDelete = false,
		deleteAction = '?/deleteFile'
	}: { files: File[]; canDelete?: boolean; deleteAction?: string } = $props();

	let viewer: HTMLDialogElement | undefined = $state();
	let viewing = $state<File | null>(null);

	function open(file: File) {
		viewing = file;
		viewer?.showModal();
	}

	function size(bytes: number): string {
		if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
		return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
	}
</script>

{#if files.length > 0}
	<ul class="files">
		{#each files as file (file.id)}
			<li>
				{#if file.mimeType.startsWith('image/')}
					<button
						type="button"
						class="thumb"
						onclick={() => open(file)}
						aria-label="View {file.fileName}"
					>
						<img src="/files/{file.id}/thumb" alt="" loading="lazy" />
					</button>
				{:else}
					<a
						class="thumb pdf"
						href={resolve('/files/[attachmentId]/[variant]', {
							attachmentId: file.id,
							variant: 'original'
						})}
						target="_blank"
						rel="noopener"
					>
						<span aria-hidden="true">PDF</span>
						<span class="visually-hidden">Open {file.fileName}</span>
					</a>
				{/if}
				<div class="meta">
					<span class="name" title={file.fileName}>{file.fileName}</span>
					<span class="hint">
						{size(file.sizeBytes)}
						{#each tagList(file.tags) as tag (tag)}· #{tag}{/each}
					</span>
				</div>
				{#if canDelete}
					<form
						method="POST"
						action={deleteAction}
						use:enhance={({ cancel }) => {
							if (!confirm(`Delete ${file.fileName}?`)) cancel();
						}}
					>
						<input type="hidden" name="attachmentId" value={file.id} />
						<button class="link-button delete" aria-label="Delete {file.fileName}">Delete</button>
					</form>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<dialog bind:this={viewer} onclose={() => (viewing = null)} aria-label="Image viewer">
	{#if viewing}
		<img src="/files/{viewing.id}/original" alt={viewing.fileName} />
		<div class="viewer-bar">
			<span class="name">{viewing.fileName}</span>
			<a
				href={resolve('/files/[attachmentId]/[variant]?download', {
					attachmentId: viewing.id,
					variant: 'original'
				})}
			>
				Download
			</a>
			<button type="button" class="link-button" onclick={() => viewer?.close()}>Close</button>
		</div>
	{/if}
</dialog>

<style>
	.files {
		list-style: none;
		margin: 0;
		padding: 0.75rem 1rem;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
		gap: 0.75rem;
	}
	li {
		display: grid;
		gap: 0.3rem;
		min-width: 0;
	}
	.thumb {
		aspect-ratio: 1;
		border: 0;
		padding: 0;
		border-radius: 8px;
		overflow: hidden;
		background: var(--page);
		cursor: zoom-in;
		display: grid;
		place-items: center;
		text-decoration: none;
	}
	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.pdf {
		color: var(--status-overdue);
		font-weight: 700;
		font-size: 1.1rem;
		cursor: pointer;
	}
	.meta {
		display: grid;
		min-width: 0;
	}
	.name {
		font-size: 0.85rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.delete {
		min-height: 2rem;
		font-size: 0.85rem;
		color: var(--status-overdue);
	}
	dialog {
		border: 0;
		padding: 0;
		background: #000;
		max-width: 100vw;
		max-height: 100vh;
		width: 100vw;
		height: 100vh;
	}
	dialog::backdrop {
		background: #000;
	}
	dialog img {
		width: 100%;
		height: calc(100% - 3.5rem);
		object-fit: contain;
		display: block;
	}
	.viewer-bar {
		display: flex;
		align-items: center;
		gap: 1rem;
		padding: 0 1rem;
		height: 3.5rem;
		color: #eee;
	}
	.viewer-bar .name {
		flex: 1;
	}
	.viewer-bar a,
	.viewer-bar button {
		color: #8ab4ff;
	}
</style>
