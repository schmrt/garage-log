<!-- Add an expense: the shared expense form, with a receipt upload. -->
<!-- New categories typed here are remembered for next time. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import ExpenseForm from '#lib/components/ExpenseForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Add expense · {data.asset.name} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/assets/[id]/expenses', { id: data.asset.id })}>‹ Expenses</a></p>
<h1 class="page-title">Add expense</h1>

<ExpenseForm
	initial={form?.values ?? {}}
	errors={form?.errors ?? {}}
	categories={data.categories}
	tagOptions={data.tagOptions}
	currency={data.user?.prefCurrency ?? 'USD'}
	today={data.today}
	submitLabel="Save expense"
	withFiles
/>
