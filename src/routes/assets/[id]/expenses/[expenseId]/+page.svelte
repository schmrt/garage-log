<!-- One expense: amount and details at the top, its files, then the edit form and delete
     for editors. A service's cost links back to its service record. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import AttachmentList from '#lib/components/AttachmentList.svelte';
	import ExpenseForm from '#lib/components/ExpenseForm.svelte';
	import UploadFiles from '#lib/components/UploadFiles.svelte';
	import { centsToInput, formatDate, formatMoney } from '#lib/format.ts';
	import { SERVICE_TYPE_LABELS } from '#lib/schedule-types.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const e = $derived(data.expense);
	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const initial = $derived({
		date: e.date,
		amountCents: centsToInput(e.amountCents),
		category: e.category,
		vendor: e.vendor,
		note: e.note,
		type: e.type ?? '',
		tags: e.tags
	});
	const failed = $derived(form && 'errors' in form ? form : null);
</script>

<svelte:head><title>{e.category} · {data.asset.name} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/assets/[id]/expenses', { id: data.asset.id })}>‹ Expenses</a></p>
<h1 class="page-title">{formatMoney(e.amountCents, e.currency, data.locale)}</h1>
<p class="muted">
	{e.category}{e.vendor ? ` · ${e.vendor}` : ''} · {formatDate(e.date, datePref, data.locale)}
	{#if e.type}· {SERVICE_TYPE_LABELS[e.type]}{/if}
</p>
{#if data.warning}<p class="notice" role="status">{data.warning}</p>{/if}
{#if form && 'done' in form && form.done}<p class="muted" role="status">{form.done}</p>{/if}

{#if e.serviceRecordId && data.serviceDate}
	<p class="hint">
		This is the cost of the
		<a
			href={resolve('/assets/[id]/service/[recordId]', {
				id: data.asset.id,
				recordId: e.serviceRecordId
			})}
		>
			service on {formatDate(data.serviceDate, datePref, data.locale)}
		</a>. Its date and vendor follow the service record.
	</p>
{/if}
{#if e.fuelEntryId}
	<p class="hint">
		This is the cost of a
		<a href={resolve('/assets/[id]/fuel/[entryId]', { id: data.asset.id, entryId: e.fuelEntryId })}>
			fill-up
		</a>. Editing the fill-up updates this expense.
	</p>
{/if}
{#if e.note}<section class="panel padded note">{e.note}</section>{/if}

<h2 class="panel-heading">Files</h2>
<section class="panel">
	<AttachmentList files={data.files} canDelete={canEdit} />
	{#if data.files.length === 0 && !canEdit}<div class="panel-row muted">No files.</div>{/if}
	{#if canEdit}
		<UploadFiles
			tagOptions={data.tagOptions}
			error={form && 'uploadError' in form ? form.uploadError : null}
		/>
	{/if}
</section>

{#if canEdit}
	<h2 class="panel-heading">Edit</h2>
	{#key e.updatedAt}
		<ExpenseForm
			initial={failed?.values ?? initial}
			errors={failed?.errors ?? {}}
			categories={data.categories}
			tagOptions={data.tagOptions}
			currency={e.currency}
			today={data.today}
			submitLabel="Save changes"
			action="?/save"
		/>
	{/key}
	<form
		method="POST"
		action="?/delete"
		class="delete"
		use:enhance={({ cancel }) => {
			if (!confirm('Delete this expense and its own files?')) cancel();
		}}
	>
		<button class="button danger">Delete expense</button>
	</form>
{/if}

<style>
	.note {
		white-space: pre-wrap;
		margin-bottom: 1.5rem;
	}
	.delete {
		margin-top: 1.5rem;
	}
</style>
