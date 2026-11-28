<!-- Add a maintenance item. The same form component is used for editing. -->
<!-- Meters come from the asset layout's data. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import ScheduleItemForm from '#lib/components/ScheduleItemForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Add item · {data.asset.name} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/assets/[id]/schedule', { id: data.asset.id })}>‹ Schedule</a></p>
<h1 class="page-title">Add maintenance item</h1>

<ScheduleItemForm
	meters={data.meters}
	components={data.components}
	initial={form?.values ?? {}}
	errors={form?.errors ?? {}}
	submitLabel="Add item"
	today={data.today}
/>
