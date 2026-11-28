<!-- One project card: notes (Markdown), checklist, parts with the total against the budget,
     links and files. Editors can change everything; finished cards can be logged as a service. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import AttachmentList from '#lib/components/AttachmentList.svelte';
	import UploadFiles from '#lib/components/UploadFiles.svelte';
	import { centsToInput, formatDate, formatMoney } from '#lib/format.ts';
	import { renderMarkdown } from '#lib/markdown.ts';
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const c = $derived(data.card);
	const money = (cents: number) => formatMoney(cents, c.currency, data.locale);
	const keep: SubmitFunction =
		() =>
		async ({ update }) =>
			update({ reset: false });
	// Field messages from a failed save, by field name.
	const errors = $derived(
		(form && 'errors' in form ? form.errors : undefined) as Record<string, string> | undefined
	);
	const message = $derived(form && 'message' in form ? form.message : null);
	const STATUS: Record<string, string> = {
		to_buy: 'To buy',
		ordered: 'Ordered',
		on_hand: 'On hand',
		installed: 'Installed'
	};
	const TYPES = { service: 'Service', repair: 'Repair', upgrade: 'Upgrade', other: 'Other' };
	const PRIORITIES = { low: 'Low', normal: 'Normal', high: 'High' };
</script>

<svelte:head><title>{c.title} · {data.asset.name} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/assets/[id]/projects', { id: data.asset.id })}>‹ Projects</a></p>
<h1 class="page-title">{c.title}</h1>
<p class="muted">
	{data.column.name} · {TYPES[c.type]} · {PRIORITIES[c.priority]} priority
	{#if c.targetDate}· target {formatDate(c.targetDate, datePref, data.locale)}{/if}
	{#if c.remind}· reminder on{/if}
</p>
{#if form && 'done' in form}<p class="muted" role="status">{form.done}</p>{/if}
{#if message}<p class="form-message" role="alert">{message}</p>{/if}

{#if c.serviceRecordId}
	<p class="notice">
		Logged as a
		<a
			href={resolve('/assets/[id]/service/[recordId]', {
				id: data.asset.id,
				recordId: c.serviceRecordId
			})}
		>
			service record
		</a>.
	</p>
{/if}

{#if canEdit && data.column.isDone && !c.serviceRecordId && !data.finish}
	<p class="notice">
		Done.
		<a
			href="{resolve('/assets/[id]/projects/[cardId]', { id: data.asset.id, cardId: c.id })}?finish"
		>
			Log it as a service
		</a>, if you want it in the history.
	</p>
{/if}

{#if data.finish}
	<h2 class="panel-heading">Log this as a service?</h2>
	<section class="panel padded">
		<form method="POST" action="?/finish" class="form">
			<p class="hint">
				Creates a service record (and an expense if there is a cost) and copies this card's files to
				it. Optional: you can skip this and the card stays done.
			</p>
			<div class="pair">
				<label>
					Date
					<input type="date" name="date" required max={data.finish.date} value={data.finish.date} />
				</label>
				<label>
					Mileage
					<input name="meterValue" inputmode="decimal" value={data.finish.meterValue ?? ''} />
				</label>
			</div>
			<label>
				Work done
				<input name="description" maxlength="200" required value={data.finish.description} />
				{#if errors?.description}<span class="field-error">{errors?.description}</span>{/if}
			</label>
			<label>Parts <input name="parts" maxlength="500" value={data.finish.parts} /></label>
			<label>
				Total cost ({c.currency})
				<input name="cost" inputmode="decimal" value={centsToInput(data.finish.costCents)} />
			</label>
			<div class="button-row">
				<button class="button">Create service record</button>
				<a
					class="link-button"
					href={resolve('/assets/[id]/projects/[cardId]', { id: data.asset.id, cardId: c.id })}
				>
					Not now
				</a>
			</div>
		</form>
	</section>
{/if}

{#if canEdit}
	<form method="POST" action="?/move" class="move-row" use:enhance>
		<label>
			Column
			<select
				name="columnId"
				value={c.columnId}
				onchange={(e) => e.currentTarget.form?.requestSubmit()}
			>
				{#each data.columns as col (col.id)}<option value={col.id}>{col.name}</option>{/each}
			</select>
		</label>
	</form>
{/if}

{#if c.notes}
	<!-- renderMarkdown escapes all text first, so this HTML is safe. -->
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	<section class="panel padded notes">{@html renderMarkdown(c.notes)}</section>
{/if}

<h2 class="panel-heading">Checklist</h2>
<section class="panel">
	{#each data.checklist as item (item.id)}
		<div class="panel-row check-row">
			{#if canEdit}
				<form method="POST" action="?/toggleChecklist" use:enhance={keep}>
					<input type="hidden" name="itemId" value={item.id} />
					<input type="hidden" name="done" value={item.done ? '' : 'on'} />
					<button
						class="tick"
						class:on={item.done}
						aria-pressed={item.done}
						aria-label="{item.done ? 'Untick' : 'Tick'} {item.text}"
					>
						{item.done ? '☑' : '☐'}
					</button>
				</form>
			{:else}
				<span class="tick" class:on={item.done}>{item.done ? '☑' : '☐'}</span>
			{/if}
			<span class:struck={item.done}>{item.text}</span>
			{#if canEdit}
				<form method="POST" action="?/deleteChecklist" use:enhance={keep}>
					<input type="hidden" name="itemId" value={item.id} />
					<button class="link-button danger-text" aria-label="Delete {item.text}">✕</button>
				</form>
			{/if}
		</div>
	{:else}
		<div class="panel-row muted">No checklist.</div>
	{/each}
	{#if canEdit}
		<form method="POST" action="?/addChecklist" class="panel-row add-row" use:enhance>
			<input
				name="text"
				maxlength="200"
				required
				placeholder="Add a step"
				aria-label="New checklist step"
			/>
			<button class="button secondary">Add</button>
		</form>
	{/if}
</section>

<h2 class="panel-heading">Parts</h2>
<section class="panel">
	{#each data.parts as part (part.id)}
		<div class="panel-row part">
			<div class="part-main">
				<div>
					{part.quantity !== 1 ? `${part.quantity} × ` : ''}{part.name}
					{#if part.partNumber}<span class="muted">· {part.partNumber}</span>{/if}
				</div>
				<div class="hint">
					{#if part.vendor}{part.vendor}{/if}
					{#if part.link}
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- an outside shop link -->
						· <a href={part.link} target="_blank" rel="noopener noreferrer">link</a>
					{/if}
					{#if part.costCents != null}· {money(Math.round(part.costCents * part.quantity))}{/if}
				</div>
			</div>
			{#if canEdit}
				<form method="POST" action="?/partStatus" use:enhance={keep}>
					<input type="hidden" name="partId" value={part.id} />
					<select
						name="status"
						value={part.status}
						aria-label="Status of {part.name}"
						onchange={(e) => e.currentTarget.form?.requestSubmit()}
					>
						{#each Object.entries(STATUS) as [value, label] (value)}<option {value}>
								{label}
							</option>{/each}
					</select>
				</form>
				<form method="POST" action="?/deletePart" use:enhance={keep}>
					<input type="hidden" name="partId" value={part.id} />
					<button class="link-button danger-text" aria-label="Delete {part.name}">✕</button>
				</form>
			{:else}
				<span class="muted">{STATUS[part.status]}</span>
			{/if}
		</div>
	{:else}
		<div class="panel-row muted">No parts.</div>
	{/each}
	<div class="panel-row total">
		<span>Total</span>
		<span>
			{money(data.partsCents)}
			{#if c.budgetCents != null}
				of {money(c.budgetCents)} budget
				{#if data.partsCents > c.budgetCents}<span class="over">
						· over by {money(data.partsCents - c.budgetCents)}
					</span>{/if}
			{/if}
		</span>
	</div>
	{#if canEdit}
		<details class="panel-row">
			<summary>Add a part</summary>
			<form method="POST" action="?/addPart" class="form" use:enhance>
				<div class="pair">
					<label>Part <input name="name" maxlength="120" required /></label>
					<label>Part number <input name="partNumber" maxlength="80" /></label>
				</div>
				<div class="pair">
					<label>Quantity <input name="quantity" inputmode="decimal" value="1" /></label>
					<label>Cost each ({c.currency}) <input name="costCents" inputmode="decimal" /></label>
				</div>
				<div class="pair">
					<label>Vendor <input name="vendor" maxlength="100" /></label>
					<label>
						Status
						<select name="status">
							{#each Object.entries(STATUS) as [value, label] (value)}<option {value}>
									{label}
								</option>{/each}
						</select>
					</label>
				</div>
				<label>Link <input name="link" type="url" placeholder="https://…" /></label>
				{#if errors?.link}<span class="field-error">{errors?.link}</span>{/if}
				{#if errors?.name}<span class="field-error">{errors?.name}</span>{/if}
				<div class="button-row"><button class="button secondary">Add part</button></div>
			</form>
		</details>
	{/if}
</section>

<h2 class="panel-heading">Links</h2>
<section class="panel">
	{#each data.links as link (link.id)}
		<div class="panel-row link-row">
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- an outside link -->
			<a href={link.url} target="_blank" rel="noopener noreferrer" class="wrap">
				{link.label || link.url}
			</a>
			{#if canEdit}
				<form method="POST" action="?/deleteLink" use:enhance={keep}>
					<input type="hidden" name="linkId" value={link.id} />
					<button class="link-button danger-text" aria-label="Delete link">✕</button>
				</form>
			{/if}
		</div>
	{:else}
		<div class="panel-row muted">No links.</div>
	{/each}
	{#if canEdit}
		<form method="POST" action="?/addLink" class="panel-row add-row" use:enhance>
			<input name="url" type="url" required placeholder="https://…" aria-label="Link address" />
			<input name="label" maxlength="120" placeholder="Label (optional)" aria-label="Link label" />
			<button class="button secondary">Add</button>
		</form>
		{#if errors?.url}<p class="field-error">{errors?.url}</p>{/if}
	{/if}
</section>

<h2 class="panel-heading">Files</h2>
<section class="panel">
	<AttachmentList files={data.files} canDelete={canEdit} />
	{#if data.files.length === 0 && !canEdit}<div class="panel-row muted">No files.</div>{/if}
	{#if canEdit}
		<UploadFiles
			tagOptions={data.tagOptions}
			error={form && 'uploadError' in form ? form.uploadError : null}
		/>
	{/if}
</section>

{#if canEdit}
	<h2 class="panel-heading">Edit</h2>
	<section class="panel padded">
		<form method="POST" action="?/save" class="form" use:enhance={keep}>
			<label>
				Title
				<input name="title" maxlength="120" required value={c.title} />
				{#if errors?.title}<span class="field-error">{errors?.title}</span>{/if}
			</label>
			<label>
				Notes (Markdown: **bold**, *italic*, - lists, [link](https://…))
				<textarea name="notes" rows="5" maxlength="10000">{c.notes}</textarea>
			</label>
			<div class="pair">
				<label>
					Kind
					<select name="type" value={c.type}>
						{#each Object.entries(TYPES) as [value, label] (value)}<option {value}>
								{label}
							</option>{/each}
					</select>
				</label>
				<label>
					Priority
					<select name="priority" value={c.priority}>
						{#each Object.entries(PRIORITIES) as [value, label] (value)}<option {value}>
								{label}
							</option>{/each}
					</select>
				</label>
			</div>
			<div class="pair">
				<label>
					Target date
					<input type="date" name="targetDate" value={c.targetDate ?? ''} />
				</label>
				<label>
					Budget ({c.currency})
					<input name="budgetCents" inputmode="decimal" value={centsToInput(c.budgetCents)} />
				</label>
			</div>
			<label class="check">
				<input type="checkbox" name="remind" checked={c.remind} />
				Remind me as the target date nears (through my notification channel)
			</label>
			<label>
				Schedule item
				<select name="scheduleItemId" value={c.scheduleItemId ?? ''}>
					<option value="">None</option>
					{#each data.scheduleItems as item (item.id)}<option value={item.id}>
							{item.name}
						</option>{/each}
				</select>
				{#if errors?.scheduleItemId}<span class="field-error">{errors?.scheduleItemId}</span>{/if}
			</label>
			<label>
				Tags
				<input name="tags" list="card-tags" value={c.tags} />
				<datalist id="card-tags">
					{#each data.tagOptions as t (t)}<option value={t}></option>{/each}
				</datalist>
			</label>
			<div class="button-row"><button class="button">Save</button></div>
		</form>
	</section>
	<form
		method="POST"
		action="?/delete"
		class="button-row delete"
		use:enhance={({ cancel }) => {
			if (!confirm(`Delete "${c.title}" with its checklist, parts and files?`)) cancel();
		}}
	>
		<button class="button danger">Delete card</button>
	</form>
{/if}

<style>
	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
	}
	.move-row {
		margin-bottom: 1rem;
		max-width: 20rem;
	}
	.move-row label {
		display: grid;
		gap: 0.35rem;
		font-size: 0.9rem;
		color: var(--text-muted);
	}
	.notes :global(p),
	.notes :global(ul),
	.notes :global(ol) {
		margin: 0 0 0.6rem;
	}
	.notes :global(:last-child) {
		margin-bottom: 0;
	}
	.check-row,
	.link-row,
	.part {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
	.check-row span:not(.tick),
	.link-row a,
	.part-main {
		flex: 1;
		min-width: 0;
	}
	.tick {
		background: none;
		border: none;
		font-size: 1.3rem;
		min-width: var(--tap);
		min-height: var(--tap);
		color: var(--text-muted);
		cursor: pointer;
	}
	.tick.on {
		color: var(--status-ok);
	}
	.struck {
		text-decoration: line-through;
		color: var(--text-muted);
	}
	.add-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.add-row input {
		flex: 1 1 10rem;
		min-width: 0;
	}
	.total {
		display: flex;
		justify-content: space-between;
		font-weight: 600;
	}
	.over {
		color: var(--status-overdue);
	}
	.wrap {
		overflow-wrap: anywhere;
	}
	summary {
		color: var(--action);
		cursor: pointer;
		min-height: var(--tap);
		display: flex;
		align-items: center;
	}
	.delete {
		margin-top: 1rem;
	}
</style>
