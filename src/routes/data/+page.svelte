<!-- Export and import: download your garage (or, for the admin, the whole instance) as one
     .zip, or upload one to bring data in. Spreadsheet import has its own page. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let progress = $state<number | null>(null);
	let problem = $state<string | null>(null);

	/**
	 * Sends the file as the raw body of a PUT, with a progress bar. A plain form post would be
	 * held in memory on the server; this streams to disk, so large exports work.
	 */
	function upload(event: SubmitEvent) {
		event.preventDefault();
		const input = (event.currentTarget as HTMLFormElement).querySelector(
			'input[type=file]'
		) as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		problem = null;
		progress = 0;
		const xhr = new XMLHttpRequest();
		xhr.open('PUT', resolve('/import/upload'));
		xhr.setRequestHeader('content-type', 'application/zip');
		xhr.upload.onprogress = (e) => {
			if (e.lengthComputable) progress = Math.round((e.loaded / e.total) * 100);
		};
		xhr.onload = () => {
			progress = null;
			if (xhr.status !== 200) {
				problem = 'The upload failed. Check the file and try again.';
				return;
			}
			const { id } = JSON.parse(xhr.responseText) as { id: string };
			void goto(resolve('/import/[id]', { id }));
		};
		xhr.onerror = () => {
			progress = null;
			problem = 'The upload failed. Check your connection and try again.';
		};
		xhr.send(file);
	}
</script>

<svelte:head><title>Export and import · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/account')}>‹ Account</a></p>
<h1 class="page-title">Export and import</h1>
{#if data.imported}<p class="muted" role="status">Import finished.</p>{/if}

<h2 class="panel-heading">Export</h2>
<section class="panel">
	<a class="panel-row row-link" href={resolve('/export?scope=user')} download>
		<span>
			Everything I own<br /><span class="hint">
				Vehicles, history, expenses, schedules and files, as one .zip
			</span>
		</span>
		<span aria-hidden="true">↓</span>
	</a>
	{#if data.isAdmin}
		<a class="panel-row row-link" href={resolve('/export?scope=instance')} download>
			<span>
				Whole instance<br /><span class="hint">
					Every account and vehicle, without Discord webhook URLs
				</span>
			</span>
			<span aria-hidden="true">↓</span>
		</a>
		<a class="panel-row row-link" href={resolve('/export?scope=instance&secrets=1')} download>
			<span>
				Whole instance, with secrets<br /><span class="hint">
					Includes webhook URLs. Keep this file private.
				</span>
			</span>
			<span aria-hidden="true">↓</span>
		</a>
	{/if}
</section>
<p class="hint">
	To export one vehicle, use its Settings tab. Spreadsheets: each vehicle's History and Expenses
	tabs download CSV.
</p>

<h2 class="panel-heading">Import a Garage Log export</h2>
<section class="panel padded">
	<form class="form" onsubmit={upload}>
		<label>
			Export file (.zip)
			<input type="file" accept=".zip,application/zip" required />
		</label>
		{#if progress !== null}
			<progress max="100" value={progress}>{progress}%</progress>
		{/if}
		{#if problem}<p class="form-message" role="alert">{problem}</p>{/if}
		<div class="button-row">
			<button class="button" disabled={progress !== null}>
				{progress !== null ? `Uploading ${progress}%` : 'Upload and preview'}
			</button>
		</div>
		<p class="hint">Nothing changes until you confirm on the preview.</p>
	</form>
</section>

<section class="panel">
	<a class="panel-row row-link" href={resolve('/data/spreadsheet')}>
		<span>
			Import from a spreadsheet<br /><span class="hint">
				Service history, expenses, readings or fill-ups from Excel or CSV
			</span>
		</span>
		<span aria-hidden="true">›</span>
	</a>
</section>

<style>
	.row-link {
		color: var(--text);
		text-decoration: none;
	}
	progress {
		width: 100%;
	}
</style>
