<!-- All projects across the garage, grouped by vehicle, with a vehicle filter and a switch to
     include finished cards. The filter is a plain GET form, so a view can be bookmarked. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import { formatDate } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const groups = $derived(
		data.assets
			.map((a) => ({ ...a, cards: data.cards.filter((c) => c.assetId === a.id) }))
			.filter((g) => g.cards.length > 0)
	);
</script>

<svelte:head><title>Projects · {APP_NAME}</title></svelte:head>

<h1 class="page-title">Projects</h1>

<form method="GET" class="filters">
	<label class="label">
		Vehicle
		<select name="asset" value={data.asset} onchange={(e) => e.currentTarget.form?.requestSubmit()}>
			<option value="">All vehicles</option>
			{#each data.assets as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
		</select>
	</label>
	<label class="check">
		<input
			type="checkbox"
			name="show"
			value="done"
			checked={data.showDone}
			onchange={(e) => e.currentTarget.form?.requestSubmit()}
		/>
		Include finished
	</label>
	<noscript><button class="button secondary">Apply</button></noscript>
</form>

{#each groups as group (group.id)}
	<h2 class="panel-heading">
		<a href={resolve('/assets/[id]/projects', { id: group.id })}>{group.name}</a>
	</h2>
	<section class="panel">
		{#each group.cards as card (card.id)}
			<a
				class="panel-row row-link"
				href={resolve('/assets/[id]/projects/[cardId]', { id: group.id, cardId: card.id })}
			>
				<span class="title">{card.title}</span>
				<span class="muted">
					{card.columnName}{#if card.targetDate}
						· {formatDate(card.targetDate, datePref, data.locale)}{/if}
				</span>
			</a>
		{/each}
	</section>
{:else}
	<section class="panel padded"><p class="muted">No projects to show.</p></section>
{/each}

<style>
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: end;
		margin-bottom: 1rem;
	}
	.row-link {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		color: var(--text);
		text-decoration: none;
	}
	.title {
		overflow-wrap: anywhere;
	}
	.muted {
		white-space: nowrap;
	}
</style>
