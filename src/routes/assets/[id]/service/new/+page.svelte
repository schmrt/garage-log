<!-- Log a service: the shared service form, pre-filled with today's date, current readings
     and any items passed in from "Mark done". -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import ServiceForm from '#lib/components/ServiceForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Log service · {data.asset.name} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/assets/[id]/history', { id: data.asset.id })}>‹ History</a></p>
<h1 class="page-title">Log service</h1>

{#each data.specs as group (group.itemName)}
	<!-- From the Specs tab: what this job needs, e.g. oil capacity and filter number. -->
	<h2 class="panel-heading">Specs for {group.itemName}</h2>
	<section class="panel">
		{#each group.entries as spec (spec.id)}
			<div class="panel-row spec">
				<span class="muted">{spec.label}</span><span class="value">{spec.value || '—'}</span>
			</div>
		{/each}
	</section>
{/each}

{#key form}
	<ServiceForm
		items={data.items}
		meters={data.meters}
		initial={form?.initial ?? data.initial}
		errors={form?.errors ?? {}}
		submitLabel="Save service"
		today={data.today}
		currency={data.user?.prefCurrency ?? 'USD'}
		tagOptions={data.tagOptions}
	/>
{/key}

<style>
	.spec {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.value {
		font-weight: 600;
		text-align: right;
		overflow-wrap: anywhere;
	}
</style>
