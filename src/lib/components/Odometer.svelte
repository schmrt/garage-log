<!-- Mechanical odometer: dark digit wheels in a monospaced face, the last digit on a white
     wheel. Looks the same in light and dark themes (see Look and feel in the requirements). -->
<script lang="ts">
	import { UNIT_SHORT } from '#lib/format.ts';

	let {
		value,
		unit,
		minDigits = 6,
		size = 'large'
	}: {
		value: number | null;
		unit: string;
		minDigits?: number;
		size?: 'large' | 'small';
	} = $props();

	// Odometers show whole units; the wheels are padded with leading zeros like the real thing.
	const digits = $derived(
		value == null
			? Array(minDigits).fill('–')
			: String(Math.floor(value)).padStart(minDigits, '0').split('')
	);
	const label = $derived(
		value == null
			? 'No reading yet'
			: `${Math.floor(value).toLocaleString()} ${UNIT_SHORT[unit] ?? unit}`
	);
</script>

<span class="odometer {size}" role="img" aria-label={label}>
	<span class="wheels">
		{#each digits as digit, i (i)}
			<span class="wheel" class:last={i === digits.length - 1}>{digit}</span>
		{/each}
	</span>
	<span class="unit">{UNIT_SHORT[unit] ?? unit}</span>
</span>

<style>
	.odometer {
		display: inline-flex;
		align-items: center;
		gap: 0.5em;
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}
	.wheels {
		display: inline-flex;
		gap: 2px;
		padding: 3px;
		border-radius: 6px;
		/* Fixed colours on purpose: the odometer looks the same in both themes. */
		background: #0d0d0f;
		box-shadow: inset 0 0 0 1px #2a2a2e;
	}
	.wheel {
		display: inline-grid;
		place-items: center;
		width: 1.15em;
		height: 1.6em;
		border-radius: 3px;
		color: #f4f4f4;
		font-weight: 600;
		/* Shading top and bottom suggests a rounded drum. */
		background: linear-gradient(#1a1a1d, #2f2f34 45%, #2f2f34 55%, #1a1a1d);
	}
	.wheel.last {
		color: #111;
		background: linear-gradient(#cfcfcf, #ffffff 45%, #ffffff 55%, #cfcfcf);
	}
	.unit {
		font-family: var(--font-body);
		color: var(--text-muted);
		font-size: 0.75em;
	}
	.large {
		font-size: 1.5rem;
	}
	.small {
		font-size: 0.85rem;
	}
</style>
