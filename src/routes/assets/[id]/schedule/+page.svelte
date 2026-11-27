<!-- Schedule tab: all maintenance items with their status, sorted by urgency.
     Tap an item to edit it, skip it, snooze it, or mark it done. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import DueRow from '#lib/components/DueRow.svelte';
	import { describeInterval } from '#lib/due-format.ts';
	import { formatDate } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const fd = (ymd: string) => formatDate(ymd, datePref, data.locale);
	const itemHref = (itemId: string) =>
		resolve('/assets/[id]/schedule/[itemId]', { id: data.asset.id, itemId });
	const doneHref = (itemId: string) =>
		`${resolve('/assets/[id]/service/new', { id: data.asset.id })}?items=${itemId}`;
</script>

<svelte:head><title>Schedule · {data.asset.name} · {APP_NAME}</title></svelte:head>

<div class="heading">
	<h1 class="page-title">Schedule</h1>
	{#if canEdit}
		<a class="button" href={resolve('/assets/[id]/schedule/new', { id: data.asset.id })}>
			Add item
		</a>
	{/if}
</div>

{#if data.active.length === 0 && data.paused.length === 0 && data.finished.length === 0}
	<section class="panel padded empty">
		<p>Nothing scheduled yet.</p>
		{#if canEdit && data.hasStarter}
			<a class="button" href={resolve('/assets/[id]/schedule/starter', { id: data.asset.id })}>
				Use a starter schedule
			</a>
		{/if}
	</section>
{/if}

{#if data.active.length > 0}
	<section class="panel">
		{#each data.active as { item, due, meter } (item.id)}
			<DueRow
				name={item.name}
				{due}
				unit={meter?.unit ?? null}
				locale={data.locale}
				href={itemHref(item.id)}
			>
				{#snippet actions()}
					<!-- doneHref() uses resolve() and adds ?items=. -->
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
					{#if canEdit}<a class="link-button" href={doneHref(item.id)}>Mark done</a>{/if}
				{/snippet}
			</DueRow>
		{/each}
	</section>
{/if}

{#if data.finished.length > 0}
	<h2 class="panel-heading">Done (one-off)</h2>
	<section class="panel">
		{#each data.finished as { item, due, meter } (item.id)}
			<DueRow
				name={item.name}
				{due}
				unit={meter?.unit ?? null}
				locale={data.locale}
				href={itemHref(item.id)}
			/>
		{/each}
	</section>
{/if}

{#if data.paused.length > 0}
	<h2 class="panel-heading">Paused</h2>
	<section class="panel">
		{#each data.paused as { item, meter } (item.id)}
			<a class="panel-row row-link" href={itemHref(item.id)}>
				<span>{item.name}</span>
				<span class="muted">{describeInterval(item, meter?.unit ?? null, data.locale, fd)}</span>
			</a>
		{/each}
	</section>
{/if}

{#if canEdit && data.hasStarter && data.active.length > 0}
	<p>
		<a href={resolve('/assets/[id]/schedule/starter', { id: data.asset.id })}>
			Add items from a starter schedule
		</a>
	</p>
{/if}

{#if canEdit && data.active.length + data.finished.length > 0}
	<!-- Saves the repeating items (intervals, parts specs, notes) for setting up another vehicle. -->
	<details class="save-template">
		<summary>Save this schedule as my template</summary>
		<form method="POST" action="?/saveTemplate" class="form" use:enhance>
			<label class="label">
				Template name
				<input name="templateName" maxlength="60" required value={`${data.asset.name} schedule`} />
			</label>
			<!-- A failed save sends either a field message (no name) or a general one (nothing to save). -->
			{#if form && 'errors' in form && (form.errors?.templateName || form.message)}
				<p class="form-message" role="alert">{form.errors?.templateName ?? form.message}</p>
			{/if}
			{#if form && 'templateSaved' in form}
				<p class="notice" role="status">
					Saved "{form.templateSaved}". It is offered when you add a vehicle, and on any vehicle's
					starter schedule.
				</p>
			{/if}
			<div class="button-row"><button class="button secondary">Save template</button></div>
		</form>
	</details>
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
	.save-template {
		margin-top: 1.5rem;
	}
	.save-template summary {
		min-height: var(--tap);
		display: flex;
		align-items: center;
		color: var(--action);
		cursor: pointer;
	}
	.row-link {
		color: var(--text);
		text-decoration: none;
	}
</style>
