<!-- Asset Overview: hero image, name, year/make/model, the odometer with a one-tap update,
     upcoming maintenance by urgency, recent service, and other meters. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import HeroImage from '#lib/components/HeroImage.svelte';
	import Odometer from '#lib/components/Odometer.svelte';
	import UpdateMileage from '#lib/components/UpdateMileage.svelte';
	import DueRow from '#lib/components/DueRow.svelte';
	import ServiceList from '#lib/components/ServiceList.svelte';
	import { formatMeter, formatMoney, UNIT_SHORT } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const primary = $derived(data.meters[0]);
	const others = $derived(data.meters.slice(1));
	const subtitle = $derived(
		[data.asset.year, data.asset.make, data.asset.model].filter(Boolean).join(' ')
	);
	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');

	let message = $state<{ text: string; warning: boolean } | null>(null);
	let showAll = $state(false);
	const UPCOMING_LIMIT = 6;
	const upcomingShown = $derived(showAll ? data.upcoming : data.upcoming.slice(0, UPCOMING_LIMIT));
	const doneHref = (itemId: string) =>
		`${resolve('/assets/[id]/service/new', { id: data.asset.id })}?items=${itemId}`;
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

<h2 class="panel-heading">Upcoming maintenance</h2>
<section class="panel">
	{#each upcomingShown as { item, due, meter } (item.id)}
		<DueRow
			name={item.name}
			{due}
			unit={meter?.unit ?? null}
			locale={data.locale}
			href={resolve('/assets/[id]/schedule/[itemId]', { id: data.asset.id, itemId: item.id })}
		>
			{#snippet actions()}
				<!-- doneHref() uses resolve() and adds ?items=. -->
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				{#if canEdit}<a class="link-button" href={doneHref(item.id)}>Mark done</a>{/if}
			{/snippet}
		</DueRow>
	{:else}
		<div class="panel-row muted">
			{data.hasSchedule ? 'Nothing coming up.' : 'No maintenance scheduled yet.'}
		</div>
	{/each}
	{#if data.upcoming.length > UPCOMING_LIMIT && !showAll}
		<button class="panel-row more link-button" onclick={() => (showAll = true)}>
			Show all {data.upcoming.length}
		</button>
	{/if}
	<a class="panel-row more" href={resolve('/assets/[id]/schedule', { id: data.asset.id })}>
		{data.hasSchedule ? 'Schedule' : 'Set up a schedule'} <span aria-hidden="true">›</span>
	</a>
</section>

<h2 class="panel-heading">Recent service</h2>
<section class="panel">
	{#if data.recentService.length === 0}
		<div class="panel-row muted">No service logged yet.</div>
	{:else}
		<ServiceList
			assetId={data.asset.id}
			records={data.recentService}
			datePref={data.user?.prefDateFormat ?? 'auto'}
			locale={data.locale}
		/>
	{/if}
	{#if canEdit}
		<a class="panel-row more" href={resolve('/assets/[id]/service/new', { id: data.asset.id })}>
			Log service <span aria-hidden="true">›</span>
		</a>
	{/if}
	<a class="panel-row more" href={resolve('/assets/[id]/history', { id: data.asset.id })}>
		Full history <span aria-hidden="true">›</span>
	</a>
</section>

{#if data.pinnedSpecs.length > 0}
	<h2 class="panel-heading">Specs</h2>
	<section class="panel">
		{#each data.pinnedSpecs as spec (spec.id)}
			<div class="panel-row spec">
				<span class="muted">{spec.label}</span>
				<span class="spec-value">{spec.value || '—'}</span>
			</div>
		{/each}
		<a class="panel-row" href={resolve('/assets/[id]/specs', { id: data.asset.id })}>All specs</a>
	</section>
{/if}

<h2 class="panel-heading">Costs</h2>
<section class="panel">
	{#each data.costs as c (c.currency)}
		<div class="costs">
			<div>
				<span class="hint">This year</span><span class="figure">
					{formatMoney(c.thisYear, c.currency, data.locale)}
				</span>
			</div>
			<div>
				<span class="hint">Lifetime</span><span class="figure">
					{formatMoney(c.lifetime, c.currency, data.locale)}
				</span>
			</div>
			<div>
				<span class="hint">
					Per {c.perUnit
						? c.perUnit.unit === 'h'
							? 'hour'
							: c.perUnit.unit === 'km'
								? 'kilometre'
								: 'mile'
						: 'mile'}
				</span>
				<span class="figure">
					{c.perUnit
						? new Intl.NumberFormat(data.locale, {
								style: 'currency',
								currency: c.currency,
								maximumFractionDigits: 3
							}).format(c.perUnit.cents / 100)
						: '—'}
				</span>
			</div>
		</div>
	{:else}
		<div class="panel-row muted">No expenses yet.</div>
	{/each}
	<a class="panel-row more" href={resolve('/assets/[id]/expenses', { id: data.asset.id })}>
		Expenses <span aria-hidden="true">›</span>
	</a>
</section>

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
	.spec {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.spec-value {
		font-weight: 600;
		text-align: right;
		overflow-wrap: anywhere;
	}
	.costs {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.5rem;
		padding: 0.75rem 1rem;
	}
	.costs > div {
		display: grid;
		gap: 0.1rem;
	}
	.figure {
		font-size: 1.15rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.num {
		font-variant-numeric: tabular-nums;
	}
	.more {
		color: var(--action);
		text-decoration: none;
		width: 100%;
		border-top: 0.5px solid var(--hairline);
	}
	/* The "Show all" button needs the same padding as the link rows. */
	button.more {
		padding: 0.65rem 1rem;
		text-align: left;
	}
</style>
