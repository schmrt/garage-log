<!-- One maintenance item's status as a panel row: name, coloured status text, what remains,
     a thin progress bar and an estimated date. No pills or badges (see Look and feel). -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { DueResult } from '#lib/due.ts';
	import { describeEstimate, describeRemaining, STATE_LABELS } from '#lib/due-format.ts';

	let {
		name,
		due,
		unit,
		locale,
		href,
		actions
	}: {
		name: string;
		due: DueResult;
		unit: string | null;
		locale: string;
		href?: string;
		actions?: Snippet;
	} = $props();

	const remaining = $derived(describeRemaining(due, unit, locale));
	const estimate = $derived(
		due.state === 'ok' || due.state === 'due_soon'
			? describeEstimate(due.meter?.estimatedDate ?? null, locale)
			: ''
	);
	const width = $derived(`${Math.min(100, Math.round(due.progress * 100))}%`);
</script>

<div class="due-row">
	<div class="text">
		<!-- Callers pass an href already built with resolve(). -->
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
		{#if href}<a class="name" {href}>{name}</a>{:else}<span class="name">{name}</span>{/if}
		<span class="detail">
			<span class="status-{due.state}">{STATE_LABELS[due.state]}</span>
			{#if remaining && due.state !== 'done'}· {remaining}{/if}
			{#if estimate}· {estimate}{/if}
		</span>
		{#if due.state !== 'done'}
			<span class="bar" aria-hidden="true">
				<span class="fill fill-{due.state}" style:width></span>
			</span>
		{/if}
	</div>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</div>

<style>
	.due-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.65rem 1rem;
		min-height: var(--tap);
	}
	:global(.due-row + .due-row) {
		border-top: 0.5px solid var(--hairline);
	}
	.text {
		display: grid;
		gap: 0.2rem;
		min-width: 0;
		flex: 1;
	}
	.name {
		color: var(--text);
		text-decoration: none;
		font-weight: 500;
	}
	a.name:hover {
		text-decoration: underline;
	}
	.detail {
		font-size: 0.88rem;
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}
	.bar {
		display: block;
		height: 3px;
		border-radius: 2px;
		background: var(--hairline);
		overflow: hidden;
		max-width: 16rem;
	}
	.fill {
		display: block;
		height: 100%;
	}
	.fill-ok {
		background: var(--status-ok);
	}
	.fill-due_soon {
		background: var(--status-soon);
	}
	.fill-overdue {
		background: var(--status-overdue);
	}
	.actions {
		flex-shrink: 0;
	}
</style>
