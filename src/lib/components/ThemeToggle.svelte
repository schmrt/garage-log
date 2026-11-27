<!-- Three-way theme switch for the top bar: Auto (follow the device), Light, Dark.
     Saves the choice in a cookie; from Phase 1 it will also save to the user's preferences. -->
<script lang="ts">
	import { THEMES, themeCookie, type Theme } from '#lib/theme.ts';

	let { initial }: { initial: Theme } = $props();

	// $state makes `current` reactive: changing it redraws the buttons.
	// It starts from the server's value and is then changed only by clicks.
	// svelte-ignore state_referenced_locally
	let current = $state<Theme>(initial);

	const labels: Record<Theme, string> = { auto: 'Auto', light: 'Light', dark: 'Dark' };

	function choose(theme: Theme) {
		current = theme;
		document.documentElement.dataset.theme = theme;
		document.cookie = themeCookie(theme);
	}
</script>

<div class="toggle" role="group" aria-label="Theme">
	{#each THEMES as theme (theme)}
		<button type="button" aria-pressed={current === theme} onclick={() => choose(theme)}>
			{labels[theme]}
		</button>
	{/each}
</div>

<style>
	.toggle {
		display: inline-flex;
		background: var(--page);
		border-radius: 9px;
		padding: 2px;
	}
	button {
		/* 44 px tall tap area, drawn as a compact segmented control. */
		min-height: var(--tap);
		min-width: 3.25rem;
		padding: 0 0.6rem;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--text-muted);
		font: inherit;
		font-size: 0.85rem;
		cursor: pointer;
	}
	button[aria-pressed='true'] {
		background: var(--panel);
		color: var(--text);
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.12);
	}
	button:focus-visible {
		outline: 2px solid var(--action);
		outline-offset: 1px;
	}
</style>
