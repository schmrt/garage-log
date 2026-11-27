<!-- Add vehicle form: pick a type from pictures, give it a name and its current reading.
     Choosing a boat or equipment switches the unit to hours automatically. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import {
		ASSET_TYPES,
		ASSET_TYPE_LABELS,
		defaultUnitFor,
		type AssetType,
		type MeterUnit
	} from '#lib/asset-types.ts';
	import FallbackArt from '#lib/components/FallbackArt.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errorFor = (name: string) => form?.errors?.[name];

	// svelte-ignore state_referenced_locally
	let type = $state<AssetType>((form?.values?.type as AssetType) ?? 'car');
	// svelte-ignore state_referenced_locally
	let unit = $state<MeterUnit>(
		(form?.values?.meterUnit as MeterUnit) ?? defaultUnitFor('car', data.distanceUnit)
	);

	function pickType(next: AssetType) {
		type = next;
		unit = defaultUnitFor(next, data.distanceUnit);
	}

	const readingLabel = $derived(unit === 'h' ? 'Current hours' : 'Current mileage');
	let busy = $state(false);
</script>

<svelte:head><title>Add vehicle · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/')}>‹ Garage</a></p>
<h1 class="page-title">Add vehicle</h1>

<form
	method="POST"
	class="form"
	use:enhance={() => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
		};
	}}
>
	<fieldset class="types">
		<legend class="label">Type</legend>
		{#each ASSET_TYPES as option (option)}
			<label class="type" class:selected={type === option}>
				<input
					type="radio"
					name="type"
					value={option}
					checked={type === option}
					onchange={() => pickType(option)}
					class="visually-hidden"
				/>
				<span class="type-art"><FallbackArt type={option} seed={option} label="" /></span>
				<span class="type-name">{ASSET_TYPE_LABELS[option]}</span>
			</label>
		{/each}
		{#if errorFor('type')}<span class="field-error">{errorFor('type')}</span>{/if}
	</fieldset>

	<section class="panel padded form">
		<label>
			Name
			<input
				name="name"
				required
				maxlength="80"
				placeholder="e.g. Blue Civic"
				value={form?.values?.name ?? ''}
			/>
			{#if errorFor('name')}<span class="field-error">{errorFor('name')}</span>{/if}
		</label>

		<div class="reading">
			<label>
				{readingLabel}
				<input
					name="meterValue"
					inputmode="decimal"
					autocomplete="off"
					required
					value={form?.values?.meterValue ?? ''}
				/>
				{#if errorFor('meterValue')}<span class="field-error">{errorFor('meterValue')}</span>{/if}
			</label>
			<label>
				Unit
				<select name="meterUnit" bind:value={unit}>
					<option value="mi">Miles</option>
					<option value="km">Kilometres</option>
					<option value="h">Hours</option>
				</select>
			</label>
		</div>
		<p class="hint">
			Readings are kept in the unit you choose here and are never converted. You can add a second
			meter, such as ride hours, later.
		</p>
	</section>

	<div class="button-row">
		<button class="button" disabled={busy}>Add to garage</button>
		<a class="link-button" href={resolve('/')}>Cancel</a>
	</div>
</form>

<style>
	.types {
		border: 0;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
		gap: 0.6rem;
	}
	.types legend {
		margin-bottom: 0.5rem;
	}
	.type {
		display: grid;
		background: var(--panel);
		border-radius: 10px;
		overflow: hidden;
		cursor: pointer;
		/* A ring, not a coloured border stripe, marks the choice. */
		box-shadow: 0 0 0 2px transparent;
	}
	.type.selected {
		box-shadow: 0 0 0 2px var(--action);
	}
	.type:has(input:focus-visible) {
		outline: 2px solid var(--action);
		outline-offset: 2px;
	}
	.type-art {
		aspect-ratio: 16 / 9;
	}
	.type-name {
		padding: 0.35rem 0.5rem 0.5rem;
		font-size: 0.9rem;
		color: var(--text);
		text-align: center;
	}
	.reading {
		display: grid;
		grid-template-columns: 2fr 1fr;
		gap: 0.75rem;
	}
</style>
