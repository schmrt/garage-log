<!-- Import preview: what is in the file and what importing would do, with the choice between
     merging (default), importing as a copy, or (admin, whole-instance files) a full restore. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const LABELS: Record<string, string> = {
		users: 'Accounts',
		assets: 'Vehicles',
		meters: 'Meters',
		meterReadings: 'Readings',
		scheduleItems: 'Schedule items',
		scheduleEvents: 'Skips and snoozes',
		serviceRecords: 'Service records',
		serviceLineItems: 'Service lines',
		expenses: 'Expenses',
		attachments: 'Files',
		expenseCategories: 'Your categories',
		assetShares: 'Shares',
		garagePositions: 'Garage order',
		notificationChannels: 'Notification channels',
		notificationRoutes: 'Reminder settings'
	};
	const modes = $derived([
		['merge', 'Merge', 'Add what is missing; update records only where the file has a newer copy.'],
		[
			'copy',
			'Import as a copy',
			'Everything gets new IDs, so it sits alongside what is already here.'
		],
		...(data.canRestore
			? [
					[
						'restore',
						'Full restore',
						'Also brings back accounts, sharing and notification channels.'
					]
				]
			: [])
	]);
	let busy = $state(false);
</script>

<svelte:head><title>Import · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/data')}>‹ Export and import</a></p>
<h1 class="page-title">Import preview</h1>

{#if data.problem}
	<p class="form-message" role="alert">{data.problem}</p>
	<form method="POST" action="?/cancel">
		<button class="button secondary">Discard upload</button>
	</form>
{:else if data.manifest}
	<p class="muted">
		Exported {new Intl.DateTimeFormat(data.locale, {
			dateStyle: 'medium',
			timeStyle: 'short'
		}).format(new Date(data.manifest.exportedAt))}
		from version {data.manifest.appVersion} ·
		{data.manifest.scope.type === 'instance'
			? 'whole instance'
			: data.manifest.scope.type === 'user'
				? 'one person’s garage'
				: 'one vehicle'}
		{#if data.assetNames.length > 0}· {data.assetNames.slice(0, 5).join(', ')}{data.assetNames
				.length > 5
				? '…'
				: ''}{/if}
	</p>

	<h2 class="panel-heading">How to import</h2>
	<form method="GET" class="panel">
		{#each modes as [value, label, hint] (value)}
			<label class="panel-row mode">
				<input
					type="radio"
					name="mode"
					{value}
					checked={data.mode === value}
					onchange={(e) => e.currentTarget.form?.requestSubmit()}
				/>
				<span><strong>{label}</strong><br /><span class="hint">{hint}</span></span>
			</label>
		{/each}
		<noscript>
			<div class="panel-row"><button class="button secondary">Update preview</button></div>
		</noscript>
	</form>

	<h2 class="panel-heading">What would change</h2>
	<section class="panel">
		<div class="panel-row head">
			<span></span><span>New</span><span>Updated</span><span>Unchanged</span>
		</div>
		{#each Object.entries(data.counts) as [key, c] (key)}
			<div class="panel-row counts">
				<span>{LABELS[key] ?? key}</span><span>{c.new}</span><span>{c.update}</span><span
					class="muted"
				>
					{c.unchanged}
				</span>
			</div>
		{/each}
	</section>
	{#if data.mode !== 'restore'}
		<p class="hint">
			Imported vehicles belong to you. Sharing and notification settings are not imported.
		</p>
	{/if}

	{#if form?.message}<p class="form-message" role="alert">{form.message}</p>{/if}
	<div class="button-row">
		<form
			method="POST"
			action="?/apply"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update();
					busy = false;
				};
			}}
		>
			<input type="hidden" name="mode" value={data.mode} />
			<button class="button" disabled={busy}>{busy ? 'Importing…' : 'Import'}</button>
		</form>
		<form method="POST" action="?/cancel"><button class="link-button">Cancel</button></form>
	</div>
{/if}

<style>
	.mode {
		justify-content: flex-start;
		align-items: flex-start;
		gap: 0.75rem;
		cursor: pointer;
	}
	.mode input {
		margin-top: 0.3rem;
		width: 1.1rem;
		height: 1.1rem;
	}
	.counts,
	.head {
		display: grid;
		/* minmax(0, …) lets long names wrap instead of pushing the numbers off a phone screen. */
		grid-template-columns: minmax(0, 1fr) 3rem 4.25rem 5.25rem;
		gap: 0.4rem;
		font-variant-numeric: tabular-nums;
	}
	.counts span:not(:first-child),
	.head span {
		text-align: right;
	}
	.head {
		font-size: 0.8rem;
		color: var(--text-muted);
		min-height: 0;
	}
</style>
