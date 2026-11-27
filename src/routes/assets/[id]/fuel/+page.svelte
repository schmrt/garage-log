<!-- Fuel tab: average economy, a form to log a fill-up, and the list of fill-ups with the
     economy each full tank gave. Economy is shown in the units from your preferences. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import FuelForm from '#lib/components/FuelForm.svelte';
	import { formatDate, formatMeter, formatMoney } from '#lib/format.ts';
	import { ECONOMY_LABELS, VOLUME_LABELS } from '#lib/fuel.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const unitLabel = $derived(ECONOMY_LABELS[data.economyUnit]);
	const fmtEconomy = (n: number) =>
		new Intl.NumberFormat(data.locale, {
			maximumFractionDigits: 1,
			minimumFractionDigits: 1
		}).format(n);
	const fmtVolume = (n: number) =>
		new Intl.NumberFormat(data.locale, { maximumFractionDigits: 3 }).format(n);
	let showForm = $state(false);
</script>

<svelte:head><title>Fuel · {data.asset.name} · {APP_NAME}</title></svelte:head>

<div class="heading">
	<h1 class="page-title">Fuel</h1>
	{#if canEdit && data.distanceMeters.length > 0 && !showForm}
		<button class="button" onclick={() => (showForm = true)}>Log fill-up</button>
	{/if}
</div>

{#if !data.asset.fuelEnabled}
	<p class="notice">
		The fuel log is switched off for this vehicle. The owner can turn it on in Settings.
	</p>
{/if}

<section class="panel padded summary">
	<div>
		<div class="muted">Average economy</div>
		<div class="big">
			{data.average == null ? '–' : `${fmtEconomy(data.average)} ${unitLabel}`}
		</div>
	</div>
	<p class="hint">
		Measured between full tanks. Log every fill-up, and mark partial fills, to keep it accurate.
	</p>
</section>

{#if form && 'added' in form}
	<p class="notice" role="status">Fill-up saved.{form.warning ? ` ${form.warning}` : ''}</p>
{/if}

{#if canEdit && data.distanceMeters.length === 0}
	<p class="notice">Fill-ups need a distance meter (miles or km). Add one in Settings.</p>
{:else if canEdit && (showForm || (form && 'errors' in form))}
	<h2 class="panel-heading">Log fill-up</h2>
	<FuelForm
		action="?/add"
		initial={form && 'values' in form ? (form.values ?? {}) : {}}
		errors={form && 'errors' in form ? (form.errors ?? {}) : {}}
		meters={data.distanceMeters}
		currency={data.user?.prefCurrency ?? 'USD'}
		today={data.today}
		defaultVolumeUnit={data.user?.prefVolumeUnit ?? 'gal_us'}
		submitLabel="Save fill-up"
	/>
{/if}

<h2 class="panel-heading">Fill-ups</h2>
<section class="panel">
	{#each data.rows as r (r.id)}
		<a
			class="panel-row fill"
			href={resolve('/assets/[id]/fuel/[entryId]', { id: data.asset.id, entryId: r.id })}
		>
			<div>
				<div>{formatDate(r.date, datePref, data.locale)}</div>
				<div class="muted">
					{formatMeter(r.odometer, data.locale)} · {fmtVolume(r.volume)}
					{VOLUME_LABELS[r.volumeUnit]}{r.fullTank ? '' : ' · partial'}
					{r.vendor ? ` · ${r.vendor}` : ''}
				</div>
			</div>
			<div class="right">
				<div>
					{r.amountCents == null
						? ''
						: formatMoney(r.amountCents, r.currency ?? 'USD', data.locale)}
				</div>
				<div class="muted">{r.economy == null ? '' : `${fmtEconomy(r.economy)} ${unitLabel}`}</div>
			</div>
		</a>
	{:else}
		<div class="panel-row muted">No fill-ups yet.</div>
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
	.summary .big {
		font-size: 1.6rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.summary .hint {
		margin: 0.5rem 0 0;
	}
	.fill {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		color: var(--text);
		text-decoration: none;
	}
	.right {
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
</style>
