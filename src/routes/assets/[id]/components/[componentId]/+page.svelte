<!-- One component: use so far (and cost per mile or hour), where it has been installed, and
     forms to install, remove or retire it. Moving to another vehicle keeps its lifetime total. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import { COMPONENT_TYPE_LABELS } from '#lib/component-labels.ts';
	import { centsToInput, formatDate, formatMeter, formatMoney, UNIT_SHORT } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const canEdit = $derived(data.role === 'owner' || data.role === 'editor');
	const datePref = $derived(data.user?.prefDateFormat ?? 'auto');
	const c = $derived(data.component);
	const fd = (d: string) => formatDate(d, datePref, data.locale);
	const STATUS = { installed: 'Installed', shelf: 'On the shelf', retired: 'Retired' };
	const message = $derived(form && 'message' in form ? form.message : null);
	const errors = $derived(form && 'errors' in form ? form.errors : undefined);
	const hasHours = $derived(data.meters.some((m) => m.unit === 'h'));
	const hasDistance = $derived(data.meters.some((m) => m.unit !== 'h'));
</script>

<svelte:head><title>{c.name} · {data.asset.name} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/assets/[id]/components', { id: data.asset.id })}>‹ Components</a></p>
<h1 class="page-title">{c.name}</h1>
<p class="muted">
	{COMPONENT_TYPE_LABELS[c.type]} · {STATUS[c.status]}{c.status === 'installed'
		? ` on ${data.asset.name}`
		: ''}
	{#if c.retiredDate}· retired {fd(c.retiredDate)}{/if}
</p>
{#if form && 'done' in form}<p class="muted" role="status">{form.done}</p>{/if}
{#if message}<p class="form-message" role="alert">{message}</p>{/if}

<section class="panel">
	{#each Object.entries(data.use) as [unit, value] (unit)}
		<div class="panel-row fact">
			<span class="muted">Total use</span>
			<span class="big">{formatMeter(value ?? 0, data.locale)} {UNIT_SHORT[unit]}</span>
		</div>
	{:else}
		<div class="panel-row muted">Not installed yet, so no use counted.</div>
	{/each}
	{#each data.costPer as cp (cp.unit)}
		<div class="panel-row fact">
			<span class="muted">
				Cost per {UNIT_SHORT[cp.unit] === 'hrs' ? 'hour' : UNIT_SHORT[cp.unit]}
			</span>
			<span>{formatMoney(Math.round(cp.cents * 100) / 100, c.currency, data.locale)}</span>
		</div>
	{/each}
	{#if c.costCents != null}
		<div class="panel-row fact">
			<span class="muted">Cost</span><span>
				{formatMoney(c.costCents, c.currency, data.locale)}
			</span>
		</div>
	{/if}
	{#if c.brand || c.partNumber}
		<div class="panel-row fact">
			<span class="muted">Brand / part</span><span>
				{[c.brand, c.partNumber].filter(Boolean).join(' · ')}
			</span>
		</div>
	{/if}
	{#if c.notes}<div class="panel-row">{c.notes}</div>{/if}
</section>

<h2 class="panel-heading">History</h2>
<section class="panel">
	{#each data.installations as i (i.id)}
		<div class="panel-row">
			<div>{i.assetName}</div>
			<div class="hint">
				{fd(i.installedDate)} → {i.removedDate ? fd(i.removedDate) : 'now'}
				{#if i.distanceStart != null && i.distanceUnit}
					· from {formatMeter(i.distanceStart, data.locale)}{#if i.distanceEnd != null}
						to {formatMeter(i.distanceEnd, data.locale)}{/if}
					{UNIT_SHORT[i.distanceUnit]}
				{/if}
			</div>
		</div>
	{:else}
		<div class="panel-row muted">Never installed.</div>
	{/each}
</section>

{#if canEdit && c.status === 'installed'}
	<h2 class="panel-heading">Remove or retire</h2>
	<section class="panel padded">
		<form method="POST" action="?/remove" class="form" use:enhance>
			<div class="pair">
				<label>
					Date <input type="date" name="date" required max={data.today} value={data.today} />
				</label>
				{#if hasDistance}<label>
						Mileage now <input name="distance" inputmode="decimal" placeholder="latest reading" />
					</label>{/if}
				{#if hasHours}<label>
						Hours now <input name="hours" inputmode="decimal" placeholder="latest reading" />
					</label>{/if}
			</div>
			{#if errors?.date}<span class="field-error">{errors.date}</span>{/if}
			<label class="check">
				<input type="checkbox" name="retire" /> Retire it (worn out; it will not be installed again)
			</label>
			<label class="check">
				<input type="checkbox" name="logService" /> Also log this in the service history
			</label>
			<div class="button-row"><button class="button secondary">Remove</button></div>
		</form>
	</section>
{:else if canEdit && c.status === 'shelf'}
	<h2 class="panel-heading">Install</h2>
	<section class="panel padded">
		<form method="POST" action="?/install" class="form">
			<label>
				On
				<select name="targetAssetId" value={data.asset.id}>
					{#each data.targets as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
				</select>
			</label>
			<div class="pair">
				<label>
					Date <input type="date" name="date" required max={data.today} value={data.today} />
				</label>
				<label>
					Mileage <input name="distance" inputmode="decimal" placeholder="latest reading" />
				</label>
				<label>Hours <input name="hours" inputmode="decimal" placeholder="latest reading" /></label>
			</div>
			<p class="hint">Leave the readings blank to use each meter's latest reading on that date.</p>
			{#if errors?.date}<span class="field-error">{errors.date}</span>{/if}
			<label class="check">
				<input type="checkbox" name="logService" /> Also log this in the service history
			</label>
			<div class="button-row"><button class="button">Install</button></div>
		</form>
		<form method="POST" action="?/remove" use:enhance>
			<input type="hidden" name="date" value={data.today} />
			<input type="hidden" name="retire" value="on" />
			<button class="link-button">Retire it from the shelf</button>
		</form>
	</section>
{/if}

{#if canEdit}
	<details class="edit">
		<summary>Edit details</summary>
		<form
			method="POST"
			action="?/save"
			class="panel padded form"
			use:enhance={() =>
				async ({ update }) =>
					update({ reset: false })}
		>
			<div class="pair">
				<label>Name <input name="name" maxlength="80" required value={c.name} /></label>
				<label>
					Type
					<select name="type" value={c.type}>
						{#each Object.entries(COMPONENT_TYPE_LABELS) as [value, label] (value)}<option {value}>
								{label}
							</option>{/each}
					</select>
				</label>
			</div>
			<div class="pair">
				<label>Brand <input name="brand" maxlength="80" value={c.brand} /></label>
				<label>Part number <input name="partNumber" maxlength="80" value={c.partNumber} /></label>
			</div>
			<div class="pair">
				<label>
					Purchase date <input type="date" name="purchaseDate" value={c.purchaseDate ?? ''} />
				</label>
				<label>
					Cost ({c.currency})
					<input name="costCents" inputmode="decimal" value={centsToInput(c.costCents)} />
				</label>
			</div>
			<label>Notes <input name="notes" maxlength="2000" value={c.notes} /></label>
			<div class="button-row"><button class="button secondary">Save</button></div>
		</form>
	</details>
	<form
		method="POST"
		action="?/delete"
		class="button-row delete"
		use:enhance={({ cancel }) => {
			if (
				!confirm(
					`Delete ${c.name} and its history? Schedule items counting on it go back to the whole vehicle.`
				)
			)
				cancel();
		}}
	>
		<button class="button danger">Delete component</button>
	</form>
{/if}

<style>
	.fact {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.big {
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.pair {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
	}
	.edit {
		margin-top: 1.5rem;
	}
	.edit summary {
		color: var(--action);
		cursor: pointer;
		min-height: var(--tap);
		display: flex;
		align-items: center;
	}
	.delete {
		margin-top: 1rem;
	}
</style>
