<!-- Reports: pick a vehicle (or all) and a period, then see spending by month, year,
     category and kind of work, and cost per mile. Each table downloads as CSV. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import BarChart from '#lib/components/BarChart.svelte';
	import { formatDate, formatMoney } from '#lib/format.ts';
	import { SERVICE_TYPE_LABELS, type ServiceType } from '#lib/schedule-types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const r = $derived(data.report);
	// Charts show the main currency; any others are listed in the totals (never converted).
	const currency = $derived(
		[...r.total].sort((a, b) => b.cents - a.cents)[0]?.currency ?? data.user?.prefCurrency ?? 'USD'
	);
	const money = (cents: number) => formatMoney(cents, currency, data.locale);
	const roundMoney = (cents: number) =>
		new Intl.NumberFormat(data.locale, {
			style: 'currency',
			currency,
			maximumFractionDigits: 0
		}).format(cents / 100);
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');

	const monthName = (key: string, style: 'short' | 'long') =>
		new Intl.DateTimeFormat(data.locale, {
			month: style,
			year: style === 'long' ? 'numeric' : undefined,
			timeZone: 'UTC'
		}).format(new Date(`${key}-01T00:00:00Z`));
	const months = $derived(
		r.byMonth
			.filter((m) => m.currency === currency)
			.map((m) => ({
				label: monthName(m.key, 'long'),
				short: monthName(m.key, 'short'),
				value: m.cents
			}))
	);
	const years = $derived(
		r.byYear
			.filter((y) => y.currency === currency)
			.map((y) => ({ label: y.key, short: y.key, value: y.cents }))
	);
	const categories = $derived(r.byCategory.filter((c) => c.currency === currency));
	const types = $derived(r.byType.filter((c) => c.currency === currency));
	const maxCategory = $derived(Math.max(1, ...categories.map((c) => c.cents)));
	const maxType = $derived(Math.max(1, ...types.map((c) => c.cents)));
	const typeLabel = (key: string) =>
		key === 'other' ? 'Not maintenance' : SERVICE_TYPE_LABELS[key as ServiceType];
	const unitName = (u: string | null) => (u === 'km' ? 'km' : u === 'h' ? 'hour' : 'mile');
	const csv = (table: string) =>
		`${resolve('/reports/csv')}${data.query ? `${data.query}&` : '?'}table=${table}`;
</script>

<svelte:head><title>Reports · {APP_NAME}</title></svelte:head>

<h1 class="page-title">Reports</h1>

<form method="GET" class="panel padded controls">
	<label class="label">
		Vehicle
		<select name="asset" value={data.asset}>
			<option value="">Whole garage</option>
			{#each data.assets as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
		</select>
	</label>
	<label class="label">From <input type="date" name="from" value={data.from} /></label>
	<label class="label">To <input type="date" name="to" value={data.to} /></label>
	<button class="button secondary">Show</button>
</form>

<section class="panel">
	<div class="panel-row total">
		<span>
			Spent {formatDate(data.from, datePref, data.locale)} – {formatDate(
				data.to,
				datePref,
				data.locale
			)}
		</span>
		<span>
			{#each r.total as t (t.currency)}<span class="amount">
					{formatMoney(t.cents, t.currency, data.locale)}
				</span>{:else}—{/each}
		</span>
	</div>
</section>

{#if r.total.length > 0}
	<BarChart title="By month" rows={months} format={roundMoney} />
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<p class="dl"><a href={csv('month')} download>Download by month (CSV)</a></p>

	{#if years.length > 1}
		<BarChart title="By year" rows={years} format={roundMoney} />
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
		<p class="dl"><a href={csv('year')} download>Download by year (CSV)</a></p>
	{/if}

	<h2 class="panel-heading">By category</h2>
	<section class="panel">
		{#each categories as c (c.key)}
			<div class="hbar-row">
				<span class="hbar-label">{c.key}</span>
				<span class="hbar-track">
					<span class="hbar" style:width="{(c.cents / maxCategory) * 100}%"></span>
				</span>
				<span class="amount">{money(c.cents)}</span>
			</div>
		{/each}
	</section>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<p class="dl"><a href={csv('category')} download>Download by category (CSV)</a></p>

	<h2 class="panel-heading">Upkeep, repairs and upgrades</h2>
	<section class="panel">
		{#each types as c (c.key)}
			<div class="hbar-row">
				<span class="hbar-label">{typeLabel(c.key)}</span>
				<span class="hbar-track">
					<span class="hbar" style:width="{(c.cents / maxType) * 100}%"></span>
				</span>
				<span class="amount">{money(c.cents)}</span>
			</div>
		{/each}
	</section>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<p class="dl"><a href={csv('type')} download>Download by kind (CSV)</a></p>

	<h2 class="panel-heading">Cost per mile</h2>
	<section class="panel">
		{#each r.perAsset as a (a.assetId + a.currency)}
			<a class="panel-row row-link" href={resolve('/assets/[id]/expenses', { id: a.assetId })}>
				<div>
					<div>{a.name}</div>
					<div class="hint">
						{formatMoney(a.cents, a.currency, data.locale)}
						{#if a.distance}over {new Intl.NumberFormat(data.locale).format(Math.round(a.distance))}
							{a.unit === 'h' ? 'hours' : a.unit}{/if}
					</div>
				</div>
				<span class="amount">
					{a.perUnitCents == null
						? 'No distance in period'
						: `${new Intl.NumberFormat(data.locale, { style: 'currency', currency: a.currency, maximumFractionDigits: 3 }).format(a.perUnitCents / 100)} / ${unitName(a.unit)}`}
				</span>
			</a>
		{/each}
	</section>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<p class="dl"><a href={csv('asset')} download>Download cost per mile (CSV)</a></p>
{:else}
	<p class="muted">No expenses in this period.</p>
{/if}

<style>
	.controls {
		display: grid;
		gap: 0.75rem;
		/* min() keeps a column from ever being wider than the panel on narrow phones. */
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
		align-items: end;
		margin-bottom: 1rem;
	}
	.total {
		font-weight: 600;
	}
	.amount {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.amount + .amount::before {
		content: ' + ';
	}
	.dl {
		font-size: 0.85rem;
		margin: 0.25rem 0 1.5rem;
	}
	.hbar-row {
		display: grid;
		grid-template-columns: minmax(6rem, 10rem) 1fr auto;
		gap: 0.75rem;
		align-items: center;
		padding: 0.55rem 1rem;
		min-height: var(--tap);
	}
	.hbar-row + .hbar-row {
		border-top: 0.5px solid var(--hairline);
	}
	.hbar-label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.hbar-track {
		height: 10px;
	}
	.hbar {
		display: block;
		height: 100%;
		min-width: 2px;
		background: var(--chart-bar);
		border-radius: 0 4px 4px 0;
	}
	.row-link {
		color: var(--text);
		text-decoration: none;
	}
</style>
