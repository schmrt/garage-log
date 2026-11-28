<!-- Running a checklist on a phone: one row per item with large Pass / Fail / N/A buttons, and a
     note and photo for anything that needs one. Everything is sent when you press Save. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	let answers = $state<string[]>(data.template.items.map(() => ''));
	const answered = $derived(answers.filter(Boolean).length);
	let busy = $state(false);
	const OPTIONS = [
		{ value: 'pass', label: 'Pass' },
		{ value: 'fail', label: 'Fail' },
		{ value: 'na', label: 'N/A' }
	];
</script>

<svelte:head><title>{data.template.name} · {data.asset.name} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/assets/[id]/inspections', { id: data.asset.id })}>‹ Inspections</a></p>
<h1 class="page-title">{data.template.name}</h1>
{#if form && 'message' in form && form.message}<p class="form-message" role="alert">
		{form.message}
	</p>{/if}

<form
	method="POST"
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
	<input type="hidden" name="name" value={data.template.name} />
	<section class="panel padded pair">
		<label>
			Date <input type="date" name="date" required max={data.today} value={data.today} />
		</label>
		<label>
			Mileage <input name="meterValue" inputmode="decimal" value={data.meterValue ?? ''} />
		</label>
	</section>

	<section class="panel">
		{#each data.template.items as item, i (i)}
			<!-- A labelled group rather than a fieldset: fieldsets lay out unpredictably as grids. -->
			<div class="panel-row item" role="group" aria-labelledby="item-{i}">
				<span class="item-label" id="item-{i}">{item}</span>
				<input type="hidden" name="label_{i}" value={item} />
				<div class="choices">
					{#each OPTIONS as o (o.value)}
						<label class="choice" class:chosen={answers[i] === o.value} data-kind={o.value}>
							<input
								type="radio"
								name="result_{i}"
								value={o.value}
								bind:group={answers[i]}
								required
							/>
							{o.label}
						</label>
					{/each}
				</div>
				{#if answers[i] === 'fail'}
					<input
						name="note_{i}"
						maxlength="500"
						placeholder="What's wrong?"
						aria-label="Note for {item}"
					/>
					<label class="photo">
						Photo <input type="file" name="photo_{i}" accept="image/*" capture="environment" />
					</label>
				{:else}
					<input type="hidden" name="note_{i}" value="" />
				{/if}
			</div>
		{/each}
	</section>

	<label>Notes <textarea name="notes" rows="3" maxlength="2000"></textarea></label>
	<div class="button-row">
		<button class="button" disabled={busy}>
			{busy ? 'Saving…' : `Save (${answered} of ${data.template.items.length} answered)`}
		</button>
	</div>
</form>

<style>
	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
	}
	.item {
		display: grid;
		/* One full-width column; panel-row's space-between would otherwise shrink it to fit. */
		grid-template-columns: minmax(0, 1fr);
		justify-content: stretch;
		align-items: stretch;
		gap: 0.5rem;
	}
	.item :global(input[name^='note_']) {
		width: 100%;
		box-sizing: border-box;
	}
	.item + .item {
		border-top: 0.5px solid var(--hairline);
	}
	.item-label {
		font-weight: 600;
	}
	.choices {
		min-width: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.4rem;
	}
	.choice {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: var(--tap);
		border: 0.5px solid var(--hairline);
		border-radius: 8px;
		cursor: pointer;
		color: var(--text);
		font-size: 0.95rem;
	}
	.choice input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.choice:focus-within {
		outline: 2px solid var(--action);
	}
	.choice.chosen[data-kind='pass'] {
		color: var(--status-ok);
		border-color: var(--status-ok);
		font-weight: 600;
	}
	.choice.chosen[data-kind='fail'] {
		color: var(--status-overdue);
		border-color: var(--status-overdue);
		font-weight: 600;
	}
	.choice.chosen[data-kind='na'] {
		color: var(--text-muted);
		border-color: var(--text-muted);
		font-weight: 600;
	}
	.photo {
		font-size: 0.9rem;
		color: var(--text-muted);
	}
</style>
