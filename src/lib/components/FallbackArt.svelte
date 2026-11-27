<!-- Built-in illustration shown until a photo is uploaded: a full-colour side view
     (paint, tyres, glass) for each asset type on a neutral backdrop. -->
<script lang="ts">
	import type { AssetType } from '#lib/asset-types.ts';

	let { type, seed, label }: { type: AssetType; seed: string; label: string } = $props();

	// Paint colour is picked from the asset's ID, so each vehicle keeps its own colour.
	const PAINTS = ['#a8322b', '#24508a', '#2f6a4f', '#c39a2b', '#55595f', '#d9d6cf', '#6b3f7a'];
	const paint = $derived.by(() => {
		let hash = 0;
		for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
		return PAINTS[hash % PAINTS.length];
	});

	const tyre = '#1d1e21';
	const rim = '#b9bdc3';
	const glass = '#2c3e50';
	const metal = '#8a9099';
	const dark = '#2a2c30';
</script>

{#snippet wheel(cx: number, cy: number, r: number)}
	<circle {cx} {cy} {r} fill={tyre} />
	<circle {cx} {cy} r={r * 0.6} fill={rim} />
	<circle {cx} {cy} r={r * 0.22} fill={metal} />
{/snippet}

{#snippet bikeWheel(cx: number, cy: number)}
	<circle {cx} {cy} r="33" fill="none" stroke={tyre} stroke-width="7" />
	<circle {cx} {cy} r="28" fill="none" stroke={rim} stroke-width="2" />
	<circle {cx} {cy} r="4" fill={metal} />
{/snippet}

{#snippet bicycle(electric: boolean)}
	{@render bikeWheel(85, 126)}
	{@render bikeWheel(235, 126)}
	<!-- Frame -->
	<g stroke={paint} stroke-linecap="round" stroke-linejoin="round" fill="none">
		<path d="M85 126 L150 128 L132 72" stroke-width="6" />
		<path d="M85 126 L132 72" stroke-width="5" />
		<path d="M132 76 L206 70" stroke-width="7" />
		<path d="M150 128 L211 84" stroke-width="9" />
	</g>
	{#if electric}
		<!-- Battery along the down tube, hub motor on the rear wheel -->
		<rect
			x="158"
			y="96"
			width="44"
			height="14"
			rx="5"
			fill={dark}
			transform="rotate(-35 180 103)"
		/>
		<circle cx="85" cy="126" r="11" fill={dark} />
	{:else}
		<!-- Rear shock -->
		<path d="M128 96 L150 84" stroke={dark} stroke-width="6" stroke-linecap="round" />
	{/if}
	<!-- Suspension fork, stem and bar -->
	<path d="M210 66 L222 96" stroke={dark} stroke-width="7" stroke-linecap="round" />
	<path d="M222 96 L235 126" stroke={metal} stroke-width="4" stroke-linecap="round" />
	<path d="M210 66 L214 54 M200 52 L230 56" stroke={dark} stroke-width="4" stroke-linecap="round" />
	<!-- Saddle, crank -->
	<path d="M116 66 Q132 60 150 66 L148 71 L118 71 Z" fill={dark} />
	<path d="M132 72 L132 64" stroke={metal} stroke-width="3" />
	<circle cx="150" cy="128" r="9" fill={metal} />
	<path d="M150 128 L160 140" stroke={dark} stroke-width="4" stroke-linecap="round" />
{/snippet}

<svg viewBox="0 0 320 180" role="img" aria-label={label} preserveAspectRatio="xMidYMid slice">
	<defs>
		<linearGradient id="backdrop" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="var(--art-bg-top)" />
			<stop offset="1" stop-color="var(--art-bg-bottom)" />
		</linearGradient>
	</defs>
	<rect width="320" height="180" fill="url(#backdrop)" />
	<ellipse cx="160" cy="160" rx="135" ry="7" fill="#000" opacity="0.14" />

	{#if type === 'car'}
		<path
			d="M40 130 Q40 110 60 106 L104 99 Q126 74 152 71 L204 71 Q229 73 246 97 L268 102 Q282 106 282 122 L282 134 Q282 140 276 140 L250 140 A27 27 0 0 0 198 140 L122 140 A27 27 0 0 0 70 140 L46 140 Q40 140 40 134 Z"
			fill={paint}
		/>
		<path d="M113 100 Q131 80 153 78 L172 78 L172 100 Z" fill={glass} />
		<path d="M178 78 L203 78 Q222 80 236 100 L178 100 Z" fill={glass} />
		<path
			d="M175 104 L175 134 M112 110 L268 110"
			stroke="#000"
			stroke-opacity="0.18"
			stroke-width="1.5"
			fill="none"
		/>
		<rect x="270" y="110" width="12" height="7" rx="2" fill="#f3e2a0" />
		<rect x="40" y="112" width="8" height="8" rx="2" fill="#c0392b" />
		{@render wheel(96, 140, 22)}
		{@render wheel(224, 140, 22)}
	{:else if type === 'truck'}
		<path
			d="M28 132 L28 102 L142 102 L150 70 Q152 64 160 64 L206 64 Q215 64 221 72 L240 99 L278 105 Q291 108 291 121 L291 135 Q291 140 285 140 L263 140 A29 29 0 0 0 207 140 L119 140 A29 29 0 0 0 63 140 L34 140 Q28 140 28 134 Z"
			fill={paint}
		/>
		<path d="M158 72 L204 72 Q210 72 214 78 L230 100 L158 100 Z" fill={glass} />
		<path d="M28 102 L146 102" stroke="#000" stroke-opacity="0.25" stroke-width="3" />
		<path d="M188 104 L188 132" stroke="#000" stroke-opacity="0.18" stroke-width="1.5" />
		<rect x="281" y="110" width="10" height="8" rx="2" fill="#f3e2a0" />
		{@render wheel(91, 140, 24)}
		{@render wheel(235, 140, 24)}
	{:else if type === 'motorcycle'}
		{@render wheel(88, 128, 30)}
		{@render wheel(234, 128, 30)}
		<path d="M88 128 L150 110" stroke={dark} stroke-width="7" stroke-linecap="round" />
		<path d="M234 128 L206 70" stroke={metal} stroke-width="6" stroke-linecap="round" />
		<path d="M196 62 L224 66" stroke={dark} stroke-width="4" stroke-linecap="round" />
		<rect x="138" y="96" width="50" height="28" rx="6" fill={metal} />
		<path d="M150 120 L96 116" stroke="#c9ccd1" stroke-width="7" stroke-linecap="round" />
		<path d="M128 90 Q150 70 186 74 Q201 77 198 92 L140 99 Z" fill={paint} />
		<path d="M96 92 Q116 84 140 92 L138 99 L100 101 Z" fill={dark} />
		<path
			d="M212 104 Q234 92 256 104"
			stroke={paint}
			stroke-width="6"
			fill="none"
			stroke-linecap="round"
		/>
		<circle cx="212" cy="80" r="7" fill="#f3e2a0" stroke={dark} stroke-width="2" />
	{:else if type === 'bicycle'}
		{@render bicycle(false)}
	{:else if type === 'e-bike'}
		{@render bicycle(true)}
	{:else if type === 'atv'}
		{@render wheel(86, 134, 27)}
		{@render wheel(232, 134, 27)}
		<path
			d="M48 116 Q86 84 124 112"
			stroke={paint}
			stroke-width="12"
			fill="none"
			stroke-linecap="round"
		/>
		<path
			d="M196 112 Q232 84 270 114"
			stroke={paint}
			stroke-width="12"
			fill="none"
			stroke-linecap="round"
		/>
		<path
			d="M70 112 L252 112 L262 98 L238 94 L202 98 L182 86 L120 86 L100 98 L70 98 Z"
			fill={paint}
		/>
		<path d="M116 84 Q150 74 182 84 L180 90 L118 90 Z" fill={dark} />
		<rect x="132" y="112" width="56" height="18" rx="4" fill={metal} />
		<path
			d="M206 94 L214 72 M202 70 L228 72"
			stroke={dark}
			stroke-width="4"
			stroke-linecap="round"
		/>
		<path
			d="M40 96 L84 96 M236 90 L276 92"
			stroke={metal}
			stroke-width="4"
			stroke-linecap="round"
		/>
	{:else if type === 'boat'}
		<rect x="0" y="138" width="320" height="42" fill="#8fb1c6" opacity="0.6" />
		<rect x="24" y="96" width="18" height="44" rx="4" fill={dark} />
		<path d="M44 104 L266 104 L282 112 L40 112 Z" fill="#f1f0ec" />
		<path d="M40 112 L282 112 Q272 142 238 148 L82 148 Q56 142 40 112 Z" fill={paint} />
		<path d="M50 124 L272 124" stroke="#fff" stroke-width="4" opacity="0.85" />
		<path d="M150 104 L172 84 L204 84 L198 104 Z" fill={glass} />
		<path d="M150 104 L172 84" stroke={metal} stroke-width="3" />
	{:else if type === 'trailer'}
		<path d="M20 124 L66 118" stroke={dark} stroke-width="6" stroke-linecap="round" />
		<circle cx="20" cy="124" r="6" fill={metal} />
		<path d="M44 121 L44 146" stroke={metal} stroke-width="4" />
		<rect x="62" y="104" width="214" height="16" rx="2" fill={paint} />
		<path
			d="M66 104 L66 76 L272 76 L272 104 M110 76 L110 104 M156 76 L156 104 M202 76 L202 104 M248 76 L248 104"
			stroke={metal}
			stroke-width="4"
			fill="none"
		/>
		<path d="M144 120 Q172 92 200 120" stroke={paint} stroke-width="8" fill="none" />
		{@render wheel(172, 138, 22)}
	{:else if type === 'equipment'}
		<rect x="106" y="120" width="108" height="12" rx="3" fill={metal} />
		<path
			d="M66 120 L66 100 Q66 92 76 92 L152 92 L162 80 L192 80 L252 106 L258 120 Z"
			fill={paint}
		/>
		<path d="M86 92 L90 64 Q92 58 100 58 L110 58 L114 92 Z" fill={dark} />
		<path d="M190 80 L178 58" stroke={dark} stroke-width="4" stroke-linecap="round" />
		<ellipse cx="177" cy="56" rx="12" ry="4" fill={dark} />
		{@render wheel(98, 132, 24)}
		{@render wheel(230, 138, 15)}
	{:else}
		<!-- Other: a toolbox -->
		<rect x="88" y="84" width="144" height="66" rx="6" fill={paint} />
		<rect x="88" y="84" width="144" height="16" rx="6" fill="#000" opacity="0.18" />
		<path
			d="M136 84 L136 66 Q136 60 142 60 L178 60 Q184 60 184 66 L184 84"
			stroke={metal}
			stroke-width="6"
			fill="none"
		/>
		<rect x="110" y="104" width="14" height="8" rx="2" fill={metal} />
		<rect x="196" y="104" width="14" height="8" rx="2" fill={metal} />
	{/if}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
