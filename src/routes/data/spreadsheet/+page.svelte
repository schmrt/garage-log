<!-- Spreadsheet import, step 1: upload a file, say what it holds and which vehicle it is for.
     Templates show the expected columns. Past imports can be undone here. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const KINDS = {
		service: 'Service history',
		expense: 'Expenses',
		reading: 'Mileage readings',
		fuel: 'Fill-ups'
	} as const;
	let busy = $state(false);
</script>

<svelte:head><title>Import a spreadsheet · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/data')}>‹ Export and import</a></p>
<h1 class="page-title">Import a spreadsheet</h1>
<p class="muted">
	Bring history from Excel or Google Sheets (download as .xlsx or .csv). Nothing is saved until you
	check the preview.
</p>

{#if data.done}<p class="muted" role="status">Imported {data.done} rows.</p>{/if}
{#if form && 'undone' in form}<p class="muted" role="status">
		Import undone: {form.undone} records removed.
	</p>{/if}
{#if form && 'message' in form && form.message}<p class="form-message" role="alert">
		{form.message}
	</p>{/if}

<section class="panel padded">
	<form
		method="POST"
		action="?/upload"
		enctype="multipart/form-data"
		class="form"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update();
				busy = false;
			};
		}}
	>
		<label>
			File (.xlsx or .csv)
			<input
				type="file"
				name="file"
				accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
				required
			/>
		</label>
		<label>
			It holds
			<select name="kind">
				{#each Object.entries(KINDS) as [value, label] (value)}<option {value}>
						{label}
					</option>{/each}
			</select>
		</label>
		<label>
			For
			<select name="target" required>
				{#each data.assets as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
				<option value="column">Several vehicles (the file has a vehicle column)</option>
			</select>
		</label>
		<div class="button-row">
			<button class="button" disabled={busy}>{busy ? 'Reading…' : 'Next: check columns'}</button>
		</div>
	</form>
</section>
<p class="hint">
	Templates:
	<a href={resolve('/data/spreadsheet/template?kind=service')}>service history</a> ·
	<a href={resolve('/data/spreadsheet/template?kind=expense')}>expenses</a> ·
	<a href={resolve('/data/spreadsheet/template?kind=reading')}>readings</a> ·
	<a href={resolve('/data/spreadsheet/template?kind=fuel')}>fill-ups</a>. Fill-up amounts are read
	in your volume unit from Account.
</p>

{#if data.imports.length > 0}
	<h2 class="panel-heading">Past imports</h2>
	<section class="panel">
		{#each data.imports as imp (imp.id)}
			<div class="panel-row">
				<div>
					<div>{imp.fileName}</div>
					<div class="hint">
						{KINDS[imp.kind]} · {imp.rowCount} rows · {new Intl.DateTimeFormat(data.locale, {
							dateStyle: 'medium'
						}).format(new Date(imp.createdAt))}
						{#if imp.undoneAt}· undone{/if}
					</div>
				</div>
				{#if !imp.undoneAt}
					<form
						method="POST"
						action="?/undo"
						use:enhance={({ cancel }) => {
							if (!confirm(`Remove everything imported from ${imp.fileName}?`)) cancel();
						}}
					>
						<input type="hidden" name="batchId" value={imp.id} />
						<button class="link-button danger-text">Undo</button>
					</form>
				{/if}
			</div>
		{/each}
	</section>
{/if}

<style>
	.danger-text {
		color: var(--status-overdue);
	}
</style>
