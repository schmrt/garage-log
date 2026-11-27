<!-- Admin backups: download a full backup, switch nightly backups on or off, list saved ones.
     Restoring is done outside the app; the steps are shown here and in the README. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const size = (bytes: number) =>
		bytes < 1024 * 1024
			? `${Math.max(1, Math.round(bytes / 1024))} KB`
			: `${(bytes / 1024 / 1024).toFixed(1)} MB`;
</script>

<svelte:head><title>Backups · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/account')}>‹ Account</a></p>
<h1 class="page-title">Backups</h1>
{#if form?.done}<p class="muted" role="status">{form.done}</p>{/if}

<section class="panel padded">
	<p>A full backup is the database plus every uploaded photo and file, in one .zip.</p>
	<a class="button" href={resolve('/admin/backups/download')} download>Download full backup</a>
</section>

<h2 class="panel-heading">Nightly backup</h2>
<section class="panel padded">
	<form
		method="POST"
		action="?/nightly"
		class="form"
		use:enhance={() =>
			({ update }) =>
				update({ reset: false })}
	>
		<label class="check">
			<input type="checkbox" name="nightly" checked={data.nightly} />
			Save a full backup every night at 03:00 ({data.timeZone}) in /data/backups
		</label>
		<p class="hint">
			Keeps the newest {data.keep} (BACKUP_RETENTION). Each one is as large as all your photos and files
			together.
		</p>
		<div class="button-row"><button class="button secondary">Save</button></div>
	</form>
</section>

<h2 class="panel-heading">Saved backups</h2>
<section class="panel">
	{#each data.backups as b (b.name)}
		<a
			class="panel-row row-link"
			href={resolve('/admin/backups/file/[name]', { name: b.name })}
			download
		>
			<span>{b.name}</span><span class="muted">{size(b.bytes)} ↓</span>
		</a>
	{:else}
		<div class="panel-row muted">None yet.</div>
	{/each}
</section>
<p class="hint">
	Files named <code>pre-migration-…</code> are database-only copies made automatically before each upgrade.
</p>

<h2 class="panel-heading">Restoring</h2>
<section class="panel padded">
	<ol class="steps">
		<li>Stop the app: <code>docker compose stop</code></li>
		<li>
			Empty the data volume and unzip the backup into it (it holds <code>garage-log.db</code> and
			<code>uploads/</code>).
		</li>
		<li>Start the app: <code>docker compose start</code></li>
	</ol>
	<p class="hint">The README has the exact commands.</p>
</section>

<style>
	.form .check {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		color: var(--text);
		font-size: 1rem;
		min-height: var(--tap);
	}
	.check input {
		width: 1.2rem;
		height: 1.2rem;
	}
	.row-link {
		color: var(--text);
		text-decoration: none;
	}
	.steps {
		margin: 0 0 0.5rem;
		padding-left: 1.25rem;
		display: grid;
		gap: 0.4rem;
	}
</style>
