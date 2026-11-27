<!-- The one-tap "Update mileage" button and its pop-up form. Opens with the number box
     focused and a numeric keyboard, so a phone update is: tap, type, Save. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { UNIT_SHORT } from '#lib/format.ts';

	type MeterOption = { id: string; name: string; unit: string; isPrimary: boolean };

	let {
		meters,
		today,
		onsaved
	}: { meters: MeterOption[]; today: string; onsaved: (warning: string | null) => void } = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let input: HTMLInputElement | undefined = $state();
	let error = $state<string | null>(null);
	let busy = $state(false);

	// svelte-ignore state_referenced_locally
	let meterId = $state(meters.find((m) => m.isPrimary)?.id ?? meters[0]?.id ?? '');
	const unit = $derived(meters.find((m) => m.id === meterId)?.unit ?? 'mi');
	const verb = $derived(unit === 'h' ? 'Update hours' : 'Update mileage');

	function open() {
		error = null;
		dialog?.showModal();
		input?.focus();
	}
</script>

<button class="button" onclick={open}>{verb}</button>

<dialog bind:this={dialog} aria-labelledby="update-title">
	<form
		method="POST"
		action="?/addReading"
		class="form"
		use:enhance={() => {
			busy = true;
			return async ({ result, update }) => {
				busy = false;
				if (result.type === 'success') {
					dialog?.close();
					onsaved((result.data?.warning as string | null) ?? null);
					await update();
				} else if (result.type === 'failure') {
					const errors = result.data?.errors as Record<string, string> | undefined;
					error = errors ? Object.values(errors)[0] : 'Could not save.';
				} else {
					await update();
				}
			};
		}}
	>
		<h2 id="update-title">{verb}</h2>
		{#if meters.length > 1}
			<label>
				Meter
				<select name="meterId" bind:value={meterId}>
					{#each meters as meter (meter.id)}
						<option value={meter.id}>{meter.name}</option>
					{/each}
				</select>
			</label>
		{:else}
			<input type="hidden" name="meterId" value={meterId} />
		{/if}
		<label>
			Reading ({UNIT_SHORT[unit] ?? unit})
			<input
				bind:this={input}
				name="value"
				inputmode="decimal"
				autocomplete="off"
				enterkeyhint="done"
				required
			/>
		</label>
		<label>
			Date
			<input name="date" type="date" value={today} max={today} required />
		</label>
		<input type="hidden" name="note" value="" />
		{#if error}<p class="form-message" role="alert">{error}</p>{/if}
		<div class="button-row">
			<button class="button" disabled={busy}>Save</button>
			<button type="button" class="link-button" onclick={() => dialog?.close()}>Cancel</button>
		</div>
	</form>
</dialog>

<style>
	dialog {
		border: 0;
		border-radius: var(--radius);
		background: var(--panel);
		color: var(--text);
		padding: 1.25rem;
		width: min(24rem, calc(100vw - 2rem));
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.4);
	}
	h2 {
		font-size: 1.25rem;
		margin: 0;
	}
</style>
