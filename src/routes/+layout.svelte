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
	<meta name="apple-mobile-web-app-title" content={APP_NAME} />
	<title>{APP_NAME}</title>
</svelte:head>

<header class="topbar">
	<a class="brand" href={resolve('/')}>{APP_NAME}</a>
	{#if data.user}
		<!-- On wide screens a search box sits in the top bar; on phones, a search button. -->
		<form method="GET" action={resolve('/search')} class="search" role="search">
			<input type="search" name="q" placeholder="Search" aria-label="Search everything" />
		</form>
	{/if}
	<div class="right">
		{#if data.user}
			<a class="icon-link search-icon" href={resolve('/search')} aria-label="Search">
				<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
					<circle
						cx="10.5"
						cy="10.5"
						r="6.5"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
					/><path
						d="M15.5 15.5 21 21"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
					/>
				</svg>
			</a>
		{/if}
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
	.search {
		flex: 1;
		max-width: 22rem;
		display: none;
	}
	.search input {
		min-height: 2.25rem;
		padding: 0.3rem 0.75rem;
		background: var(--page);
		border: 0;
	}
	.icon-link {
		width: var(--tap);
		height: var(--tap);
		display: grid;
		place-items: center;
		color: var(--text-muted);
	}
	@media (min-width: 720px) {
		.search {
			display: block;
		}
		.search-icon {
			display: none;
		}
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
