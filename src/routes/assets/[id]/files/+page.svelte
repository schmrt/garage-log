<!-- Files tab: the asset's own files (manuals, photos) with an upload, then every file
     attached to its service records and expenses, each linking back to its record. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import AttachmentList from '#lib/components/AttachmentList.svelte';
	import UploadFiles from '#lib/components/UploadFiles.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
</script>

<svelte:head><title>Files · {data.asset.name} · {APP_NAME}</title></svelte:head>

<h1 class="page-title">Files</h1>

<h2 class="panel-heading">Manuals, photos and documents</h2>
<section class="panel">
	<AttachmentList files={data.own} canDelete={canEdit} />
	{#if data.own.length === 0}<div class="panel-row muted">None yet.</div>{/if}
	{#if canEdit}
		<UploadFiles
			tagOptions={data.tagOptions}
			error={form && 'uploadError' in form ? form.uploadError : null}
		/>
	{/if}
</section>

{#if data.onRecords.length > 0}
	<h2 class="panel-heading">On service records, expenses and projects</h2>
	<section class="panel">
		{#each data.onRecords as file (file.id)}
			<a
				class="panel-row row-link"
				href={file.serviceRecordId
					? resolve('/assets/[id]/service/[recordId]', {
							id: data.asset.id,
							recordId: file.serviceRecordId
						})
					: file.projectCardId
						? resolve('/assets/[id]/projects/[cardId]', {
								id: data.asset.id,
								cardId: file.projectCardId
							})
						: resolve('/assets/[id]/expenses/[expenseId]', {
								id: data.asset.id,
								expenseId: file.expenseId!
							})}
			>
				<span class="name">{file.fileName}</span>
				<span class="muted">
					{file.serviceRecordId ? 'Service' : file.projectCardId ? 'Project' : 'Expense'} ›
				</span>
			</a>
		{/each}
	</section>
{/if}

<style>
	.row-link {
		color: var(--text);
		text-decoration: none;
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		min-width: 0;
	}
</style>
