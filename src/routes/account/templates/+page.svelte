<!-- My templates: the starter schedules you saved, with what each holds and a delete button.
     Save one from a vehicle's Schedule tab ("Save this schedule as my template"). -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import { ASSET_TYPE_LABELS } from '#lib/asset-types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>My templates · {APP_NAME}</title></svelte:head>

<p class="back"><a href={resolve('/account')}>‹ Account</a></p>
<h1 class="page-title">My templates</h1>
<p class="muted">
	Starter schedules saved from your vehicles. To make one, open a vehicle's Schedule tab and choose
	"Save this schedule as my template".
</p>

{#if data.templates.length === 0}
	<section class="panel padded"><p class="muted">No saved templates yet.</p></section>
{:else}
	<section class="panel">
		{#each data.templates as t (t.id)}
			<div class="row">
				<div>
					<strong>{t.name}</strong>
					<div class="muted">
						{ASSET_TYPE_LABELS[t.assetType]} · {t.items.length} items: {t.items
							.map((i) => i.name)
							.join(', ')}
					</div>
				</div>
				<form method="POST" action="?/delete" use:enhance>
					<input type="hidden" name="templateId" value={t.id} />
					<button class="link-button danger-text" aria-label="Delete {t.name}">Delete</button>
				</form>
			</div>
		{/each}
	</section>
{/if}

<style>
	.back {
		margin: 0 0 0.5rem;
	}
	.row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		padding: 0.75rem 1rem;
	}
	.row + .row {
		border-top: 0.5px solid var(--hairline);
	}
</style>
