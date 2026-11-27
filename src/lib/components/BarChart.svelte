<!-- A simple vertical bar chart drawn as SVG: one series, one neutral colour, rounded data
     ends on the baseline, a recessive grid, hover tooltips, and a table view for screen readers. -->
<script lang="ts">
	let {
		title,
		rows,
		format
	}: {
		title: string;
		rows: { label: string; short: string; value: number }[];
		format: (value: number) => string;
	} = $props();

	// Drawn at the real on-screen width (not scaled), so text stays 11px on a phone.
	let measured = $state(640);
	const W = $derived(Math.max(240, measured));
	const H = 200;
	const PAD = { top: 12, right: 8, bottom: 26, left: 8 };
	const plotH = H - PAD.top - PAD.bottom;
	const plotW = $derived(W - PAD.left - PAD.right);

	const max = $derived(Math.max(1, ...rows.map((r) => r.value)));
	const slot = $derived(plotW / Math.max(1, rows.length));
	// Bars are thin relative to their slot, with at least a 2px gap between neighbours.
	const barW = $derived(Math.max(2, Math.min(36, slot * 0.6, slot - 2)));
	// Label every bar when there is room (about 40px each), otherwise every few, so labels never collide.
	const labelEvery = $derived(
		Math.max(1, Math.ceil(rows.length / Math.max(1, Math.floor(plotW / 40))))
	);
	const gridLines = [0.5, 1];

	let hover = $state<number | null>(null);

	function barPath(x: number, h: number): string {
		// Rounded top corners (4px), square at the baseline.
		const r = Math.min(4, barW / 2, h);
		const y = PAD.top + plotH - h;
		const base = PAD.top + plotH;
		return `M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${base} Z`;
	}
</script>

<figure class="chart">
	<figcaption class="panel-heading">{title}</figcaption>
	<div class="plot" bind:clientWidth={measured}>
		<svg viewBox="0 0 {W} {H}" role="img" aria-label="{title}: bar chart, data in the table below">
			{#each gridLines as g (g)}
				<line
					x1={PAD.left}
					x2={W - PAD.right}
					y1={PAD.top + plotH * (1 - g)}
					y2={PAD.top + plotH * (1 - g)}
					class="grid"
				/>
				<text x={W - PAD.right} y={PAD.top + plotH * (1 - g) - 4} class="axis" text-anchor="end">
					{format(max * g)}
				</text>
			{/each}
			<line
				x1={PAD.left}
				x2={W - PAD.right}
				y1={PAD.top + plotH}
				y2={PAD.top + plotH}
				class="baseline"
			/>
			{#each rows as row, i (row.label)}
				{@const h = (row.value / max) * plotH}
				{@const x = PAD.left + slot * i + (slot - barW) / 2}
				<!-- The hit area is the whole slot, bigger than the bar, so thin bars are easy to hover. -->
				<g role="presentation" onmouseenter={() => (hover = i)} onmouseleave={() => (hover = null)}>
					<rect
						x={PAD.left + slot * i}
						y={PAD.top}
						width={slot}
						height={plotH}
						fill="transparent"
					/>
					{#if h > 0}<path
							d={barPath(x, h)}
							class="bar"
							class:dim={hover !== null && hover !== i}
						/>{/if}
					<title>{row.label}: {format(row.value)}</title>
				</g>
				{#if i % labelEvery === 0}
					<text x={x + barW / 2} y={H - 8} class="axis" text-anchor="middle">{row.short}</text>
				{/if}
			{/each}
		</svg>
		{#if hover !== null}
			<div class="tooltip" style:left="{((PAD.left + slot * hover + slot / 2) / W) * 100}%">
				<strong>{format(rows[hover].value)}</strong>
				<span>{rows[hover].label}</span>
			</div>
		{/if}
	</div>
	<details>
		<summary>Table</summary>
		<table>
			<tbody>
				{#each rows as row (row.label)}<tr>
						<th scope="row">{row.label}</th><td>{format(row.value)}</td>
					</tr>{/each}
			</tbody>
		</table>
	</details>
</figure>

<style>
	.chart {
		margin: 0;
	}
	.plot {
		position: relative;
		background: var(--panel);
		border-radius: var(--radius);
		padding: 0.5rem 0;
	}
	svg {
		width: 100%;
		height: auto;
		display: block;
	}
	.bar {
		fill: var(--chart-bar);
		transition: opacity 0.1s;
	}
	.bar.dim {
		opacity: 0.45;
	}
	.grid {
		stroke: var(--hairline);
		stroke-width: 1;
		stroke-dasharray: 2 3;
	}
	.baseline {
		stroke: var(--hairline);
		stroke-width: 1;
	}
	.axis {
		fill: var(--text-muted);
		font-size: 11px;
		font-family: var(--font-body);
	}
	.tooltip {
		position: absolute;
		top: 0.25rem;
		transform: translateX(-50%);
		background: var(--text);
		color: var(--panel);
		font-size: 0.8rem;
		padding: 0.3rem 0.5rem;
		border-radius: 6px;
		pointer-events: none;
		display: grid;
		white-space: nowrap;
	}
	details {
		margin: 0.25rem 0 1.5rem;
		font-size: 0.85rem;
	}
	summary {
		color: var(--action);
		cursor: pointer;
	}
	table {
		border-collapse: collapse;
		margin-top: 0.5rem;
	}
	th,
	td {
		padding: 0.2rem 1rem 0.2rem 0;
		text-align: left;
		font-weight: normal;
		font-variant-numeric: tabular-nums;
	}
</style>
