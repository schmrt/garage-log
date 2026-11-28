<!-- One inspection: answers in order, failed ones highlighted with their note and photo, and
     for each failure a way to plan the fix (a project card) or log it (a service record). -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import AttachmentList from '#lib/components/AttachmentList.svelte';
	import { formatDate, formatMeter } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const i = $derived(data.inspection);
	const LABEL = { pass: 'Pass', fail: 'Fail', na: 'N/A' };
	const serviceHref = (work: string) =>
		`${resolve('/assets/[id]/service/new', { id: data.asset.id })}?work=${encodeURIComponent(work)}`;
</script>

<svelte:head><title>{i.name} · {data.asset.name} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/assets/[id]/inspections', { id: data.asset.id })}>‹ Inspections</a></p>
<h1 class="page-title">{i.name}</h1>
<p class="muted">
	{formatDate(i.date, datePref, data.locale)}{#if i.meterValue != null}
		· {formatMeter(i.meterValue, data.locale)}{/if}
</p>
{#if data.warning}<p class="notice" role="status">{data.warning}</p>{/if}
{#if form && 'message' in form && form.message}<p class="form-message" role="alert">
		{form.message}
	</p>{/if}

<section class="panel">
	{#each data.results as r (r.id)}
		<div class="panel-row result" class:failed={r.result === 'fail'}>
			<div class="line">
				<span>{r.label}</span>
				<span class="verdict" data-kind={r.result}>{LABEL[r.result]}</span>
			</div>
			{#if r.note}<div class="hint">{r.note}</div>{/if}
			{#if data.photos.some((p) => p.inspectionResultId === r.id)}
				<AttachmentList files={data.photos.filter((p) => p.inspectionResultId === r.id)} />
			{/if}
			{#if r.result === 'fail' && canEdit}
				<div class="fix">
					{#if r.projectCardId}
						<a
							href={resolve('/assets/[id]/projects/[cardId]', {
								id: data.asset.id,
								cardId: r.projectCardId
							})}
						>
							Open its project card
						</a>
					{:else}
						<form method="POST" action="?/card" use:enhance>
							<input type="hidden" name="resultId" value={r.id} />
							<button class="link-button">Plan the fix as a project card</button>
						</form>
					{/if}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- serviceHref uses resolve() -->
					<a href={serviceHref(r.label)}>Log a fix as service</a>
				</div>
			{/if}
		</div>
	{/each}
</section>
{#if i.notes}<section class="panel padded notes">{i.notes}</section>{/if}

{#if canEdit}
	<form
		method="POST"
		action="?/delete"
		class="button-row delete"
		use:enhance={({ cancel }) => {
			if (!confirm('Delete this inspection and its photos?')) cancel();
		}}
	>
		<button class="button danger">Delete inspection</button>
	</form>
{/if}

<style>
	.result {
		display: grid;
		/* One full-width column (panel-row's space-between would shrink it). */
		grid-template-columns: minmax(0, 1fr);
		gap: 0.3rem;
	}
	.line {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.verdict[data-kind='pass'] {
		color: var(--status-ok);
	}
	.verdict[data-kind='fail'] {
		color: var(--status-overdue);
		font-weight: 600;
	}
	.verdict[data-kind='na'] {
		color: var(--text-muted);
	}
	.fix {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: center;
	}
	.notes {
		margin-top: 1rem;
		white-space: pre-wrap;
	}
	.delete {
		margin-top: 1rem;
	}
</style>
