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
