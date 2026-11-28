<!-- Components tab: installed parts first, then the shelf and retired ones, each with the
     distance or hours it has done. A form adds a new part (it starts on the shelf). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import { formatMeter, UNIT_SHORT } from '#lib/format.ts';
	import { COMPONENT_TYPE_LABELS } from '#lib/component-labels.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const groups = $derived([
		{ title: 'Installed', items: data.components.filter((c) => c.status === 'installed') },
		{ title: 'On the shelf', items: data.components.filter((c) => c.status === 'shelf') },
		{ title: 'Retired', items: data.components.filter((c) => c.status === 'retired') }
	]);
	const useText = (use: Partial<Record<string, number>>) =>
		Object.entries(use)
			.map(([unit, v]) => `${formatMeter(v ?? 0, data.locale)} ${UNIT_SHORT[unit]}`)
			.join(' · ') || 'not used yet';
	const errors = $derived(form && 'errors' in form ? form.errors : undefined);
</script>

<svelte:head><title>Components · {data.asset.name} · {APP_NAME}</title></svelte:head>

<h1 class="page-title">Components</h1>
<p class="muted">
	Parts with a life of their own: tire sets, chains, batteries, brake pads, a fork. Each keeps its
	own mileage or hours, even when moved to another vehicle.
</p>

{#each groups as group (group.title)}
	{#if group.items.length > 0}
		<h2 class="panel-heading">{group.title}</h2>
		<section class="panel">
			{#each group.items as c (c.id)}
				<a
					class="panel-row row-link"
					href={resolve('/assets/[id]/components/[componentId]', {
						id: data.asset.id,
						componentId: c.id
					})}
				>
					<span>
						{c.name}
						<span class="muted">
							· {COMPONENT_TYPE_LABELS[c.type]}{c.brand ? ` · ${c.brand}` : ''}
						</span>
					</span>
					<span class="muted use">{useText(c.use)}</span>
				</a>
			{/each}
		</section>
	{/if}
{/each}
{#if data.components.length === 0}
	<section class="panel padded"><p class="muted">No components yet.</p></section>
{/if}

{#if canEdit}
	<h2 class="panel-heading">Add a component</h2>
	<section class="panel padded">
		<form method="POST" action="?/add" class="form">
			<div class="pair">
				<label>
					Name
					<input name="name" maxlength="80" required placeholder="e.g. Winter tires" />
					{#if errors?.name}<span class="field-error">{errors.name}</span>{/if}
				</label>
				<label>
					Type
					<select name="type">
						{#each Object.entries(COMPONENT_TYPE_LABELS) as [value, label] (value)}
							<option {value}>{label}</option>
						{/each}
					</select>
				</label>
			</div>
			<div class="pair">
				<label>Brand <input name="brand" maxlength="80" /></label>
				<label>Part number <input name="partNumber" maxlength="80" /></label>
			</div>
			<div class="pair">
				<label>Purchase date <input type="date" name="purchaseDate" /></label>
				<label>
					Cost ({data.user?.prefCurrency ?? 'USD'})
					<input name="costCents" inputmode="decimal" />
					{#if errors?.costCents}<span class="field-error">{errors.costCents}</span>{/if}
				</label>
			</div>
			<label>Notes <input name="notes" maxlength="2000" /></label>
			<div class="button-row"><button class="button">Add component</button></div>
		</form>
	</section>
{/if}

<style>
	.row-link {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		color: var(--text);
		text-decoration: none;
	}
	.use {
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
	}
</style>
