<!-- Projects tab: a Kanban board of planned work. Columns stack on phones and sit side by side
     on wider screens. Cards move by drag and drop (desktop) or the Move to menu (any device). -->
<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import { formatDate, formatMoney } from '#lib/format.ts';
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const keep: SubmitFunction =
		() =>
		async ({ update }) =>
			update({ reset: false });
	const cardHref = (cardId: string) =>
		resolve('/assets/[id]/projects/[cardId]', { id: data.asset.id, cardId });
	const message = $derived(form && 'message' in form ? form.message : null);
	const finishCardId: string | null = $derived(
		form && 'finishCardId' in form && typeof form.finishCardId === 'string'
			? form.finishCardId
			: null
	);
	const finishTitle = $derived(
		data.columns.flatMap((c) => c.cards).find((c) => c.id === finishCardId)?.title
	);
	/** Which done columns show their older, folded-away cards. */
	let showOld = $state<Record<string, boolean>>({});

	// ---- Drag and drop (desktop). A hidden form carries the move, so it goes through the same
	// server action, access check and validation as the Move to menu.
	let moveForm: HTMLFormElement | undefined = $state();
	let dragCardId = $state<string | null>(null);
	let dropColumnId = $state<string | null>(null);
	let dropIndex = $state<number | null>(null);

	async function onDrop(event: DragEvent, columnId: string) {
		event.preventDefault();
		const list = event.currentTarget as HTMLElement;
		// The new position is the number of cards whose middle is above the pointer.
		const cards = [...list.querySelectorAll<HTMLElement>('[data-card-id]')].filter(
			(el) => el.dataset.cardId !== dragCardId
		);
		dropIndex = cards.filter((el) => {
			const box = el.getBoundingClientRect();
			return box.top + box.height / 2 < event.clientY;
		}).length;
		dropColumnId = columnId;
		// tick() waits until Svelte has written the hidden inputs, then the form is sent.
		await tick();
		moveForm?.requestSubmit();
	}
</script>

<svelte:head><title>Projects · {data.asset.name} · {APP_NAME}</title></svelte:head>

<div class="heading">
	<h1 class="page-title">Projects</h1>
	<a href={resolve('/projects')}>All vehicles</a>
</div>

{#if message}<p class="form-message" role="alert">{message}</p>{/if}
{#if form && 'done' in form}<p class="muted" role="status">{form.done}</p>{/if}
{#if finishCardId}
	<p class="notice" role="status">
		"{finishTitle}" is done.
		<a href="{cardHref(finishCardId)}?finish">Create a service record from it</a>, or leave it as
		is.
	</p>
{/if}

{#if data.columns.length === 0}
	<section class="panel padded empty">
		<p>Plan upgrades, repairs and restorations as cards on a board.</p>
		{#if canEdit}
			<form method="POST" action="?/setup" use:enhance>
				<button class="button">Start the board</button>
			</form>
			<p class="hint">Columns: {data.defaultSet.names.join(', ')}. You can change them later.</p>
		{/if}
	</section>
{:else}
	<form method="POST" action="?/move" bind:this={moveForm} use:enhance={keep} hidden>
		<input name="cardId" value={dragCardId ?? ''} />
		<input name="columnId" value={dropColumnId ?? ''} />
		<input name="index" value={dropIndex ?? ''} />
	</form>

	<div class="board">
		{#each data.columns as column (column.id)}
			{@const visible = column.cards.filter((c) => !c.collapsed || showOld[column.id])}
			{@const folded = column.cards.filter((c) => c.collapsed).length}
			<section class="column panel" aria-label={column.name}>
				<h2 class="column-title">
					{column.name}
					<span class="muted">{column.cards.length}</span>
					{#if column.isDone}<span class="muted done-tag">· done</span>{/if}
				</h2>
				<ul
					class="cards"
					ondragover={(e) => {
						if (canEdit && dragCardId) e.preventDefault();
					}}
					ondrop={(e) => onDrop(e, column.id)}
				>
					{#each visible as card, i (card.id)}
						<li
							class="card"
							data-card-id={card.id}
							draggable={canEdit}
							ondragstart={() => (dragCardId = card.id)}
							ondragend={() => (dragCardId = null)}
						>
							<a class="card-link" href={cardHref(card.id)}>
								<span class="title">{card.title}</span>
								<span class="meta">
									{#if card.priority === 'high'}<span class="high">High</span> ·{/if}
									{card.type === 'other'
										? 'Project'
										: card.type[0].toUpperCase() + card.type.slice(1)}
									{#if card.targetDate}· by {formatDate(
											card.targetDate,
											datePref,
											data.locale
										)}{/if}
									{#if card.checklistTotal > 0}· ☑ {card.checklistDone}/{card.checklistTotal}{/if}
									{#if card.partsCents > 0 || card.budgetCents != null}
										· {formatMoney(
											card.partsCents,
											card.currency,
											data.locale
										)}{#if card.budgetCents != null}
											of {formatMoney(card.budgetCents, card.currency, data.locale)}{/if}
									{/if}
								</span>
							</a>
							{#if canEdit}
								<!-- The touch-friendly way to move: pick a column, or nudge up and down. -->
								<form method="POST" class="move" use:enhance={keep}>
									<input type="hidden" name="cardId" value={card.id} />
									<input type="hidden" name="direction" value="" />
									<select
										name="columnId"
										aria-label="Move {card.title} to"
										onchange={(e) => {
											const f = e.currentTarget.form!;
											const v = e.currentTarget.value;
											if (v === 'up' || v === 'down') {
												(f.elements.namedItem('direction') as HTMLInputElement).value = v;
												f.action = '?/nudge';
											} else f.action = '?/move';
											f.requestSubmit();
										}}
									>
										<option value="" selected disabled>Move to…</option>
										{#if i > 0}<option value="up">↑ Up</option>{/if}
										{#if i < visible.length - 1}<option value="down">↓ Down</option>{/if}
										{#each data.columns.filter((c) => c.id !== column.id) as other (other.id)}
											<option value={other.id}>{other.name}</option>
										{/each}
									</select>
								</form>
							{/if}
						</li>
					{:else}
						<li class="empty-col muted">{canEdit ? 'Drop cards here' : 'Nothing here'}</li>
					{/each}
				</ul>
				{#if folded > 0}
					<button
						class="link-button"
						onclick={() => (showOld = { ...showOld, [column.id]: !showOld[column.id] })}
					>
						{showOld[column.id] ? 'Hide' : 'Show'}
						{folded} finished more than 30 days ago
					</button>
				{/if}
				{#if canEdit}
					<form method="POST" action="?/addCard" class="add-card" use:enhance>
						<input type="hidden" name="columnId" value={column.id} />
						<input
							name="title"
							maxlength="120"
							required
							placeholder="Add a card"
							aria-label="New card in {column.name}"
						/>
						<button class="button secondary">Add</button>
					</form>
				{/if}
			</section>
		{/each}
	</div>

	{#if canEdit}
		<details class="columns-admin">
			<summary>Change columns</summary>
			<section class="panel">
				{#each data.columns as column, ci (column.id)}
					<div class="panel-row column-row">
						<form method="POST" action="?/renameColumn" class="rename" use:enhance={keep}>
							<input type="hidden" name="columnId" value={column.id} />
							<input
								name="name"
								maxlength="40"
								required
								value={column.name}
								aria-label="Column name"
							/>
							<button class="link-button">Rename</button>
						</form>
						<form method="POST" class="column-tools" use:enhance={keep}>
							<input type="hidden" name="columnId" value={column.id} />
							<button
								class="link-button"
								formaction="?/moveColumn"
								name="direction"
								value="up"
								disabled={ci === 0}
							>
								←
							</button>
							<button
								class="link-button"
								formaction="?/moveColumn"
								name="direction"
								value="down"
								disabled={ci === data.columns.length - 1}
							>
								→
							</button>
							{#if column.isDone}
								<span class="muted">Done column</span>
							{:else}
								<button class="link-button" formaction="?/setDone">Make done column</button>
								<button class="link-button danger-text" formaction="?/deleteColumn">Delete</button>
							{/if}
						</form>
					</div>
				{/each}
				<form method="POST" action="?/addColumn" class="panel-row rename" use:enhance>
					<input
						name="name"
						maxlength="40"
						required
						placeholder="New column"
						aria-label="New column name"
					/>
					<button class="button secondary">Add column</button>
				</form>
				<form method="POST" action="?/saveDefault" class="panel-row" use:enhance>
					<button class="link-button">Use these columns for my new boards</button>
				</form>
			</section>
		</details>
	{/if}
{/if}

<style>
	.heading {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		margin-bottom: 1rem;
	}
	.heading h1 {
		margin: 0;
	}
	.empty {
		display: grid;
		gap: 0.75rem;
		justify-items: center;
		text-align: center;
		padding: 2rem 1rem;
	}
	/* Phones: one column under another. Wider screens: side by side, scrolling within the board. */
	.board {
		display: grid;
		gap: 1rem;
	}
	@media (min-width: 760px) {
		.board {
			grid-auto-flow: column;
			grid-auto-columns: minmax(15rem, 1fr);
			overflow-x: auto;
			align-items: start;
			padding-bottom: 0.5rem;
		}
	}
	.column {
		padding: 0.75rem;
		display: grid;
		gap: 0.5rem;
	}
	.column-title {
		font-size: 1rem;
		margin: 0;
	}
	.done-tag {
		font-weight: 400;
	}
	.cards {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.5rem;
		min-height: 3rem;
	}
	.card {
		border: 0.5px solid var(--hairline);
		border-radius: 8px;
		background: var(--panel);
		padding: 0.5rem 0.6rem;
		display: grid;
		gap: 0.25rem;
	}
	.card[draggable='true'] {
		cursor: grab;
	}
	.card-link {
		display: grid;
		gap: 0.15rem;
		color: var(--text);
		text-decoration: none;
		min-height: var(--tap);
		align-content: center;
	}
	.title {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.meta {
		font-size: 0.85rem;
		color: var(--text-muted);
	}
	.high {
		color: var(--status-overdue);
	}
	.move select {
		width: 100%;
		font-size: 0.85rem;
	}
	.empty-col {
		padding: 0.75rem;
		text-align: center;
		font-size: 0.9rem;
	}
	.add-card,
	.rename {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}
	.add-card input,
	.rename input {
		flex: 1;
		min-width: 0;
	}
	.columns-admin {
		margin-top: 1.5rem;
	}
	.columns-admin summary {
		color: var(--action);
		cursor: pointer;
		min-height: var(--tap);
		display: flex;
		align-items: center;
	}
	.column-row {
		display: grid;
		/* One full-width column (panel-row's space-between would shrink it). */
		grid-template-columns: minmax(0, 1fr);
		gap: 0.25rem;
	}
	.column-tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		align-items: center;
	}
</style>
