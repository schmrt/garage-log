<!-- Garage: one card per asset in the user's own order (never sorted by urgency).
     "Arrange" shows move buttons, and on desktop the cards can also be dragged. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import HeroImage from '#lib/components/HeroImage.svelte';
	import { STATE_LABELS } from '#lib/due-format.ts';
	import { formatMeter, UNIT_SHORT } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let arranging = $state(false);

	// Drag and drop: track which card is being dragged, reorder locally while hovering,
	// then post the new order to the `reorder` action when it is dropped.
	let draggingId = $state<string | null>(null);
	// Recomputed from the server's data, but can be overwritten while dragging.
	let order = $derived(data.cards.map((card) => card.asset.id));
	const cardsInOrder = $derived(
		order
			.map((id) => data.cards.find((card) => card.asset.id === id))
			.filter((card) => card !== undefined)
	);
	let reorderForm: HTMLFormElement | undefined = $state();

	function dragOver(event: DragEvent, overId: string) {
		if (!draggingId || draggingId === overId) return;
		event.preventDefault();
		const from = order.indexOf(draggingId);
		const to = order.indexOf(overId);
		const next = [...order];
		next.splice(from, 1);
		next.splice(to, 0, draggingId);
		order = next;
	}

	function drop() {
		draggingId = null;
		reorderForm?.requestSubmit();
	}
</script>

<svelte:head><title>Garage · {APP_NAME}</title></svelte:head>

<div class="heading">
	<h1 class="page-title">{data.show === 'inactive' ? 'Archived and sold' : 'Garage'}</h1>
	{#if data.show === 'active' && data.cards.length > 1}
		<button class="link-button" onclick={() => (arranging = !arranging)}>
			{arranging ? 'Done' : 'Arrange'}
		</button>
	{/if}
</div>

{#if data.cards.length === 0}
	<section class="panel padded empty">
		{#if data.show === 'inactive'}
			<p class="muted">Nothing archived or sold.</p>
		{:else}
			<p>Your garage is empty.</p>
			<a class="button" href={resolve('/assets/new')}>Add vehicle</a>
		{/if}
	</section>
{:else}
	<form
		method="POST"
		action="?/reorder"
		bind:this={reorderForm}
		use:enhance={() =>
			({ update }) =>
				update({ reset: false })}
		hidden
	>
		<input type="hidden" name="order" value={order.join(',')} />
	</form>

	<ul class="cards">
		{#each cardsInOrder as card, index (card.asset.id)}
			<li
				class="card"
				class:dragging={draggingId === card.asset.id}
				draggable={arranging}
				ondragstart={() => (draggingId = card.asset.id)}
				ondragover={(event) => dragOver(event, card.asset.id)}
				ondrop={(event) => {
					event.preventDefault();
					drop();
				}}
				ondragend={() => (draggingId = null)}
			>
				<a
					href={resolve('/assets/[id]', { id: card.asset.id })}
					class="card-link"
					draggable="false"
				>
					<div class="card-image"><HeroImage asset={card.asset} variant="card" /></div>
					<div class="card-body">
						<div class="card-name">{card.asset.name}</div>
						<div class="card-meta">
							{#if card.primaryMeter?.value != null}
								{formatMeter(card.primaryMeter.value, data.locale)}
								{UNIT_SHORT[card.primaryMeter.unit]}
							{:else}
								No reading yet
							{/if}
							{#if card.role !== 'owner'}· Shared with you{/if}
							{#if card.asset.status === 'sold'}· Sold{:else if card.asset.status === 'archived'}·
								Archived{/if}
						</div>
						{#if card.status}
							<div class="card-status">
								<span class="status-{card.status.state}">{STATE_LABELS[card.status.state]}</span>
								· {card.status.itemName}
							</div>
						{/if}
					</div>
				</a>
				{#if arranging}
					<form
						method="POST"
						action="?/move"
						class="move"
						use:enhance={() =>
							({ update }) =>
								update({ reset: false })}
					>
						<input type="hidden" name="assetId" value={card.asset.id} />
						<button
							class="button secondary"
							name="direction"
							value="up"
							disabled={index === 0}
							aria-label="Move {card.asset.name} up"
						>
							↑
						</button>
						<button
							class="button secondary"
							name="direction"
							value="down"
							disabled={index === cardsInOrder.length - 1}
							aria-label="Move {card.asset.name} down"
						>
							↓
						</button>
					</form>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<div class="footer-actions">
	{#if data.show === 'active'}
		{#if data.cards.length > 0}<a class="button" href={resolve('/assets/new')}>Add vehicle</a>{/if}
		<a class="link-button" href={resolve('/?show=inactive')}>Archived and sold</a>
		<a class="link-button" href={resolve('/reports')}>Reports</a>
		<a class="link-button" href={resolve('/projects')}>Projects</a>
	{:else}
		<a class="link-button" href={resolve('/')}>‹ Back to garage</a>
	{/if}
</div>

<style>
	.heading {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
	}
	.empty {
		text-align: center;
		display: grid;
		gap: 0.75rem;
		justify-items: center;
		padding: 2rem 1rem;
	}
	.cards {
		list-style: none;
		margin: 0 0 1.5rem;
		padding: 0;
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
	}
	.card {
		background: var(--panel);
		border-radius: var(--radius);
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}
	.card.dragging {
		opacity: 0.4;
	}
	.card[draggable='true'] {
		cursor: grab;
	}
	.card-link {
		color: var(--text);
		text-decoration: none;
		display: block;
	}
	.card-image {
		aspect-ratio: 16 / 9;
	}
	.card-body {
		padding: 0.7rem 1rem 0.85rem;
	}
	.card-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 1.15rem;
	}
	.card-meta {
		color: var(--text-muted);
		font-size: 0.9rem;
		font-variant-numeric: tabular-nums;
	}
	.card-status {
		font-size: 0.9rem;
		margin-top: 0.15rem;
		color: var(--text-muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.move {
		display: flex;
		gap: 0.5rem;
		padding: 0 1rem 0.85rem;
	}
	.move .button {
		flex: 1;
	}
	.footer-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
	}
	.footer-actions .link-button {
		display: inline-flex;
		align-items: center;
		text-decoration: none;
	}
</style>
