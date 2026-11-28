<!-- Specs tab: groups of label/value facts (capacities, torque, part numbers). Editors open an
     entry to change it, pin it to the Overview, move it or delete it. Values are the user's own. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	// Keep what was typed and leave open sections open after each save.
	const keep: SubmitFunction =
		() =>
		async ({ update }) =>
			update({ reset: false });
	const message = $derived(form && 'message' in form ? form.message : null);
</script>

<svelte:head><title>Specs · {data.asset.name} · {APP_NAME}</title></svelte:head>

<h1 class="page-title">Specs</h1>
<p class="muted">
	Facts you need while working on it: capacities, torque values, part numbers, pressures. Pin the
	ones you look up most to the Overview.
</p>
{#if message}<p class="form-message" role="alert">{message}</p>{/if}

{#if data.groups.length === 0}
	<section class="panel padded empty">
		<p>No specs yet.</p>
		{#if canEdit}
			<form method="POST" action="?/starter" use:enhance>
				<button class="button">Add starter groups</button>
			</form>
			<p class="hint">Groups and labels for this kind of vehicle, with blank values to fill in.</p>
		{/if}
	</section>
{/if}

{#each data.groups as group, gi (group.id)}
	<div class="group-heading">
		<h2 class="panel-heading">{group.name}</h2>
		{#if canEdit}
			<div class="tools">
				<form method="POST" action="?/moveGroup" use:enhance={keep}>
					<input type="hidden" name="groupId" value={group.id} />
					<button
						class="icon"
						name="direction"
						value="up"
						disabled={gi === 0}
						aria-label="Move {group.name} up"
					>
						↑
					</button>
					<button
						class="icon"
						name="direction"
						value="down"
						disabled={gi === data.groups.length - 1}
						aria-label="Move {group.name} down"
					>
						↓
					</button>
				</form>
			</div>
		{/if}
	</div>
	<section class="panel">
		{#each group.entries as entry, ei (entry.id)}
			<div class="entry panel-row">
				<div class="line">
					<span class="label">{entry.label}</span>
					<span class="value">{entry.value || '—'}</span>
					{#if canEdit}
						<form method="POST" action="?/pin" use:enhance={keep}>
							<input type="hidden" name="entryId" value={entry.id} />
							<input type="hidden" name="pinned" value={entry.pinned ? '' : 'on'} />
							<button
								class="icon pin"
								class:on={entry.pinned}
								aria-pressed={entry.pinned}
								aria-label="{entry.pinned ? 'Unpin' : 'Pin'} {entry.label} on the Overview"
							>
								★
							</button>
						</form>
					{:else if entry.pinned}
						<span class="pin on" aria-label="Pinned">★</span>
					{/if}
				</div>
				{#if entry.note}<div class="hint">{entry.note}</div>{/if}
				{#if canEdit}
					<details>
						<summary>Edit</summary>
						<form method="POST" action="?/saveEntry" class="form" use:enhance={keep}>
							<input type="hidden" name="entryId" value={entry.id} />
							<div class="pair">
								<label>
									Label <input name="label" maxlength="80" required value={entry.label} />
								</label>
								<label>Value <input name="value" maxlength="200" value={entry.value} /></label>
							</div>
							<label>Note <input name="note" maxlength="500" value={entry.note} /></label>
							<div class="button-row">
								<button class="button secondary">Save</button>
							</div>
						</form>
						<form method="POST" class="button-row small" use:enhance={keep}>
							<input type="hidden" name="entryId" value={entry.id} />
							<button
								class="link-button"
								formaction="?/moveEntry"
								name="direction"
								value="up"
								disabled={ei === 0}
							>
								Move up
							</button>
							<button
								class="link-button"
								formaction="?/moveEntry"
								name="direction"
								value="down"
								disabled={ei === group.entries.length - 1}
							>
								Move down
							</button>
							<button class="link-button danger-text" formaction="?/deleteEntry">Delete</button>
						</form>
					</details>
				{/if}
			</div>
		{:else}
			<div class="panel-row muted">No entries in this group.</div>
		{/each}
		{#if canEdit}
			<details class="panel-row">
				<summary>Add an entry to {group.name}</summary>
				<form method="POST" action="?/addEntry" class="form">
					<input type="hidden" name="groupId" value={group.id} />
					<div class="pair">
						<label>Label <input name="label" maxlength="80" required /></label>
						<label>Value <input name="value" maxlength="200" /></label>
					</div>
					<label>Note <input name="note" maxlength="500" /></label>
					<div class="button-row"><button class="button secondary">Add</button></div>
				</form>
			</details>
			<details class="panel-row">
				<summary>Rename or delete group</summary>
				<form method="POST" action="?/renameGroup" class="form" use:enhance={keep}>
					<input type="hidden" name="groupId" value={group.id} />
					<label>Name <input name="name" maxlength="60" required value={group.name} /></label>
					<div class="button-row">
						<button class="button secondary">Rename</button>
						<button
							class="link-button danger-text"
							formaction="?/deleteGroup"
							onclick={(e) => {
								if (!confirm(`Delete ${group.name} and its ${group.entries.length} entries?`))
									e.preventDefault();
							}}
						>
							Delete group
						</button>
					</div>
				</form>
			</details>
		{/if}
	</section>
{/each}

{#if canEdit && data.groups.length > 0}
	<h2 class="panel-heading">New group</h2>
	<section class="panel padded">
		<form method="POST" action="?/addGroup" class="form inline">
			<label>
				Name <input name="name" maxlength="60" required placeholder="e.g. Suspension" />
			</label>
			<div class="button-row"><button class="button secondary">Add group</button></div>
		</form>
		<form method="POST" action="?/starter" use:enhance>
			<button class="link-button">Add any missing starter groups</button>
		</form>
	</section>
{/if}

<style>
	.empty {
		display: grid;
		gap: 0.75rem;
		justify-items: center;
		text-align: center;
		padding: 2rem 1rem;
	}
	.group-heading {
		display: flex;
		justify-content: space-between;
		align-items: end;
	}
	.tools form {
		display: flex;
		gap: 0.25rem;
	}
	.icon {
		min-width: var(--tap);
		min-height: var(--tap);
		background: none;
		border: none;
		color: var(--action);
		font-size: 1.1rem;
		cursor: pointer;
	}
	.icon:disabled {
		color: var(--hairline);
		cursor: default;
	}
	.entry {
		display: grid;
		/* One full-width column (panel-row's space-between would shrink it). */
		grid-template-columns: minmax(0, 1fr);
		gap: 0.2rem;
	}
	.line {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}
	.label {
		flex: 1 1 auto;
		color: var(--text-muted);
	}
	.value {
		font-weight: 600;
		text-align: right;
		overflow-wrap: anywhere;
	}
	.pin {
		color: var(--hairline);
	}
	.pin.on {
		color: var(--status-soon);
	}
	summary {
		color: var(--action);
		cursor: pointer;
		min-height: var(--tap);
		display: flex;
		align-items: center;
	}
	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
	}
	.small {
		margin-top: 0.5rem;
	}
</style>
