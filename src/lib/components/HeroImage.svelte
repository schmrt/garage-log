<!-- An asset's hero picture: the uploaded photo cropped around its focal point, or the
     built-in art for its type. The parent decides the size; this fills it. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import type { AssetType } from '#lib/asset-types.ts';
	import FallbackArt from './FallbackArt.svelte';

	let {
		asset,
		variant
	}: {
		asset: {
			id: string;
			name: string;
			type: AssetType;
			heroImage: string | null;
			heroFocusX: number;
			heroFocusY: number;
		};
		variant: 'card' | 'full';
	} = $props();

	// The image ID in the query string changes when a new photo is uploaded, so browsers
	// can cache each version forever and still show the new one straight away.
	const src = $derived(
		asset.heroImage
			? `${resolve('/images/assets/[id]/[variant]', { id: asset.id, variant })}?v=${asset.heroImage}`
			: null
	);
</script>

<div class="hero">
	{#if src}
		<img
			{src}
			alt={asset.name}
			loading={variant === 'card' ? 'lazy' : 'eager'}
			style:object-position="{asset.heroFocusX}% {asset.heroFocusY}%"
		/>
	{:else}
		<FallbackArt type={asset.type} seed={asset.id} label={asset.name} />
	{/if}
</div>

<style>
	.hero {
		width: 100%;
		height: 100%;
		overflow: hidden;
		background: var(--art-bg-bottom);
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
</style>
