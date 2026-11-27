<!-- Add or edit a recurring cost: amount, category, how often, first and optional last date.
     A first date in the past fills in the entries since then. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { FREQUENCY_LABELS } from '#lib/recurring-labels.ts';

	let {
		initial,
		errors = {},
		categories,
		currency,
		submitLabel,
		action,
		showActive = false
	}: {
		initial: Record<string, string>;
		errors?: Record<string, string>;
		categories: string[];
		currency: string;
		submitLabel: string;
		action?: string;
		showActive?: boolean;
	} = $props();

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
		<div class="pair">
			<label>
				Amount ({currency})
				<input name="amountCents" inputmode="decimal" required value={initial.amountCents ?? ''} />
				{#if errors.amountCents}<span class="field-error">{errors.amountCents}</span>{/if}
			</label>
			<label>
				Category
				<input
					name="category"
					list="rule-categories"
					required
					maxlength="40"
					value={initial.category ?? 'Insurance'}
				/>
				<datalist id="rule-categories">
					{#each categories as c (c)}<option value={c}></option>{/each}
				</datalist>
				{#if errors.category}<span class="field-error">{errors.category}</span>{/if}
			</label>
		</div>
		<label>
			How often
			<select name="frequency" value={initial.frequency ?? 'monthly'}>
				{#each Object.entries(FREQUENCY_LABELS) as [value, label] (value)}
					<option {value}>{label}</option>
				{/each}
			</select>
		</label>
		<div class="pair">
			<label>
				First date
				<input type="date" name="startDate" required value={initial.startDate ?? ''} />
				{#if errors.startDate}<span class="field-error">{errors.startDate}</span>{/if}
			</label>
			<label>
				Last date (optional)
				<input type="date" name="endDate" value={initial.endDate ?? ''} />
				{#if errors.endDate}<span class="field-error">{errors.endDate}</span>{/if}
			</label>
		</div>
		<label>
			Paid to
			<input name="vendor" maxlength="100" value={initial.vendor ?? ''} />
		</label>
		<label>
			Note
			<input name="note" maxlength="1000" value={initial.note ?? ''} />
		</label>
		{#if showActive}
			<label class="check">
				<input type="checkbox" name="active" checked={initial.active === 'on'} />
				Active (untick to pause without deleting)
			</label>
		{/if}
		{#if errors.form}<p class="form-message" role="alert">{errors.form}</p>{/if}
		<div class="button-row"><button class="button" disabled={busy}>{submitLabel}</button></div>
	</section>
</form>

<style>
	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
	}
</style>
