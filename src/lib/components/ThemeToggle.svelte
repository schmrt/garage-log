<!-- Three-way theme switch for the top bar: Auto (follow the device), Light, Dark.
     Saves to a cookie, and to the user's preferences when logged in. -->
<script lang="ts">
	import { THEMES, themeCookie, type Theme } from '#lib/theme.ts';

	let { initial, loggedIn }: { initial: Theme; loggedIn: boolean } = $props();

	// $state makes `current` reactive: changing it redraws the buttons.
	// It starts from the server's value and is then changed only by clicks.
	// svelte-ignore state_referenced_locally
	let current = $state<Theme>(initial);

	const labels: Record<Theme, string> = { auto: 'Auto', light: 'Light', dark: 'Dark' };

	function choose(theme: Theme) {
		current = theme;
		document.documentElement.dataset.theme = theme;
		document.cookie = themeCookie(theme);
		if (loggedIn) {
			// Fire and forget: the page already shows the new theme, so a failed save is harmless.
			void fetch('/account/theme', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ theme })
			});
		}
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
		min-width: 3rem;
		padding: 0 0.5rem;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--text-muted);
		font: inherit;
		font-size: 0.85rem;
		cursor: pointer;
	}
	@media (max-width: 380px) {
		button {
			min-width: 2.6rem;
			padding: 0 0.3rem;
			font-size: 0.8rem;
		}
	}
	button[aria-pressed='true'] {
		background: var(--panel);
		color: var(--text);
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.12);
	}
</style>
