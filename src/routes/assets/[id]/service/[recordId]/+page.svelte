<!-- A service record: what was done, when, at what reading. Editors can edit or delete it;
     the edit form opens on the same page. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import ServiceForm from '#lib/components/ServiceForm.svelte';
	import AttachmentList from '#lib/components/AttachmentList.svelte';
	import UploadFiles from '#lib/components/UploadFiles.svelte';
	import { formatDate, formatMeter, formatMoney, UNIT_SHORT } from '#lib/format.ts';
	import { tagList } from '#lib/tags.ts';
	import { SERVICE_TYPE_LABELS } from '#lib/schedule-types.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const here = $derived(
		resolve('/assets/[id]/service/[recordId]', { id: data.asset.id, recordId: data.record.id })
	);
	// The edit form stays open after a failed save; upload results do not open it.
	const editing = $derived(canEdit && (data.editing || Boolean(form && 'initial' in form)));
</script>

<svelte:head>
	<title
		>Service {formatDate(data.record.date, datePref, data.locale)} · {data.asset.name} · {APP_NAME}</title
	>
</svelte:head>

<p><a href={resolve('/assets/[id]/history', { id: data.asset.id })}>‹ History</a></p>
<h1 class="page-title">Service on {formatDate(data.record.date, datePref, data.locale)}</h1>
{#if data.warning}<p class="notice" role="status">Saved. {data.warning}</p>{/if}

{#if editing}
	{#key form}
		<ServiceForm
			items={data.items}
			meters={data.meters}
			initial={(form && 'initial' in form && form.initial) || data.initial}
			errors={form && 'errors' in form ? form.errors : {}}
			submitLabel="Save changes"
			today={data.today}
			action="?/save"
			currency={data.expense?.currency ?? data.user?.prefCurrency ?? 'USD'}
			tagOptions={data.tagOptions}
		/>
	{/key}
	<p><a href={here}>Cancel</a></p>
{:else}
	<section class="panel">
		<div class="panel-row">
			<span class="muted">Done by</span><span>
				{data.record.performedBy === 'shop' ? data.record.shopName || 'A shop' : 'Me'}
			</span>
		</div>
		{#each data.readings as r (r.meterId)}
			<div class="panel-row">
				<span class="muted">{r.meterName}</span><span class="num">
					{formatMeter(r.value, data.locale)}
					{UNIT_SHORT[r.unit]}
				</span>
			</div>
		{/each}
		{#if data.expense}
			<a
				class="panel-row row-link"
				href={resolve('/assets/[id]/expenses/[expenseId]', {
					id: data.asset.id,
					expenseId: data.expense.id
				})}
			>
				<span class="muted">Cost</span>
				<span>
					{formatMoney(data.expense.amountCents, data.expense.currency, data.locale)}
					<span class="muted">· {data.expense.category} ›</span>
				</span>
			</a>
		{/if}
		{#if data.record.tags}
			<div class="panel-row">
				<span class="muted">Tags</span>
				<span>
					{tagList(data.record.tags)
						.map((t) => `#${t}`)
						.join(' ')}
				</span>
			</div>
		{/if}
	</section>

	<h2 class="panel-heading">Work done</h2>
	<section class="panel">
		{#each data.lines as line (line.id)}
			<div class="panel-row line">
				<div>
					<div>{line.description}</div>
					{#if line.parts}<div class="hint">{line.parts}</div>{/if}
				</div>
				<span class="muted">{SERVICE_TYPE_LABELS[line.type]}</span>
			</div>
		{/each}
	</section>

	{#if data.record.notes}
		<h2 class="panel-heading">Notes</h2>
		<section class="panel padded notes">{data.record.notes}</section>
	{/if}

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
		<div class="button-row">
			<a class="button secondary" href="{here}?edit">Edit</a>
			<form
				method="POST"
				action="?/delete"
				use:enhance={({ cancel }) => {
					if (
						!confirm(
							'Delete this service record? Its readings are deleted too, and the schedule recalculates.'
						)
					)
						cancel();
				}}
			>
				<button class="button danger">Delete</button>
			</form>
		</div>
	{/if}
{/if}

<style>
	.num {
		font-variant-numeric: tabular-nums;
	}
	.line {
		align-items: flex-start;
	}
	.row-link {
		color: var(--text);
		text-decoration: none;
	}
	.notes {
		white-space: pre-wrap;
		margin-bottom: 1.5rem;
	}
</style>
