<!-- History tab: all service records, newest first, with filters, a CSV download and a
     button to log a new one. Each row opens the record to view, edit or delete. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import ServiceList from '#lib/components/ServiceList.svelte';
	import { SERVICE_TYPES, SERVICE_TYPE_LABELS } from '#lib/schedule-types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const filtered = $derived(Object.values(data.filters).some(Boolean));
	const base = $derived(resolve('/assets/[id]/history', { id: data.asset.id }));
</script>

<svelte:head><title>History · {data.asset.name} · {APP_NAME}</title></svelte:head>

<div class="heading">
	<h1 class="page-title">Service history</h1>
	{#if canEdit}
		<a class="button" href={resolve('/assets/[id]/service/new', { id: data.asset.id })}>
			Log service
		</a>
	{/if}
</div>

<details class="panel padded filters" open={filtered}>
	<summary>Filter{filtered ? ' (on)' : ''}</summary>
	<form method="GET" class="filter-form">
		<label class="label">
			From <input type="date" name="from" value={data.filters.from ?? ''} />
		</label>
		<label class="label">To <input type="date" name="to" value={data.filters.to ?? ''} /></label>
		<label class="label">
			Kind
			<select name="type" value={data.filters.type ?? ''}>
				<option value="">Any</option>
				{#each SERVICE_TYPES as t (t)}<option value={t}>{SERVICE_TYPE_LABELS[t]}</option>{/each}
			</select>
		</label>
		<label class="label">
			Tag
			<input name="tag" list="history-tags" value={data.filters.tag ?? ''} />
			<datalist id="history-tags">
				{#each data.tagOptions as t (t)}<option value={t}></option>{/each}
			</datalist>
		</label>
		<div class="button-row">
			<button class="button secondary">Apply</button>
			{#if filtered}<a class="link-button" href={base}>Clear</a>{/if}
		</div>
	</form>
</details>

<section class="panel">
	{#if data.records.length === 0}
		<div class="panel-row muted">
			{filtered
				? 'Nothing matches these filters.'
				: 'No service logged yet. Past services can be back-dated.'}
		</div>
	{:else}
		<ServiceList
			assetId={data.asset.id}
			records={data.records}
			datePref={data.user?.prefDateFormat ?? 'auto'}
			locale={data.locale}
		/>
	{/if}
</section>

<p>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<a href="{resolve('/assets/[id]/history.csv', { id: data.asset.id })}{data.query}" download>
		Download CSV
	</a>
</p>

<style>
	.heading {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		margin-bottom: 1rem;
	}
	.heading h1 {
		margin: 0;
	}
	.filters {
		margin-bottom: 1rem;
	}
	summary {
		cursor: pointer;
		color: var(--action);
		min-height: var(--tap);
		display: flex;
		align-items: center;
	}
	.filter-form {
		display: grid;
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
		margin-top: 0.5rem;
	}
	.filter-form .button-row {
		grid-column: 1 / -1;
	}
</style>
