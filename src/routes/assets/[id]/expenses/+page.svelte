<!-- Expenses tab: filter bar, total, the list, and links to add an expense or download CSV.
     The filters are a plain GET form, so a filtered view can be bookmarked or shared. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import { formatDate, formatMoney } from '#lib/format.ts';
	import { SERVICE_TYPES, SERVICE_TYPE_LABELS } from '#lib/schedule-types.ts';
	import { tagList } from '#lib/tags.ts';
	import { FREQUENCY_LABELS } from '#lib/recurring-labels.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const filtered = $derived(Object.values(data.filters).some(Boolean));
	const base = $derived(resolve('/assets/[id]/expenses', { id: data.asset.id }));
</script>

<svelte:head><title>Expenses · {data.asset.name} · {APP_NAME}</title></svelte:head>

<div class="heading">
	<h1 class="page-title">Expenses</h1>
	{#if canEdit}<a class="button" href={resolve('/assets/[id]/expenses/new', { id: data.asset.id })}>
			Add expense
		</a>{/if}
</div>

<details class="panel padded filters" open={filtered}>
	<summary>Filter{filtered ? ' (on)' : ''}</summary>
	<form method="GET" class="filter-form">
		<label class="label">
			From <input type="date" name="from" value={data.filters.from ?? ''} />
		</label>
		<label class="label">To <input type="date" name="to" value={data.filters.to ?? ''} /></label>
		<label class="label">
			Category
			<select name="category" value={data.filters.category ?? ''}>
				<option value="">Any</option>
				{#each data.categories as c (c)}<option value={c}>{c}</option>{/each}
			</select>
		</label>
		<label class="label">
			Kind
			<select name="type" value={data.filters.type ?? ''}>
				<option value="">Any</option>
				{#each SERVICE_TYPES as t (t)}<option value={t}>{SERVICE_TYPE_LABELS[t]}</option>{/each}
				<option value="none">Not maintenance</option>
			</select>
		</label>
		<label class="label">
			Tag
			<input name="tag" list="filter-tags" value={data.filters.tag ?? ''} />
			<datalist id="filter-tags">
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
	<div class="panel-row total">
		<span>{filtered ? 'Total shown' : 'Total'}</span>
		<span>
			{#each data.totals as t (t.currency)}<span class="amount">
					{formatMoney(t.cents, t.currency, data.locale)}
				</span>{:else}<span class="muted">—</span>{/each}
		</span>
	</div>
	{#each data.expenses as e (e.id)}
		<a
			class="panel-row row-link"
			href={resolve('/assets/[id]/expenses/[expenseId]', { id: data.asset.id, expenseId: e.id })}
		>
			<div class="main">
				<div>{e.category}{e.vendor ? ` · ${e.vendor}` : ''}</div>
				<div class="hint">
					{formatDate(e.date, datePref, data.locale)}
					{#if e.type}· {SERVICE_TYPE_LABELS[e.type]}{/if}
					{#if e.serviceRecordId}· from service{/if}
					{#if e.fuelEntryId}· fill-up{/if}
					{#if e.expenseRuleId}· recurring{/if}
					{#each tagList(e.tags) as tag (tag)}· #{tag}{/each}
				</div>
			</div>
			<span class="amount">{formatMoney(e.amountCents, e.currency, data.locale)}</span>
		</a>
	{:else}
		<div class="panel-row muted">
			{filtered ? 'Nothing matches these filters.' : 'No expenses yet.'}
		</div>
	{/each}
</section>

<h2 class="panel-heading">Recurring</h2>
<section class="panel">
	{#each data.rules as r (r.id)}
		<a
			class="panel-row row-link"
			href={resolve('/assets/[id]/expenses/recurring/[ruleId]', {
				id: data.asset.id,
				ruleId: r.id
			})}
		>
			<div class="main">
				<div>{r.category}{r.vendor ? ` · ${r.vendor}` : ''}</div>
				<div class="hint">
					{FREQUENCY_LABELS[r.frequency]} ·
					{#if !r.active}paused{:else if r.next}next {formatDate(
							r.next,
							datePref,
							data.locale
						)}{:else}ended{/if}
				</div>
			</div>
			<span class="amount">{formatMoney(r.amountCents, r.currency, data.locale)}</span>
		</a>
	{:else}
		<div class="panel-row muted">
			No recurring costs. Add insurance or a loan payment once and it is entered for you.
		</div>
	{/each}
	{#if canEdit}
		<a
			class="panel-row"
			href={resolve('/assets/[id]/expenses/recurring/new', { id: data.asset.id })}
		>
			Add a recurring cost
		</a>
	{/if}
</section>

<p class="links">
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<a href="{resolve('/assets/[id]/expenses.csv', { id: data.asset.id })}{data.query}" download>
		Download CSV
	</a>
	· <a href={resolve('/reports')}>Reports</a>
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
	.row-link {
		color: var(--text);
		text-decoration: none;
	}
	.main {
		min-width: 0;
	}
	.amount {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.total {
		font-weight: 600;
	}
	.total .amount + .amount::before {
		content: ' + ';
	}
</style>
