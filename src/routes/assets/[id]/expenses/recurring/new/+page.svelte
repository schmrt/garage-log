<!-- Add a recurring cost, such as monthly insurance or a yearly registration fee.
     Each due date becomes an ordinary expense, entered automatically. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import RuleForm from '#lib/components/RuleForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Add recurring cost · {data.asset.name} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/assets/[id]/expenses', { id: data.asset.id })}>‹ Expenses</a></p>
<h1 class="page-title">Add a recurring cost</h1>
<p class="muted">
	An expense is entered on each due date. If the first date is in the past, the entries since then
	are added now.
</p>
{#if form?.message}<p class="form-message" role="alert">{form.message}</p>{/if}

<RuleForm
	initial={form?.values ?? { startDate: data.today }}
	errors={form?.errors ?? {}}
	categories={data.categories}
	currency={data.user?.prefCurrency ?? 'USD'}
	submitLabel="Save"
/>
