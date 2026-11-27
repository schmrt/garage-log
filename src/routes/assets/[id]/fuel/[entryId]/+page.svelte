<!-- One fill-up: its details for everyone, and the edit form and delete button for editors.
     The price lives on the linked fuel expense; editing it here or there changes the same value. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import FuelForm from '#lib/components/FuelForm.svelte';
	import { formatDate } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
</script>

<svelte:head><title>Fill-up · {data.asset.name} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/assets/[id]/fuel', { id: data.asset.id })}>‹ Fuel</a></p>
<h1 class="page-title">Fill-up on {formatDate(data.entry.date, datePref, data.locale)}</h1>
{#if form && 'done' in form}<p class="muted" role="status">{form.done}</p>{/if}
{#if data.expenseId}
	<p class="hint">
		Its cost is also listed under
		<a
			href={resolve('/assets/[id]/expenses/[expenseId]', {
				id: data.asset.id,
				expenseId: data.expenseId
			})}
		>
			Expenses
		</a>, where you can attach a receipt.
	</p>
{/if}

{#if canEdit}
	<FuelForm
		action="?/save"
		initial={form && 'values' in form && form.values
			? { ...data.values, ...form.values }
			: data.values}
		errors={form && 'errors' in form ? (form.errors ?? {}) : {}}
		meters={data.distanceMeters}
		currency={data.user?.prefCurrency ?? 'USD'}
		today={data.today}
		defaultVolumeUnit={data.entry.volumeUnit}
		submitLabel="Save changes"
	/>
	<form method="POST" action="?/delete" use:enhance class="button-row delete">
		<button class="button danger">Delete fill-up</button>
	</form>
{:else}
	<section class="panel padded">
		<p>Odometer {data.values.odometer}, {data.values.volume} ({data.entry.volumeUnit})</p>
		{#if data.entry.note}<p>{data.entry.note}</p>{/if}
	</section>
{/if}

<style>
	.delete {
		margin-top: 1rem;
	}
</style>
