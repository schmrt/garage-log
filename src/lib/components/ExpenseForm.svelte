<!-- Add or edit an expense: date, amount, category (pick or type a new one), vendor, kind of
     work (for repair vs upgrade reports), tags and a note. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { SERVICE_TYPES, SERVICE_TYPE_LABELS } from '#lib/schedule-types.ts';

	let {
		initial,
		errors = {},
		categories,
		tagOptions = [],
		currency,
		today,
		submitLabel,
		action,
		withFiles = false
	}: {
		initial: Record<string, string>;
		errors?: Record<string, string>;
		categories: string[];
		tagOptions?: string[];
		currency: string;
		today: string;
		submitLabel: string;
		action?: string;
		withFiles?: boolean;
	} = $props();

	let busy = $state(false);
</script>

<form
	method="POST"
	{action}
	enctype="multipart/form-data"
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
				Date
				<input type="date" name="date" required max={today} value={initial.date ?? today} />
				{#if errors.date}<span class="field-error">{errors.date}</span>{/if}
			</label>
		</div>
		<div class="pair">
			<label>
				Category
				<input
					name="category"
					list="expense-categories"
					required
					maxlength="40"
					value={initial.category ?? ''}
					placeholder="Pick or type a new one"
				/>
				<datalist id="expense-categories">
					{#each categories as c (c)}<option value={c}></option>{/each}
				</datalist>
				{#if errors.category}<span class="field-error">{errors.category}</span>{/if}
			</label>
			<label>
				Kind of work
				<select name="type" value={initial.type ?? ''}>
					<option value="">Not maintenance (e.g. insurance)</option>
					{#each SERVICE_TYPES as t (t)}<option value={t}>{SERVICE_TYPE_LABELS[t]}</option>{/each}
				</select>
			</label>
		</div>
		<div class="pair">
			<label>Vendor <input name="vendor" maxlength="100" value={initial.vendor ?? ''} /></label>
			<label>
				Tags
				<input name="tags" list="expense-tags" value={initial.tags ?? ''} placeholder="optional" />
				<datalist id="expense-tags">
					{#each tagOptions as t (t)}<option value={t}></option>{/each}
				</datalist>
			</label>
		</div>
		<label>Note <textarea name="note" maxlength="1000">{initial.note ?? ''}</textarea></label>
		{#if withFiles}
			<label>
				Receipt (optional)
				<input
					type="file"
					name="files"
					multiple
					accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,application/pdf"
				/>
			</label>
		{/if}
	</section>
	<div class="button-row"><button class="button" disabled={busy}>{submitLabel}</button></div>
</form>

<style>
	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
	}
</style>
