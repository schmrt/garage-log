<!-- Service record form: date, who did it, readings, which scheduled items were done (with
     parts), and any other work. Each line has a type: service, repair or upgrade. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { UNIT_SHORT } from '#lib/format.ts';
	import { SERVICE_TYPES, SERVICE_TYPE_LABELS } from '#lib/schedule-types.ts';
	import type { ServiceFormInitial } from '#lib/server/service-form.ts';

	let {
		items,
		meters,
		initial,
		errors = {},
		submitLabel,
		today,
		action,
		currency,
		tagOptions = []
	}: {
		items: { id: string; name: string; partsSpec: string }[];
		meters: { id: string; name: string; unit: string }[];
		initial: ServiceFormInitial;
		errors?: Record<string, string>;
		submitLabel: string;
		today: string;
		action?: string;
		currency: string;
		tagOptions?: string[];
	} = $props();

	// svelte-ignore state_referenced_locally
	let performedBy = $state(initial.performedBy);
	// svelte-ignore state_referenced_locally
	let done = $state<string[]>([...initial.done]);
	// svelte-ignore state_referenced_locally
	let other = $state(initial.other.map((o) => ({ ...o })));
	let busy = $state(false);

	// Items ticked when the form opened (from "Mark done") are listed first.
	// svelte-ignore state_referenced_locally
	const orderedItems = [
		...items.filter((i) => initial.done.includes(i.id)),
		...items.filter((i) => !initial.done.includes(i.id))
	];

	function addOther() {
		other.push({ description: '', type: 'service', parts: '' });
	}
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
				Date
				<input type="date" name="date" max={today} value={initial.date} required />
				{#if errors.date}<span class="field-error">{errors.date}</span>{/if}
			</label>
			<label>
				Done by
				<select name="performedBy" bind:value={performedBy}>
					<option value="self">Me</option>
					<option value="shop">A shop</option>
				</select>
			</label>
		</div>
		{#if performedBy === 'shop'}
			<label>Shop name <input name="shopName" maxlength="100" value={initial.shopName} /></label>
		{:else}
			<input type="hidden" name="shopName" value="" />
		{/if}
		{#each meters as meter (meter.id)}
			<label>
				{meter.name} at service ({UNIT_SHORT[meter.unit]})
				<input
					name="reading_{meter.id}"
					inputmode="decimal"
					value={initial.readings[meter.id] ?? ''}
				/>
				{#if errors[`reading_${meter.id}`]}<span class="field-error">
						{errors[`reading_${meter.id}`]}
					</span>{/if}
			</label>
		{/each}
	</section>

	{#if items.length > 0}
		<h2 class="panel-heading">Scheduled maintenance done</h2>
		<section class="panel">
			{#each orderedItems as item (item.id)}
				<div class="line">
					<label class="check">
						<input type="checkbox" name="done" value={item.id} bind:group={done} />
						<span>{item.name}</span>
					</label>
					{#if done.includes(item.id)}
						<div class="line-detail">
							<label>
								<span class="visually-hidden">Parts for {item.name}</span>
								<input
									name="parts_{item.id}"
									maxlength="500"
									placeholder="Parts used"
									value={initial.parts[item.id] ?? item.partsSpec}
								/>
							</label>
							<select
								name="type_{item.id}"
								value={initial.types[item.id] ?? 'service'}
								aria-label="Type"
							>
								{#each SERVICE_TYPES as t (t)}<option value={t}>
										{SERVICE_TYPE_LABELS[t]}
									</option>{/each}
							</select>
						</div>
					{/if}
				</div>
			{/each}
		</section>
	{/if}

	<h2 class="panel-heading">Other work</h2>
	<section class="panel">
		{#each other as row, i (i)}
			<div class="line other">
				<input
					name="otherDescription"
					maxlength="200"
					placeholder="What was done, e.g. Replaced headlight bulb"
					bind:value={row.description}
					aria-label="Description"
				/>
				<div class="line-detail">
					<input
						name="otherParts"
						maxlength="500"
						placeholder="Parts used"
						bind:value={row.parts}
						aria-label="Parts"
					/>
					<select name="otherType" bind:value={row.type} aria-label="Type">
						{#each SERVICE_TYPES as t (t)}<option value={t}>{SERVICE_TYPE_LABELS[t]}</option>{/each}
					</select>
				</div>
			</div>
		{/each}
		<div class="panel-row">
			<button type="button" class="link-button" onclick={addOther}>+ Add a line</button>
		</div>
	</section>
	{#if errors.lines}<p class="field-error">{errors.lines}</p>{/if}

	{#if !action}
		<!-- Only when logging a new service: files can be added to an existing one on its page. -->
		<label class="label">
			Receipts or photos (optional)
			<input
				type="file"
				name="files"
				multiple
				accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,application/pdf"
			/>
		</label>
	{/if}

	<section class="panel padded form">
		<div class="pair">
			<label>
				Total cost ({currency})
				<input name="cost" inputmode="decimal" value={initial.cost} placeholder="optional" />
				{#if errors.cost}<span class="field-error">{errors.cost}</span>{/if}
			</label>
			<label>
				Tags
				<input name="tags" list="service-tags" value={initial.tags} placeholder="e.g. diy winter" />
				<datalist id="service-tags">
					{#each tagOptions as t (t)}<option value={t}></option>{/each}
				</datalist>
			</label>
		</div>
		<p class="hint">The cost is saved once, as this service's expense.</p>
		<label>
			Notes
			<textarea name="notes" maxlength="5000">{initial.notes}</textarea>
		</label>
	</section>
	<div class="button-row">
		<button class="button" disabled={busy}>{submitLabel}</button>
	</div>
</form>

<style>
	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
	}
	.line {
		padding: 0.5rem 1rem;
		display: grid;
		gap: 0.5rem;
	}
	.line + .line {
		border-top: 0.5px solid var(--hairline);
	}
	/* Checkbox rows read as list items, not as small form labels. */
	.form .check {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: var(--tap);
		color: var(--text);
		font-size: 1rem;
	}
	.check input {
		width: 1.2rem;
		height: 1.2rem;
		flex-shrink: 0;
	}
	.line-detail {
		display: grid;
		grid-template-columns: 1fr 7.5rem;
		gap: 0.5rem;
	}
	.other {
		padding-top: 0.75rem;
		padding-bottom: 0.75rem;
	}
	.panel-row {
		border-top: 0.5px solid var(--hairline);
	}
</style>
