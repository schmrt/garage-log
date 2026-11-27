<!-- The frame around every page: top bar with the app name and theme toggle,
     then the page itself. Global CSS is loaded here once. -->
<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{APP_NAME}</title>
</svelte:head>

<header class="topbar">
	<a class="brand" href={resolve('/')}>{APP_NAME}</a>
	<ThemeToggle initial={data.theme} />
</header>

<main>
	{@render children()}
</main>

<style>
	.topbar {
		position: sticky;
		top: 0;
		z-index: 10;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.25rem max(1rem, env(safe-area-inset-right)) 0.25rem
			max(1rem, env(safe-area-inset-left));
		background: var(--panel);
		border-bottom: 0.5px solid var(--hairline);
	}
	.brand {
		font-family: var(--font-display);
		font-size: 1.2rem;
		font-weight: 600;
		color: var(--text);
		text-decoration: none;
		min-height: var(--tap);
		display: inline-flex;
		align-items: center;
	}
	main {
		max-width: 46rem;
		margin: 0 auto;
		padding: 1.5rem 1rem 3rem;
	}
</style>
