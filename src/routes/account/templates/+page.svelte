<!-- My templates: the starter schedules you saved, with what each holds and a delete button.
     Save one from a vehicle's Schedule tab ("Save this schedule as my template"). -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import { ASSET_TYPE_LABELS } from '#lib/asset-types.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const errors = $derived(form && 'errors' in form ? form.errors : undefined);
</script>

<svelte:head><title>My templates · {APP_NAME}</title></svelte:head>

<p class="back"><a href={resolve('/account')}>‹ Account</a></p>
<h1 class="page-title">My templates</h1>
<p class="muted">
	Starter schedules saved from your vehicles. To make one, open a vehicle's Schedule tab and choose
	"Save this schedule as my template".
</p>

{#if data.templates.length === 0}
	<section class="panel padded"><p class="muted">No saved templates yet.</p></section>
{:else}
	<section class="panel">
		{#each data.templates as t (t.id)}
			<div class="row">
				<div>
					<strong>{t.name}</strong>
					<div class="muted">
						{ASSET_TYPE_LABELS[t.assetType]} · {t.items.length} items: {t.items
							.map((i) => i.name)
							.join(', ')}
					</div>
				</div>
				<form method="POST" action="?/delete" use:enhance>
					<input type="hidden" name="templateId" value={t.id} />
					<button class="link-button danger-text" aria-label="Delete {t.name}">Delete</button>
				</form>
			</div>
		{/each}
	</section>
{/if}

<h2 class="panel-heading">Inspection checklists</h2>
<p class="muted">
	Your own checklists, offered on a vehicle's Inspections tab next to the built-in ones.
</p>
{#if form && 'done' in form}<p class="muted" role="status">{form.done}</p>{/if}
<section class="panel">
	{#each data.checklists as t (t.id)}
		<div class="row">
			<div>
				<strong>{t.name}</strong>
				<div class="muted">
					{t.assetType ? ASSET_TYPE_LABELS[t.assetType] : 'Any vehicle'} · {t.items.join(', ')}
				</div>
			</div>
			<form method="POST" action="?/deleteChecklist" use:enhance>
				<input type="hidden" name="checklistId" value={t.id} />
				<button class="link-button danger-text" aria-label="Delete {t.name}">Delete</button>
			</form>
		</div>
	{:else}
		<div class="row muted">No checklists of your own yet.</div>
	{/each}
</section>

<section class="panel padded new-checklist">
	<form method="POST" action="?/addChecklist" class="form" use:enhance>
		<label>
			Name
			<input name="name" maxlength="60" required placeholder="e.g. Before a long trip" />
			{#if errors?.name}<span class="field-error">{errors.name}</span>{/if}
		</label>
		<label>
			For
			<select name="assetType">
				<option value="">Any vehicle</option>
				{#each Object.entries(ASSET_TYPE_LABELS) as [value, label] (value)}
					<option {value}>{label}</option>
				{/each}
			</select>
		</label>
		<label>
			Items, one per line
			<textarea name="items" rows="6" required placeholder="Tire pressures&#10;Lights&#10;Oil level"
			></textarea>
			{#if errors?.items}<span class="field-error">{errors.items}</span>{/if}
		</label>
		<div class="button-row"><button class="button secondary">Add checklist</button></div>
	</form>
</section>

<style>
	.new-checklist {
		margin-top: 1rem;
	}
	.back {
		margin: 0 0 0.5rem;
	}
	.row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		padding: 0.75rem 1rem;
	}
	.row + .row {
		border-top: 0.5px solid var(--hairline);
	}
</style>
