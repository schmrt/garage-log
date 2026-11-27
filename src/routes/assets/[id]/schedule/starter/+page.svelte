<!-- Starter schedule review: tick the items to keep and adjust their intervals before saving.
     Everything starts counting from today; each item's last-done date can be set afterwards. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import { UNIT_SHORT } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	let keep = $state(data.rows.map(() => data.existingCount === 0));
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
	Common maintenance for this type of vehicle. Untick anything that does not apply and adjust the
	intervals. These are rules of thumb, not manufacturer figures: <strong>
		check your owner's manual.
	</strong>
</p>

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
		{#each data.rows as row, i (row.name)}
			<div class="row" class:off={!keep[i]}>
				<label class="keep">
					<input type="checkbox" name="keep_{i}" bind:checked={keep[i]} />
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
