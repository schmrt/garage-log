<!-- Starter schedule review: tick the items to keep and adjust their intervals before saving.
     Everything starts counting from today; each item's last-done date can be set afterwards. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import { ASSET_TYPE_LABELS } from '#lib/asset-types.ts';
	import { UNIT_SHORT } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Which rows are ticked. A writable $derived: it starts afresh when another template's rows
	// load, and each tick replaces the whole array so Svelte sees the change.
	let keep = $derived(data.rows.map(() => data.existingCount === 0));
	const templateHref = (id: string) =>
		`${resolve('/assets/[id]/schedule/starter', { id: data.asset.id })}?template=${id}${data.justAdded ? '&new' : ''}`;
	const needsHours = $derived(data.rows.some((r, i) => keep[i] && r.needsHoursMeter));
	const hoursName = $derived(
		data.asset.type === 'bicycle' || data.asset.type === 'e-bike' ? 'ride hours' : 'engine hours'
	);
	let busy = $state(false);
</script>

<svelte:head><title>Starter schedule · {data.asset.name} · {APP_NAME}</title></svelte:head>

<h1 class="page-title">
	{data.justAdded ? `Set up ${data.asset.name}'s schedule` : 'Starter schedule'}
</h1>
<p class="muted">
	{#if data.chosenId === 'builtin'}
		Common maintenance for this type of vehicle. Untick anything that does not apply and adjust the
		intervals. These are rules of thumb, not manufacturer figures:
		<strong>check your owner's manual.</strong>
	{:else}
		Items from your saved template, with their parts specs and notes. Untick anything that does not
		apply and adjust the intervals.
	{/if}
</p>

{#if data.saved.length > 0}
	<!-- Plain links, so switching template is just loading the page with ?template=.
	     templateHref() builds each one with resolve(). -->
	<!-- eslint-disable svelte/no-navigation-without-resolve -->
	<nav class="panel templates" aria-label="Templates">
		{#if data.hasBuiltIn}
			<a
				href={templateHref('builtin')}
				aria-current={data.chosenId === 'builtin' ? 'true' : undefined}
			>
				Built-in ({ASSET_TYPE_LABELS[data.asset.type]})
			</a>
		{/if}
		{#each data.saved as t (t.id)}
			<a href={templateHref(t.id)} aria-current={data.chosenId === t.id ? 'true' : undefined}>
				{t.name}
				<span class="muted">· {ASSET_TYPE_LABELS[t.assetType]}</span>
			</a>
		{/each}
	</nav>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
	<p class="hint"><a href={resolve('/account/templates')}>Manage my templates</a></p>
{/if}

{#if data.existingCount > 0}
	<p class="notice">
		This vehicle already has {data.existingCount} items. Tick only what you want to add.
	</p>
{/if}
{#if form?.message}<p class="form-message" role="alert">{form.message}</p>{/if}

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
	<section class="panel">
		{#each data.rows as row, i (`${data.chosenId}-${i}`)}
			<div class="row" class:off={!keep[i]}>
				<label class="keep">
					<input
						type="checkbox"
						name="keep_{i}"
						checked={keep[i]}
						onchange={(e) => (keep = keep.with(i, e.currentTarget.checked))}
					/>
					<span>{row.name}</span>
				</label>
				<div class="intervals">
					{#if row.meterUnit}
						<label>
							<span class="visually-hidden">{row.name} every</span>
							<input
								name="meter_{i}"
								inputmode="decimal"
								value={row.meterInterval ?? ''}
								disabled={!keep[i]}
							/>
							<span class="unit">{UNIT_SHORT[row.meterUnit]}</span>
						</label>
					{/if}
					<label>
						<span class="visually-hidden">{row.name} every months</span>
						{#if row.meterUnit}<span class="or">or</span>{/if}
						<input
							name="months_{i}"
							inputmode="numeric"
							value={row.timeMonths ?? ''}
							placeholder="–"
							disabled={!keep[i]}
						/>
						<span class="unit">mo</span>
					</label>
				</div>
			</div>
		{/each}
	</section>

	{#if needsHours}
		<section class="panel padded">
			<label class="label">
				Current {hoursName} (some items are measured in hours, so a {hoursName} meter will be added)
				<input name="hoursStart" inputmode="decimal" value="0" />
			</label>
		</section>
	{/if}

	<p class="hint">
		Everything starts counting from today. If you know when something was last done, open it from
		the Schedule tab afterwards and enter the date.
	</p>
	<div class="button-row">
		<button class="button" disabled={busy || !keep.some(Boolean)}>
			Add {keep.filter(Boolean).length} items
		</button>
		<a class="link-button" href={resolve('/assets/[id]', { id: data.asset.id })}>Skip for now</a>
	</div>
</form>

<style>
	.templates {
		display: grid;
		margin-bottom: 0.5rem;
	}
	.templates a {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		min-height: var(--tap);
		padding: 0 1rem;
		color: var(--text);
		text-decoration: none;
	}
	.templates a + a {
		border-top: 0.5px solid var(--hairline);
	}
	.templates a[aria-current='true'] {
		font-weight: 600;
	}
	.templates a[aria-current='true']::after {
		content: '✓';
		margin-left: auto;
		color: var(--action);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		padding: 0.5rem 1rem;
	}
	.row + .row {
		border-top: 0.5px solid var(--hairline);
	}
	.row.off .keep span {
		color: var(--text-muted);
		text-decoration: line-through;
	}
	.keep {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: var(--tap);
		flex: 1 1 12rem;
	}
	.keep input {
		width: 1.2rem;
		height: 1.2rem;
	}
	.intervals {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}
	.intervals label {
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}
	.intervals input {
		width: 5.5rem;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.intervals label:last-child input {
		width: 3.5rem;
	}
	.unit,
	.or {
		color: var(--text-muted);
		font-size: 0.85rem;
	}
</style>
