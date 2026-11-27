<!-- History tab: all service records, newest first, with a button to log a new one. -->
<!-- Each row opens the record to view, edit or delete. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import ServiceList from '#lib/components/ServiceList.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
</script>

<svelte:head><title>History · {data.asset.name} · {APP_NAME}</title></svelte:head>

<div class="heading">
	<h1 class="page-title">Service history</h1>
	{#if canEdit}<a class="button" href={resolve('/assets/[id]/service/new', { id: data.asset.id })}>
			Log service
		</a>{/if}
</div>

<section class="panel">
	{#if data.records.length === 0}
		<div class="panel-row muted">No service logged yet. Past services can be back-dated.</div>
	{:else}
		<ServiceList
			assetId={data.asset.id}
			records={data.records}
			datePref={data.user?.prefDateFormat ?? 'auto'}
			locale={data.locale}
		/>
	{/if}
</section>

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
</style>
