<!-- Add or edit a maintenance item: what it is, how often (distance/hours, time, or both),
     or a one-off due point, when it was last done, reminder timing, and parts notes. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { UNIT_SHORT } from '#lib/format.ts';
	import { SCHEDULE_CATEGORIES, SCHEDULE_CATEGORY_LABELS } from '#lib/schedule-types.ts';

	type Values = Record<string, string>;
	let {
		meters,
		initial,
		errors = {},
		submitLabel,
		today,
		editing = false,
		action,
		components = []
	}: {
		meters: { id: string; name: string; unit: string; isPrimary: boolean }[];
		initial: Values;
		errors?: Record<string, string>;
		submitLabel: string;
		today: string;
		/** When editing, the "last done" section is the starting point before any logged service. */
		editing?: boolean;
		/** Named form action to post to, e.g. "?/save"; omitted for a page's default action. */
		action?: string;
		/** Components on this asset, for items measured on a part's own use (a chain, tires). */
		components?: { id: string; name: string }[];
	} = $props();

	// svelte-ignore state_referenced_locally
	let oneOff = $state(initial.oneOff === 'on');
	// svelte-ignore state_referenced_locally
	let lastDone = $state(initial.lastDone ?? 'unknown');
	// svelte-ignore state_referenced_locally
	let meterId = $state(initial.meterId ?? meters.find((m) => m.isPrimary)?.id ?? '');
	const unit = $derived(UNIT_SHORT[meters.find((m) => m.id === meterId)?.unit ?? ''] ?? '');
	let busy = $state(false);
</script>

<form
	method="POST"
	{action}
	class="form"
	use:enhance={() => {
		busy = true;
		return async ({ update }) => {
			await update({ reset: false });
			busy = false;
		};
	}}
>
	<section class="panel padded form">
		<label>
			Name
			<input
				name="name"
				required
				maxlength="80"
				value={initial.name ?? ''}
				placeholder="e.g. Engine oil and filter"
			/>
			{#if errors.name}<span class="field-error">{errors.name}</span>{/if}
		</label>
		<label>
			Category
			<select name="category" value={initial.category ?? 'other'}>
				{#each SCHEDULE_CATEGORIES as c (c)}<option value={c}>
						{SCHEDULE_CATEGORY_LABELS[c]}
					</option>{/each}
			</select>
		</label>
		<label class="check">
			<input type="checkbox" name="oneOff" bind:checked={oneOff} />
			One-off (does not repeat), e.g. "replace battery by 2028"
		</label>
	</section>

	<h2 class="panel-heading">{oneOff ? 'Due' : 'How often'}</h2>
	<section class="panel padded form">
		<label>
			Measured on
			<select name="meterId" bind:value={meterId}>
				<option value="">Time only</option>
				{#each meters as m (m.id)}<option value={m.id}>
						{m.name} ({UNIT_SHORT[m.unit]})
					</option>{/each}
			</select>
			{#if errors.meterId}<span class="field-error">{errors.meterId}</span>{/if}
		</label>
		{#if components.length > 0 && meterId}
			<label>
				Count use on
				<select name="componentId" value={initial.componentId ?? ''}>
					<option value="">The whole vehicle</option>
					{#each components as c (c.id)}<option value={c.id}>This {c.name} only</option>{/each}
				</select>
				<span class="hint">
					"This chain only" counts miles ridden while that chain was installed, so a replaced or
					moved part keeps its own count. A last-done reading is then the part's own use.
				</span>
				{#if errors.componentId}<span class="field-error">{errors.componentId}</span>{/if}
			</label>
		{/if}

		{#if oneOff}
			<div class="pair">
				<label>
					Due date
					<input type="date" name="dueDate" value={initial.dueDate ?? ''} />
					{#if errors.dueDate}<span class="field-error">{errors.dueDate}</span>{/if}
				</label>
				{#if meterId}
					<label>
						…or at ({unit})
						<input name="dueMeter" inputmode="decimal" value={initial.dueMeter ?? ''} />
						{#if errors.dueMeter}<span class="field-error">{errors.dueMeter}</span>{/if}
					</label>
				{/if}
			</div>
		{:else}
			<div class="pair">
				{#if meterId}
					<label>
						Every ({unit})
						<input
							name="meterInterval"
							inputmode="decimal"
							value={initial.meterInterval ?? ''}
							placeholder="e.g. 5000"
						/>
						{#if errors.meterInterval}<span class="field-error">{errors.meterInterval}</span>{/if}
					</label>
				{/if}
				<div class="label">
					{meterId ? '…or every' : 'Every'}
					<div class="inline">
						<input
							name="timeInterval"
							inputmode="numeric"
							value={initial.timeInterval ?? ''}
							aria-label="Time interval"
						/>
						<select name="timeUnit" value={initial.timeUnit ?? 'months'} aria-label="Time unit">
							<option value="months">months</option>
							<option value="days">days</option>
						</select>
					</div>
					{#if errors.timeInterval}<span class="field-error">{errors.timeInterval}</span>{/if}
				</div>
			</div>
			{#if !meterId && errors.meterInterval}<span class="field-error">
					{errors.meterInterval}
				</span>{/if}
			<p class="hint">With both, it is due at whichever comes first.</p>
		{/if}
	</section>

	{#if !oneOff}
		<h2 class="panel-heading">{editing ? 'Starting point' : 'Last done'}</h2>
		<section class="panel padded form">
			{#if editing}
				<p class="hint">
					Where counting started before any service was logged here. Logged services and skips
					always take over from this.
				</p>
			{/if}
			<label class="check">
				<input type="radio" name="lastDone" value="unknown" bind:group={lastDone} />
				Never, or I don't know (start counting today)
			</label>
			<label class="check">
				<input type="radio" name="lastDone" value="known" bind:group={lastDone} />
				On a known date
			</label>
			{#if lastDone === 'known'}
				<div class="pair">
					<label>
						Date
						<input type="date" name="lastDoneDate" max={today} value={initial.lastDoneDate ?? ''} />
						{#if errors.lastDoneDate}<span class="field-error">{errors.lastDoneDate}</span>{/if}
					</label>
					{#if meterId}
						<label>
							Reading then ({unit})
							<input name="lastDoneMeter" inputmode="decimal" value={initial.lastDoneMeter ?? ''} />
						</label>
					{/if}
				</div>
			{/if}
		</section>
	{:else}
		<input type="hidden" name="lastDone" value="unknown" />
	{/if}

	<details class="panel padded">
		<summary>Reminder timing and parts</summary>
		<div class="form inner">
			<p class="hint">
				By default an item is "due soon" in the last 10% of its interval (at most 500 mi, 800 km, 25
				hours or 30 days). Change it for this item here.
			</p>
			<div class="pair">
				{#if meterId}
					<label>
						Remind this far ahead ({unit})
						<input
							name="leadMeter"
							inputmode="decimal"
							value={initial.leadMeter ?? ''}
							placeholder="default"
						/>
					</label>
				{/if}
				<label>
					Remind this many days ahead
					<input
						name="leadDays"
						inputmode="numeric"
						value={initial.leadDays ?? ''}
						placeholder="default"
					/>
					{#if errors.leadDays}<span class="field-error">{errors.leadDays}</span>{/if}
				</label>
			</div>
			<label>
				Parts and fluids (pre-fills the service record)
				<input
					name="partsSpec"
					maxlength="500"
					value={initial.partsSpec ?? ''}
					placeholder="e.g. 5.7 qt 0W-20, filter 04152-YZZA1"
				/>
			</label>
			<label>
				Notes
				<textarea name="notes" maxlength="2000">{initial.notes ?? ''}</textarea>
			</label>
		</div>
	</details>

	<p class="hint">Intervals are rules of thumb; check your owner's manual.</p>
	<div class="button-row">
		<button class="button" disabled={busy}>{submitLabel}</button>
	</div>
</form>

<style>
	.check {
		display: flex !important;
		align-items: center;
		gap: 0.6rem;
		color: var(--text) !important;
		font-size: 1rem !important;
		min-height: var(--tap);
	}
	.check input {
		width: 1.2rem;
		height: 1.2rem;
		flex-shrink: 0;
	}
	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
	}
	.inline {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.5rem;
	}
	summary {
		min-height: var(--tap);
		display: flex;
		align-items: center;
		cursor: pointer;
		color: var(--action);
	}
	.inner {
		margin-top: 0.75rem;
	}
	h2.panel-heading {
		margin-top: 0.5rem;
	}
</style>
