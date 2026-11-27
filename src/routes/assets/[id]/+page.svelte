<!-- Asset Overview: hero image, name, year/make/model, the odometer with a one-tap update,
     other meters, and the latest readings. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import HeroImage from '#lib/components/HeroImage.svelte';
	import Odometer from '#lib/components/Odometer.svelte';
	import UpdateMileage from '#lib/components/UpdateMileage.svelte';
	import { formatDate, formatMeter, UNIT_SHORT } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const primary = $derived(data.meters[0]);
	const others = $derived(data.meters.slice(1));
	const subtitle = $derived(
		[data.asset.year, data.asset.make, data.asset.model].filter(Boolean).join(' ')
	);
	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');

	let message = $state<{ text: string; warning: boolean } | null>(null);
</script>

<svelte:head><title>{data.asset.name} · {APP_NAME}</title></svelte:head>

<header class="asset-header">
	<div class="hero"><HeroImage asset={data.asset} variant="full" /></div>
	<div class="titles">
		<h1>{data.asset.name}</h1>
		{#if subtitle}<p class="muted">{subtitle}</p>{/if}
		{#if data.ownerName}<p class="hint">
				Shared by {data.ownerName} · you can {data.role === 'editor' ? 'edit' : 'view'}
			</p>{/if}
		{#if data.asset.status !== 'active'}
			<p class="notice">
				{data.asset.status === 'sold' ? 'Sold' : 'Archived'} — no reminders are sent.
			</p>
		{/if}
	</div>
	{#if primary}
		<div class="meter-row">
			<Odometer value={primary.currentValue} unit={primary.unit} />
			{#if canEdit}
				<UpdateMileage
					meters={data.meters}
					today={data.today}
					onsaved={(warning: string | null) =>
						(message = warning
							? { text: warning, warning: true }
							: { text: 'Saved.', warning: false })}
				/>
			{/if}
		</div>
		{#if message}
			<p class={message.warning ? 'notice' : 'muted'} role="status">{message.text}</p>
		{/if}
	{/if}
</header>

{#if others.length > 0}
	<h2 class="panel-heading">Other meters</h2>
	<section class="panel">
		{#each others as meter (meter.id)}
			<div class="panel-row">
				<span>{meter.name}</span>
				<span class="muted num">
					{meter.currentValue == null
						? 'No reading'
						: `${formatMeter(meter.currentValue, data.locale)} ${UNIT_SHORT[meter.unit]}`}
				</span>
			</div>
		{/each}
	</section>
{/if}

<h2 class="panel-heading">Recent readings</h2>
<section class="panel">
	{#each data.recentReadings as reading (reading.id)}
		<div class="panel-row">
			<span>{formatDate(reading.date, datePref, data.locale)}</span>
			<span class="num">
				{formatMeter(reading.value, data.locale)}
				{UNIT_SHORT[reading.unit]}
				{#if data.meters.length > 1}<span class="muted">· {reading.meterName}</span>{/if}
			</span>
		</div>
	{:else}
		<div class="panel-row muted">No readings yet.</div>
	{/each}
	<a class="panel-row more" href={resolve('/assets/[id]/readings', { id: data.asset.id })}>
		All readings <span aria-hidden="true">›</span>
	</a>
</section>

<p class="hint">Maintenance schedules, service history and costs arrive in the next phases.</p>

<style>
	.asset-header {
		background: var(--panel);
		border-radius: var(--radius);
		overflow: hidden;
		margin-bottom: 1.5rem;
		padding-bottom: 1rem;
	}
	.hero {
		aspect-ratio: 16 / 9;
		max-height: 26rem;
		width: 100%;
	}
	/* Taller on phones so the photo is not a thin strip. The focal point keeps the subject in frame. */
	@media (max-width: 600px) {
		.hero {
			aspect-ratio: 4 / 3;
		}
	}
	.titles {
		padding: 0.9rem 1rem 0;
	}
	.titles h1 {
		font-size: 1.7rem;
		margin: 0;
	}
	.titles p {
		margin: 0.15rem 0 0;
	}
	.meter-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.9rem 1rem 0;
	}
	.asset-header > p {
		padding: 0.5rem 1rem 0;
		margin: 0;
	}
	.num {
		font-variant-numeric: tabular-nums;
	}
	.more {
		color: var(--action);
		text-decoration: none;
	}
</style>
