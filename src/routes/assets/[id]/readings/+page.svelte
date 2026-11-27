<!-- Readings tab: full list of meter readings, with add (for back-dating) and delete.
     Deleting asks for confirmation in the browser first. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { APP_NAME } from '#lib/app-info.ts';
	import UpdateMileage from '#lib/components/UpdateMileage.svelte';
	import { formatDate, formatMeter, UNIT_SHORT } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const SOURCE_LABELS: Record<string, string> = {
		manual: '',
		service: 'from service',
		fuel: 'from fill-up',
		integration: 'synced',
		api: 'via API'
	};
	let message = $state<string | null>(null);
</script>

<svelte:head><title>Readings · {data.asset.name} · {APP_NAME}</title></svelte:head>

<div class="heading">
	<h1 class="page-title">Readings</h1>
	{#if canEdit}
		<UpdateMileage
			meters={data.meters}
			today={data.today}
			onsaved={(w: string | null) => (message = w ?? 'Saved.')}
		/>
	{/if}
</div>
{#if message}<p class="notice" role="status">{message}</p>{/if}

<section class="panel">
	{#each data.readings as reading (reading.id)}
		<div class="panel-row">
			<div>
				<div class="num">
					{formatMeter(reading.value, data.locale)}
					{UNIT_SHORT[reading.unit]}
					{#if data.meters.length > 1}<span class="muted">· {reading.meterName}</span>{/if}
				</div>
				<div class="hint">
					{formatDate(reading.date, datePref, data.locale)}
					{#if SOURCE_LABELS[reading.source]}· {SOURCE_LABELS[reading.source]}{/if}
					{#if reading.note}· {reading.note}{/if}
				</div>
			</div>
			{#if canEdit}
				<form
					method="POST"
					action="?/deleteReading"
					use:enhance={({ cancel }) => {
						if (!confirm('Delete this reading?')) cancel();
					}}
				>
					<input type="hidden" name="readingId" value={reading.id} />
					<button class="link-button" aria-label="Delete reading">Delete</button>
				</form>
			{/if}
		</div>
	{:else}
		<div class="panel-row muted">No readings yet.</div>
	{/each}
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
	.num {
		font-variant-numeric: tabular-nums;
	}
</style>
