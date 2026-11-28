<!-- Frame for an asset's pages: back link and the tab bar. Optional sections (Fuel) appear
     only when the owner has switched them on in Settings. -->
<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const overview = $derived(resolve('/assets/[id]', { id: data.asset.id }));
	function isCurrent(href: string): boolean {
		const path = page.url.pathname;
		if (href === overview) return path === overview;
		// Service records belong under History.
		if (href.endsWith('/history') && path.includes('/service/')) return true;
		return path === href || path.startsWith(`${href}/`);
	}

	const tabs = $derived([
		{ label: 'Overview', href: resolve('/assets/[id]', { id: data.asset.id }) },
		{ label: 'Schedule', href: resolve('/assets/[id]/schedule', { id: data.asset.id }) },
		{ label: 'History', href: resolve('/assets/[id]/history', { id: data.asset.id }) },
		{ label: 'Expenses', href: resolve('/assets/[id]/expenses', { id: data.asset.id }) },
		{ label: 'Projects', href: resolve('/assets/[id]/projects', { id: data.asset.id }) },
		{ label: 'Specs', href: resolve('/assets/[id]/specs', { id: data.asset.id }) },
		{ label: 'Components', href: resolve('/assets/[id]/components', { id: data.asset.id }) },
		...(data.asset.fuelEnabled
			? [{ label: 'Fuel', href: resolve('/assets/[id]/fuel', { id: data.asset.id }) }]
			: []),
		{ label: 'Inspections', href: resolve('/assets/[id]/inspections', { id: data.asset.id }) },
		{ label: 'Files', href: resolve('/assets/[id]/files', { id: data.asset.id }) },
		{ label: 'Readings', href: resolve('/assets/[id]/readings', { id: data.asset.id }) },
		{ label: 'Reminders', href: resolve('/assets/[id]/notifications', { id: data.asset.id }) },
		// Settings changes details, photo, meters and status, which only the owner may do.
		...(data.role === 'owner'
			? [{ label: 'Settings', href: resolve('/assets/[id]/settings', { id: data.asset.id }) }]
			: [])
	]);
</script>

<p class="back"><a href={resolve('/')}>‹ Garage</a></p>

<nav class="tabs" aria-label="Asset sections">
	{#each tabs as tab (tab.href)}
		<!-- A tab stays highlighted on its sub-pages, e.g. Schedule on a schedule item. -->
		<a href={tab.href} aria-current={isCurrent(tab.href) ? 'page' : undefined}>
			{tab.label}
		</a>
	{/each}
</nav>

{@render children()}

<style>
	.back {
		margin: 0 0 0.5rem;
	}
	.tabs {
		display: flex;
		gap: 0.25rem;
		overflow-x: auto;
		scrollbar-width: none; /* Scrolls sideways on tiny screens without showing a bar. */
		margin: 0 0 1rem;
		border-bottom: 0.5px solid var(--hairline);
	}
	.tabs a {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 0.75rem;
		color: var(--text-muted);
		text-decoration: none;
		white-space: nowrap;
		border-bottom: 2px solid transparent;
		margin-bottom: -0.5px;
	}
	.tabs a[aria-current='page'] {
		color: var(--text);
		border-bottom-color: var(--text);
		font-weight: 600;
	}
</style>
