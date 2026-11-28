<!-- One maintenance item: status at the top with Mark done / Skip / Snooze, then the edit
     form, then pause and delete. Viewers see the status only. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import DueRow from '#lib/components/DueRow.svelte';
	import ScheduleItemForm from '#lib/components/ScheduleItemForm.svelte';
	import { describeInterval } from '#lib/due-format.ts';
	import { formatDate, formatMeter, UNIT_SHORT } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const fd = (ymd: string) => formatDate(ymd, datePref, data.locale);
	const unit = $derived(data.meter?.unit ?? null);
	const last = $derived(data.due.lastDone);
	const lastText = $derived(
		`${last.kind === 'baseline' ? 'Counting from' : last.kind === 'skip' ? 'Skipped' : 'Last done'} ${fd(last.date)}` +
			(last.meterValue != null && unit
				? ` at ${formatMeter(last.meterValue, data.locale)} ${UNIT_SHORT[unit]}`
				: '')
	);
	const failed = $derived(form && 'errors' in form ? form : null);
	const keep =
		() =>
		({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) =>
			update({ reset: false });
</script>

<svelte:head><title>{data.item.name} · {data.asset.name} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/assets/[id]/schedule', { id: data.asset.id })}>‹ Schedule</a></p>
<h1 class="page-title">{data.item.name}</h1>
<p class="muted">
	{describeInterval(data.item, unit, data.locale, fd)}{data.item.active ? '' : ' · Paused'}{data
		.item.muted
		? ' · Reminders muted'
		: ''}
</p>

{#if form && 'done' in form && form.done}<p class="muted" role="status">{form.done}</p>{/if}
{#if form && 'message' in form && form.message}<p class="form-message" role="alert">
		{form.message}
	</p>{/if}

<section class="panel">
	<DueRow name={lastText} due={data.due} {unit} locale={data.locale} />
	{#if data.item.partsSpec}<div class="panel-row">
			<span class="muted">Parts</span><span>{data.item.partsSpec}</span>
		</div>{/if}
	{#if data.item.notes}<div class="panel-row notes">{data.item.notes}</div>{/if}
	{#each data.linkedSpecs as spec (spec.id)}
		<div class="panel-row spec">
			<span class="muted">{spec.label}</span><span class="spec-value">{spec.value || '—'}</span>
		</div>
	{/each}
</section>

{#if canEdit && data.specGroups.some((g) => g.entries.length > 0)}
	<!-- Which specs this item shows here and on the service form, e.g. oil capacity and filter. -->
	<details class="spec-picker">
		<summary>Choose specs to show with this item</summary>
		<form method="POST" action="?/specs" class="panel padded form" use:enhance>
			{#each data.specGroups as group (group.name)}
				{#if group.entries.length > 0}
					<fieldset>
						<legend>{group.name}</legend>
						{#each group.entries as e (e.id)}
							<label class="check">
								<input
									type="checkbox"
									name="specEntryId"
									value={e.id}
									checked={data.linkedSpecs.some((l) => l.id === e.id)}
								/>
								{e.label}{e.value ? `: ${e.value}` : ''}
							</label>
						{/each}
					</fieldset>
				{/if}
			{/each}
			<div class="button-row"><button class="button secondary">Save</button></div>
		</form>
	</details>
{/if}

{#if canEdit && data.due.state !== 'done'}
	<div class="button-row actions">
		<a
			class="button"
			href="{resolve('/assets/[id]/service/new', { id: data.asset.id })}?items={data.item.id}"
		>
			Mark done
		</a>
		<form
			method="POST"
			action="?/skip"
			use:enhance={({ cancel }) => {
				if (!confirm('Skip this time? Counting restarts today without logging a service.'))
					cancel();
			}}
		>
			<button class="button secondary">Skip</button>
		</form>
	</div>

	<h2 class="panel-heading">Snooze</h2>
	<section class="panel padded">
		<form method="POST" action="?/snooze" class="snooze" use:enhance>
			<label>Days <input name="snoozeDays" inputmode="numeric" placeholder="e.g. 14" /></label>
			{#if unit}<label>
					or {UNIT_SHORT[unit]}
					<input name="snoozeMeter" inputmode="decimal" placeholder="e.g. 300" />
				</label>{/if}
			<button class="button secondary">Snooze</button>
		</form>
		<p class="hint">
			Delays this occurrence only. The next one counts from when the work is actually done.
		</p>
	</section>
{/if}

{#if canEdit}
	<h2 class="panel-heading">Edit</h2>
	<div class="edit">
		{#key data.item.updatedAt}
			<ScheduleItemForm
				meters={data.meters}
				components={data.components}
				initial={failed?.values ?? data.values}
				errors={failed?.errors ?? {}}
				submitLabel="Save changes"
				today={data.today}
				editing
				action="?/save"
			/>
		{/key}
	</div>

	<h2 class="panel-heading">More</h2>
	<section class="panel padded button-row">
		{#if data.item.muted}
			<form method="POST" action="?/unmute" use:enhance={keep}>
				<button class="button secondary">Unmute reminders</button>
			</form>
		{:else}
			<form method="POST" action="?/mute" use:enhance={keep}>
				<button class="button secondary">Mute reminders</button>
			</form>
		{/if}
		{#if data.item.active}
			<form method="POST" action="?/pause" use:enhance={keep}>
				<button class="button secondary">Pause</button>
			</form>
		{:else}
			<form method="POST" action="?/resume" use:enhance={keep}>
				<button class="button secondary">Resume</button>
			</form>
		{/if}
		<form
			method="POST"
			action="?/delete"
			use:enhance={({ cancel }) => {
				if (!confirm(`Delete "${data.item.name}"? Service history keeps its entries.`)) cancel();
			}}
		>
			<button class="button danger">Delete item</button>
		</form>
	</section>
{/if}

<style>
	.spec {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.spec-value {
		font-weight: 600;
		text-align: right;
		overflow-wrap: anywhere;
	}
	.spec-picker summary {
		color: var(--action);
		cursor: pointer;
		min-height: var(--tap);
		display: flex;
		align-items: center;
	}
	fieldset {
		border: none;
		padding: 0;
		margin: 0 0 0.5rem;
	}
	legend {
		font-weight: 600;
		padding: 0;
	}
	.actions {
		margin: 1rem 0 1.5rem;
	}
	.snooze {
		display: grid;
		grid-template-columns: 1fr 1fr auto;
		gap: 0.75rem;
		align-items: end;
	}
	.snooze label {
		display: grid;
		gap: 0.35rem;
		font-size: 0.9rem;
		color: var(--text-muted);
	}
	.notes {
		white-space: pre-wrap;
	}
	.edit :global(form) {
		margin-bottom: 1.5rem;
	}
	@media (max-width: 420px) {
		.snooze {
			grid-template-columns: 1fr 1fr;
		}
		.snooze button {
			grid-column: 1 / -1;
		}
	}
</style>
