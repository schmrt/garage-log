<!-- Spreadsheet import: map columns (guessed from the headers), settle the date order if
     needed, and preview each row as ready, already here or invalid before importing. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const s = $derived(data.settings);
	const keep =
		() =>
		({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) =>
			update({ reset: false });
	let configForm: HTMLFormElement | undefined = $state();
	const resubmit = () => configForm?.requestSubmit();
	let busy = $state(false);
</script>

<svelte:head><title>Import {data.fileName} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/data/spreadsheet')}>‹ Import a spreadsheet</a></p>
<h1 class="page-title">{data.fileName}</h1>
<p class="muted">{data.assetName ? `Into ${data.assetName}` : 'Vehicles taken from the file'}</p>

<form
	method="POST"
	action="?/configure"
	class="panel padded form"
	bind:this={configForm}
	use:enhance={keep}
>
	<div class="pair">
		{#if data.sheetNames.length > 1}
			<label>
				Sheet
				<select name="sheet" value={String(s.sheet)} onchange={resubmit}>
					{#each data.sheetNames as name, i (i)}<option value={String(i)}>{name}</option>{/each}
				</select>
			</label>
		{/if}
		<label>
			Header row number
			<input name="headerRow" inputmode="numeric" value={s.headerRow} onchange={resubmit} />
		</label>
	</div>

	<h2 class="panel-heading flush">Columns</h2>
	<div class="mapping">
		{#each data.fields as field (field.key)}
			{#if !(field.key === 'vehicle' && s.assetId)}
				<label>
					{field.label}{field.required ? ' *' : ''}
					<select
						name="map_{field.key}"
						value={s.mapping[field.key] == null ? '' : String(s.mapping[field.key])}
						onchange={resubmit}
					>
						<option value="">— not in this file —</option>
						{#each data.headers as header, i (i)}<option value={String(i)}>{header}</option>{/each}
					</select>
				</label>
			{/if}
		{/each}
	</div>

	{#if data.needsDateOrder || s.dateOrder}
		<label>
			Dates like 03/04/2025 mean
			<select name="dateOrder" value={s.dateOrder ?? ''} onchange={resubmit}>
				<option value="" disabled>Choose…</option>
				<option value="mdy">month/day/year (March 4)</option>
				<option value="dmy">day/month/year (3 April)</option>
			</select>
		</label>
	{/if}
	{#if s.kind === 'service'}
		<label class="check">
			<input type="checkbox" name="matchSchedule" checked={s.matchSchedule} onchange={resubmit} />
			Match work to schedule items with the same name, so their "last done" comes from this history
		</label>
	{/if}
	<noscript><button class="button secondary">Update preview</button></noscript>
</form>

<h2 class="panel-heading">Preview</h2>
<p class="counts">
	<span class="status-ok">{data.counts.ready} ready</span> ·
	<span class="muted">{data.counts.duplicate} already here</span> ·
	<span class={data.counts.invalid ? 'status-overdue' : 'muted'}>
		{data.counts.invalid} invalid
	</span>
</p>

<div class="table-wrap panel">
	<table>
		<thead>
			<tr>
				<th>Row</th><th>Status</th>{#each data.headers as h, i (i)}<th>{h}</th>{/each}
			</tr>
		</thead>
		<tbody>
			{#each data.rows as row (row.line)}
				<tr class={row.status}>
					<td class="num">{row.line}</td>
					<td class="status">
						{#if row.status === 'ready'}<span class="status-ok">
								Ready
							</span>{:else if row.status === 'duplicate'}<span class="muted">
								Already here
							</span>{:else}<span class="status-overdue">{row.reason}</span>{/if}
					</td>
					{#each data.headers.map((_, i) => i) as i (i)}<td>{row.cells[i] ?? ''}</td>{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
{#if data.total > data.rows.length}<p class="hint">
		Showing the first {data.rows.length} of {data.total} rows; all are counted above.
	</p>{/if}

{#if form?.message}<p class="form-message" role="alert">{form.message}</p>{/if}
<div class="button-row actions">
	<form
		method="POST"
		action="?/import"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update();
				busy = false;
			};
		}}
	>
		<button class="button" disabled={busy || data.counts.ready === 0}>
			{busy ? 'Importing…' : `Import ${data.counts.ready} rows`}
		</button>
	</form>
	{#if data.counts.invalid > 0}
		<a
			class="button secondary"
			href={resolve('/data/spreadsheet/[id]/invalid.csv', { id: data.uploadId })}
			download
		>
			Download invalid rows
		</a>
	{/if}
	<form method="POST" action="?/cancel"><button class="link-button">Cancel</button></form>
</div>
<p class="hint">
	Fix invalid rows in the downloaded file and upload it again; rows already imported are recognised
	and skipped.
</p>

<style>
	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
	}
	.mapping {
		display: grid;
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
	}
	.flush {
		margin: 0.5rem 0 0;
	}
	.form .check {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		color: var(--text);
		font-size: 0.95rem;
	}
	.check input {
		width: 1.2rem;
		height: 1.2rem;
		flex-shrink: 0;
	}
	.counts {
		margin: 0 0 0.5rem;
	}
	.table-wrap {
		overflow-x: auto;
	}
	table {
		border-collapse: collapse;
		font-size: 0.85rem;
		width: 100%;
	}
	th,
	td {
		text-align: left;
		padding: 0.4rem 0.6rem;
		border-bottom: 0.5px solid var(--hairline);
		white-space: nowrap;
	}
	th {
		color: var(--text-muted);
		font-weight: 500;
	}
	td.status {
		white-space: normal;
		min-width: 9rem;
	}
	.num {
		font-variant-numeric: tabular-nums;
	}
	tr.duplicate td {
		color: var(--text-muted);
	}
	.actions {
		margin-top: 1rem;
	}
</style>
