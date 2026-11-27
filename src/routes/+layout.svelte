<!-- The frame around every page: top bar with the app name, theme toggle and account link,
     then the page itself. Global CSS is loaded here once. -->
<script lang="ts">
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const initial = $derived(data.user?.displayName.trim().charAt(0).toUpperCase() ?? '');
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{APP_NAME}</title>
</svelte:head>

<header class="topbar">
	<a class="brand" href={resolve('/')}>{APP_NAME}</a>
	<div class="right">
		<ThemeToggle initial={data.theme} loggedIn={Boolean(data.user)} />
		{#if data.user}
			<a class="avatar" href={resolve('/account')} title="Account: {data.user.displayName}">
				<span aria-hidden="true">{initial}</span>
				<span class="visually-hidden">Account</span>
			</a>
		{/if}
	</div>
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
		gap: 0.5rem;
		padding: 0.25rem max(0.75rem, env(safe-area-inset-right)) 0.25rem
			max(0.75rem, env(safe-area-inset-left));
		background: var(--panel);
		border-bottom: 0.5px solid var(--hairline);
	}
	.brand {
		font-family: var(--font-display);
		font-size: 1.15rem;
		font-weight: 600;
		color: var(--text);
		text-decoration: none;
		/* Block with a 44 px line height, so it is a full tap target and "…" can work. */
		display: block;
		line-height: var(--tap);
		white-space: nowrap;
		/* On very narrow screens the name shortens with "…" rather than pushing the page sideways. */
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.right {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.avatar {
		width: var(--tap);
		height: var(--tap);
		display: grid;
		place-items: center;
		text-decoration: none;
	}
	.avatar span[aria-hidden] {
		width: 2rem;
		height: 2rem;
		border-radius: 50%;
		display: grid;
		place-items: center;
		background: var(--action);
		color: var(--action-text);
		font-weight: 600;
		font-size: 0.95rem;
	}
	main {
		max-width: 60rem;
		margin: 0 auto;
		padding: 1.25rem 1rem 3rem;
	}
</style>
