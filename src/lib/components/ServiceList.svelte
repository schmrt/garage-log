<!-- A list of service records as panel rows: date and reading, then what was done.
     Used on the History tab and in "Recent service" on the Overview. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatDate, formatMeter, UNIT_SHORT, type DateFormatPref } from '#lib/format.ts';

	let {
		assetId,
		records,
		datePref,
		locale
	}: {
		assetId: string;
		records: {
			record: { id: string; date: string; performedBy: string; shopName: string };
			lines: { id: string; description: string; type: string }[];
			reading: { value: number; unit: string } | null;
		}[];
		datePref: DateFormatPref;
		locale: string;
	} = $props();
</script>

{#each records as { record, lines, reading } (record.id)}
	<a
		class="panel-row row"
		href={resolve('/assets/[id]/service/[recordId]', { id: assetId, recordId: record.id })}
	>
		<div class="main">
			<div class="what">{lines.map((l) => l.description).join(', ')}</div>
			<div class="hint">
				{formatDate(record.date, datePref, locale)}
				{#if reading}· {formatMeter(reading.value, locale)} {UNIT_SHORT[reading.unit]}{/if}
				{#if record.performedBy === 'shop'}· {record.shopName || 'Shop'}{/if}
				{#if lines.some((l) => l.type !== 'service')}
					· {[...new Set(lines.map((l) => l.type))].filter((t) => t !== 'service').join(', ')}
				{/if}
			</div>
		</div>
		<span class="muted" aria-hidden="true">›</span>
	</a>
{/each}

<style>
	.row {
		color: var(--text);
		text-decoration: none;
	}
	.main {
		min-width: 0;
	}
	.what {
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
