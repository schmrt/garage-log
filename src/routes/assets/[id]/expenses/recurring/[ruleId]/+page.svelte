<!-- One recurring cost: when it next runs, the edit form, and delete. Deleting keeps the
     expenses it already entered. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import RuleForm from '#lib/components/RuleForm.svelte';
	import { formatDate, formatMoney } from '#lib/format.ts';
	import { FREQUENCY_LABELS } from '#lib/recurring-labels.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const r = $derived(data.rule);
</script>

<svelte:head><title>{r.category} · {data.asset.name} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/assets/[id]/expenses', { id: data.asset.id })}>‹ Expenses</a></p>
<h1 class="page-title">{formatMoney(r.amountCents, r.currency, data.locale)} {r.category}</h1>
<p class="muted">
	{FREQUENCY_LABELS[r.frequency]} ·
	{#if !r.active}paused{:else if data.next}next on {formatDate(
			data.next,
			datePref,
			data.locale
		)}{:else}ended{/if}
</p>
{#if form && 'done' in form}<p class="muted" role="status">{form.done}</p>{/if}

{#if canEdit}
	<p class="hint">Changes apply from the next date on. Entries already made are not changed.</p>
	<RuleForm
		action="?/save"
		initial={form && 'values' in form && form.values ? form.values : data.values}
		errors={form && 'errors' in form ? (form.errors ?? {}) : {}}
		categories={data.categories}
		currency={r.currency}
		submitLabel="Save changes"
		showActive
	/>
	<form method="POST" action="?/delete" use:enhance class="button-row delete">
		<button class="button danger">Delete rule</button>
	</form>
	<p class="hint">Deleting the rule keeps the expenses it already entered.</p>
{/if}

<style>
	.delete {
		margin-top: 1rem;
	}
</style>
