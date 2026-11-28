<!-- Inspections tab: start a checklist (pre-trip, pre-ride…) or open a past inspection.
     Your own checklists are made under Account → My templates. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import { formatDate } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const startHref = (templateId: string) =>
		`${resolve('/assets/[id]/inspections/new', { id: data.asset.id })}?template=${encodeURIComponent(templateId)}`;
</script>

<svelte:head><title>Inspections · {data.asset.name} · {APP_NAME}</title></svelte:head>

<h1 class="page-title">Inspections</h1>

{#if canEdit}
	<h2 class="panel-heading">Start a checklist</h2>
	<section class="panel">
		{#each data.templates as t (t.id)}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- startHref uses resolve() -->
			<a class="panel-row row-link" href={startHref(t.id)}>
				<span>{t.name}{t.builtIn ? '' : ' (yours)'}</span>
				<span class="muted">{t.count} items ›</span>
			</a>
		{/each}
		<a class="panel-row" href={resolve('/account/templates')}>Make your own checklist</a>
	</section>
{/if}

<h2 class="panel-heading">Past inspections</h2>
<section class="panel">
	{#each data.inspections as i (i.id)}
		<a
			class="panel-row row-link"
			href={resolve('/assets/[id]/inspections/[inspectionId]', {
				id: data.asset.id,
				inspectionId: i.id
			})}
		>
			<span>{i.name} <span class="muted">· {formatDate(i.date, datePref, data.locale)}</span></span>
			<span class:failed={i.failed > 0}>
				{i.failed > 0 ? `${i.failed} failed` : `All ${i.total} OK`}
			</span>
		</a>
	{:else}
		<div class="panel-row muted">None yet.</div>
	{/each}
</section>

<style>
	.row-link {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		color: var(--text);
		text-decoration: none;
	}
	.failed {
		color: var(--status-overdue);
	}
</style>
