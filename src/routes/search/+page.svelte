<!-- Search results grouped by asset. Matched words are highlighted; each result links to its
     service record, expense, schedule item, project card, file or asset. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { SearchHit } from '#lib/server/search.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const KIND_LABEL: Record<SearchHit['kind'], string> = {
		asset: 'Vehicle',
		service: 'Service',
		expense: 'Expense',
		file: 'File',
		schedule: 'Schedule',
		card: 'Project'
	};

	function href(hit: SearchHit): string {
		const id = hit.assetId;
		switch (hit.kind) {
			case 'service':
				return resolve('/assets/[id]/service/[recordId]', { id, recordId: hit.recordId });
			case 'expense':
				return resolve('/assets/[id]/expenses/[expenseId]', { id, expenseId: hit.recordId });
			case 'schedule':
				return resolve('/assets/[id]/schedule/[itemId]', { id, itemId: hit.recordId });
			case 'card':
				return resolve('/assets/[id]/projects/[cardId]', { id, cardId: hit.recordId });
			case 'file':
				return resolve('/files/[attachmentId]/[variant]', {
					attachmentId: hit.recordId,
					variant: 'original'
				});
			default:
				return resolve('/assets/[id]', { id });
		}
	}

	/** Splits the snippet at the server's \u0001 … \u0002 markers, so matches can be highlighted without HTML. */
	function parts(snippet: string): { text: string; hit: boolean }[] {
		// eslint-disable-next-line no-control-regex -- the markers are control characters on purpose
		const pieces = snippet.split(/(\u0001[^\u0002]*\u0002)/);
		return pieces
			.filter(Boolean)
			.map((p) =>
				p.startsWith('\u0001') ? { text: p.slice(1, -1), hit: true } : { text: p, hit: false }
			);
	}
</script>

{#snippet highlighted(snippet: string)}{#each parts(snippet) as p, i (i)}{#if p.hit}<mark>
				{p.text}
			</mark>{:else}{p.text}{/if}{/each}{/snippet}

<svelte:head><title>Search · {APP_NAME}</title></svelte:head>

<h1 class="page-title">Search</h1>
<form method="GET" class="search-form" role="search">
	<!-- svelte-ignore a11y_autofocus -->
	<input
		type="search"
		name="q"
		value={data.q}
		placeholder="Part numbers, vendors, notes, tags, file names"
		aria-label="Search"
		autofocus={!data.q}
	/>
	<button class="button">Search</button>
</form>

{#if data.q}
	<p class="muted">
		{data.count === 0 ? 'No matches.' : `${data.count} ${data.count === 1 ? 'match' : 'matches'}`}
	</p>
{/if}

{#each data.groups as group (group.assetId)}
	<h2 class="panel-heading">{group.name}</h2>
	<section class="panel">
		{#each group.hits as hit (hit.kind + hit.recordId)}
			<!-- href() builds every link with resolve(). -->
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a
				class="panel-row result"
				href={href(hit)}
				target={hit.kind === 'file' ? '_blank' : undefined}
				rel={hit.kind === 'file' ? 'noopener' : undefined}
			>
				<div class="main">
					<div class="title">{hit.title || KIND_LABEL[hit.kind]}</div>
					<div class="hint">
						{KIND_LABEL[hit.kind]}
						{#if hit.snippet && hit.snippet !== hit.title}
							· {@render highlighted(hit.snippet)}
						{/if}
					</div>
				</div>
				<span class="muted" aria-hidden="true">›</span>
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{/each}
	</section>
{/each}

<style>
	.search-form {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.5rem;
		margin-bottom: 1rem;
	}
	.result {
		color: var(--text);
		text-decoration: none;
	}
	.main {
		min-width: 0;
	}
	.title {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	mark {
		background: light-dark(#fff3b0, #5a4a00);
		color: inherit;
		border-radius: 2px;
	}
</style>
