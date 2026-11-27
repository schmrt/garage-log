<!-- Add or edit a fill-up: date, odometer, amount, total price and whether the tank was filled.
     Saving also records the odometer reading and a fuel expense. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { VOLUME_LABELS, type VolumeUnit } from '#lib/fuel.ts';

	let {
		initial,
		errors = {},
		meters,
		currency,
		today,
		defaultVolumeUnit,
		submitLabel,
		action
	}: {
		initial: Record<string, string>;
		errors?: Record<string, string>;
		meters: { id: string; name: string; unit: string }[];
		currency: string;
		today: string;
		defaultVolumeUnit: VolumeUnit;
		submitLabel: string;
		action?: string;
	} = $props();

	let busy = $state(false);
	// A new entry defaults to a full tank, which is what gives an economy figure.
	const fullTank = $derived(initial.fullTank === undefined ? true : initial.fullTank === 'on');
</script>

<form
	method="POST"
	{action}
	class="form"
	use:enhance={() => {
		busy = true;
		return async ({ update, result }) => {
			// Clear the boxes after a save, so the next fill-up starts fresh; keep them on an error.
			await update({ reset: result.type === 'success' });
			busy = false;
		};
	}}
>
	<section class="panel padded form">
		<div class="pair">
			<label>
				Date
				<input type="date" name="date" required max={today} value={initial.date ?? today} />
				{#if errors.date}<span class="field-error">{errors.date}</span>{/if}
			</label>
			<label>
				Odometer
				<input name="odometer" inputmode="decimal" required value={initial.odometer ?? ''} />
				{#if errors.odometer}<span class="field-error">{errors.odometer}</span>{/if}
			</label>
		</div>
		{#if meters.length > 1}
			<label>
				Meter
				<select name="meterId" value={initial.meterId ?? meters[0].id}>
					{#each meters as m (m.id)}<option value={m.id}>{m.name} ({m.unit})</option>{/each}
				</select>
				{#if errors.meterId}<span class="field-error">{errors.meterId}</span>{/if}
			</label>
		{:else if meters.length === 1}
			<input type="hidden" name="meterId" value={meters[0].id} />
			{#if errors.meterId}<span class="field-error">{errors.meterId}</span>{/if}
		{/if}
		<div class="pair">
			<label>
				Amount
				<span class="with-unit">
					<input name="volume" inputmode="decimal" required value={initial.volume ?? ''} />
					<select
						name="volumeUnit"
						aria-label="Unit"
						value={initial.volumeUnit ?? defaultVolumeUnit}
					>
						{#each Object.entries(VOLUME_LABELS) as [value, label] (value)}
							<option {value}>{label}</option>
						{/each}
					</select>
				</span>
				{#if errors.volume}<span class="field-error">{errors.volume}</span>{/if}
			</label>
			<label>
				Total price ({currency})
				<input name="totalCents" inputmode="decimal" value={initial.totalCents ?? ''} />
				{#if errors.totalCents}<span class="field-error">{errors.totalCents}</span>{/if}
			</label>
		</div>
		<label class="check">
			<!-- defaultChecked (not checked) so clearing the form after a save ticks it again. -->
			<input type="checkbox" name="fullTank" defaultChecked={fullTank} />
			Filled the tank
		</label>
		<label class="check">
			<input
				type="checkbox"
				name="missedPrevious"
				defaultChecked={initial.missedPrevious === 'on'}
			/>
			I missed logging the fill-up before this one
		</label>
		<label>
			Station
			<input name="vendor" maxlength="100" value={initial.vendor ?? ''} />
		</label>
		<label>
			Note
			<input name="note" maxlength="1000" value={initial.note ?? ''} />
		</label>
		{#if errors.form}<p class="form-message" role="alert">{errors.form}</p>{/if}
		<div class="button-row">
			<button class="button" disabled={busy}>{submitLabel}</button>
		</div>
	</section>
</form>

<style>
	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
	}
	.with-unit {
		display: flex;
		gap: 0.4rem;
	}
	.with-unit input {
		flex: 1;
		min-width: 0;
	}
	.with-unit select {
		width: auto;
	}
</style>
