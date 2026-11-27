<!-- Asset Settings (owner only): details, photo and focal point, meters, status, delete.
     Sharing, notifications and export join this page in later phases. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import { ASSET_TYPES, ASSET_TYPE_LABELS } from '#lib/asset-types.ts';
	import HeroImage from '#lib/components/HeroImage.svelte';
	import { centsToInput, formatMeter, UNIT_SHORT } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const a = $derived(data.asset);
	const errorFor = (name: string) => (form && 'errors' in form ? form.errors?.[name] : undefined);
	const valueFor = (name: string, saved: string | number | null) =>
		(form && 'values' in form ? form.values?.[name] : undefined) ??
		(saved == null ? '' : String(saved));

	// Focal point: tap the photo to move the crosshair; the previews show the result.
	let focusX = $state(50);
	let focusY = $state(50);
	$effect(() => {
		focusX = a.heroFocusX;
		focusY = a.heroFocusY;
	});
	function pickFocus(event: MouseEvent) {
		const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
		focusX = Math.round(((event.clientX - box.left) / box.width) * 100);
		focusY = Math.round(((event.clientY - box.top) / box.height) * 100);
	}
	const previewAsset = $derived({ ...a, heroFocusX: focusX, heroFocusY: focusY });

	let uploading = $state(false);
	const keep =
		() =>
		({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) =>
			update({ reset: false });
</script>

<svelte:head><title>Settings · {a.name} · {APP_NAME}</title></svelte:head>

<h1 class="page-title">Settings</h1>

{#if form && 'done' in form && form.done}<p class="muted" role="status">{form.done}</p>{/if}
{#if form && 'message' in form && form.message}<p class="form-message" role="alert">
		{form.message}
	</p>{/if}

<h2 class="panel-heading">Photo</h2>
<section class="panel padded photo">
	{#if a.heroImage}
		<button
			type="button"
			class="focus-picker"
			onclick={pickFocus}
			aria-label="Tap the photo to set its focal point"
		>
			<img src="/images/assets/{a.id}/full?v={a.heroImage}" alt="" />
			<span class="crosshair" style:left="{focusX}%" style:top="{focusY}%"></span>
		</button>
		<div class="previews">
			<div>
				<span class="hint">Garage card</span>
				<div class="preview wide"><HeroImage asset={previewAsset} variant="card" /></div>
			</div>
			<div>
				<span class="hint">Phone header</span>
				<div class="preview tall"><HeroImage asset={previewAsset} variant="card" /></div>
			</div>
		</div>
		<form method="POST" action="?/focus" class="button-row" use:enhance={keep}>
			<input type="hidden" name="x" value={focusX} />
			<input type="hidden" name="y" value={focusY} />
			<button class="button secondary">Save focal point</button>
		</form>
	{:else}
		<div class="preview wide"><HeroImage asset={a} variant="card" /></div>
		<p class="hint">Showing the built-in picture until you add a photo.</p>
	{/if}

	<form
		method="POST"
		action="?/photo"
		enctype="multipart/form-data"
		class="form"
		use:enhance={() => {
			uploading = true;
			return async ({ update }) => {
				await update();
				uploading = false;
			};
		}}
	>
		<label>
			{a.heroImage ? 'Replace photo' : 'Add a photo'}
			<!-- No "capture" attribute, so phones offer both the camera and the photo library. -->
			<input
				type="file"
				name="photo"
				accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
				required
			/>
		</label>
		<p class="hint">JPEG, PNG, WebP or iPhone HEIC, up to 15 MB. Location data is removed.</p>
		{#if form && 'photoError' in form && form.photoError}<p class="form-message">
				{form.photoError}
			</p>{/if}
		<div class="button-row">
			<button class="button" disabled={uploading}>{uploading ? 'Uploading…' : 'Upload'}</button>
		</div>
	</form>
	{#if a.heroImage}
		<form method="POST" action="?/removePhoto" use:enhance>
			<button class="link-button danger-text">Remove photo</button>
		</form>
	{/if}
</section>

<h2 class="panel-heading">Details</h2>
<section class="panel padded">
	<form method="POST" action="?/details" class="form" use:enhance={keep}>
		<div class="grid">
			<label>
				Name
				<input name="name" required maxlength="80" value={valueFor('name', a.name)} />
				{#if errorFor('name')}<span class="field-error">{errorFor('name')}</span>{/if}
			</label>
			<label>
				Type
				<select name="type" value={valueFor('type', a.type)}>
					{#each ASSET_TYPES as type (type)}<option value={type}>
							{ASSET_TYPE_LABELS[type]}
						</option>{/each}
				</select>
			</label>
			<label>Make <input name="make" maxlength="60" value={valueFor('make', a.make)} /></label>
			<label>Model <input name="model" maxlength="60" value={valueFor('model', a.model)} /></label>
			<label>
				Year
				<input name="year" inputmode="numeric" maxlength="4" value={valueFor('year', a.year)} />
				{#if errorFor('year')}<span class="field-error">{errorFor('year')}</span>{/if}
			</label>
			<label>Plate <input name="plate" maxlength="20" value={valueFor('plate', a.plate)} /></label>
			<label class="span">
				VIN or serial <input
					name="vin"
					maxlength="40"
					autocapitalize="characters"
					value={valueFor('vin', a.vin)}
				/>
			</label>
			<label>
				Purchase date
				<input name="purchaseDate" type="date" value={valueFor('purchaseDate', a.purchaseDate)} />
				{#if errorFor('purchaseDate')}<span class="field-error">
						{errorFor('purchaseDate')}
					</span>{/if}
			</label>
			<label>
				Purchase price ({data.user?.prefCurrency ?? 'USD'})
				<input
					name="purchasePriceCents"
					inputmode="decimal"
					value={valueFor('purchasePriceCents', centsToInput(a.purchasePriceCents))}
				/>
				{#if errorFor('purchasePriceCents')}<span class="field-error">
						{errorFor('purchasePriceCents')}
					</span>{/if}
			</label>
			<label class="span">
				Notes <textarea name="notes" maxlength="5000">{valueFor('notes', a.notes)}</textarea>
			</label>
		</div>
		<div class="button-row"><button class="button">Save details</button></div>
	</form>
</section>

<h2 class="panel-heading">Meters</h2>
<section class="panel">
	{#each data.meters as meter (meter.id)}
		<div class="panel-row meter">
			<form method="POST" action="?/renameMeter" class="rename" use:enhance={keep}>
				<input type="hidden" name="meterId" value={meter.id} />
				<input name="name" value={meter.name} aria-label="Meter name" maxlength="40" />
				<button class="link-button">Rename</button>
			</form>
			<span class="muted num">
				{meter.currentValue == null ? '—' : formatMeter(meter.currentValue, data.locale)}
				{UNIT_SHORT[meter.unit]}
			</span>
			<div class="button-row">
				{#if meter.isPrimary}
					<span class="hint">Main meter</span>
				{:else}
					<form method="POST" action="?/primaryMeter" use:enhance>
						<input type="hidden" name="meterId" value={meter.id} />
						<button class="link-button">Make main</button>
					</form>
				{/if}
				{#if data.meters.length > 1}
					<form
						method="POST"
						action="?/deleteMeter"
						use:enhance={({ cancel }) => {
							if (!confirm(`Delete ${meter.name} and all its readings?`)) cancel();
						}}
					>
						<input type="hidden" name="meterId" value={meter.id} />
						<button class="link-button danger-text">Delete</button>
					</form>
				{/if}
			</div>
		</div>
	{/each}
	<form method="POST" action="?/addMeter" class="panel-row add-meter" use:enhance>
		<input
			name="name"
			placeholder="New meter, e.g. Ride hours"
			maxlength="40"
			required
			aria-label="New meter name"
		/>
		<select name="unit" aria-label="Unit">
			<option value="h">Hours</option>
			<option value="mi">Miles</option>
			<option value="km">Kilometres</option>
		</select>
		<button class="button secondary">Add</button>
	</form>
</section>

<h2 class="panel-heading">Sharing</h2>
<section class="panel">
	{#each data.shares as s (s.userId)}
		<div class="panel-row">
			<span>{s.displayName} <span class="muted">@{s.username}</span></span>
			<div class="button-row">
				<form method="POST" action="?/share" use:enhance={keep}>
					<input type="hidden" name="userId" value={s.userId} />
					<select
						name="role"
						value={s.role}
						aria-label="Access for {s.displayName}"
						onchange={(e) => e.currentTarget.form?.requestSubmit()}
					>
						<option value="viewer">Can view</option>
						<option value="editor">Can edit</option>
					</select>
				</form>
				<form method="POST" action="?/unshare" use:enhance>
					<input type="hidden" name="userId" value={s.userId} />
					<button class="link-button danger-text" aria-label="Stop sharing with {s.displayName}">
						Remove
					</button>
				</form>
			</div>
		</div>
	{:else}
		<div class="panel-row muted">Only you can see this vehicle.</div>
	{/each}
	{#if data.candidates.length > 0}
		<form method="POST" action="?/share" class="panel-row add-share" use:enhance>
			<select name="userId" required aria-label="Person to share with">
				<option value="" disabled selected>Share with…</option>
				{#each data.candidates as c (c.id)}<option value={c.id}>
						{c.displayName} (@{c.username})
					</option>{/each}
			</select>
			<select name="role" aria-label="Access">
				<option value="viewer">Can view</option>
				<option value="editor">Can edit</option>
			</select>
			<button class="button secondary">Share</button>
		</form>
	{/if}
</section>
<p class="hint">
	Editors can log service, expenses, readings and files, and change the schedule. Viewers can see
	everything and change nothing. Only you can change these settings.
</p>

<h2 class="panel-heading">Sections</h2>
<section class="panel padded">
	<form method="POST" action="?/features" class="form" use:enhance={keep}>
		<label class="check">
			<input type="checkbox" name="fuelEnabled" checked={a.fuelEnabled} />
			Fuel log: record fill-ups and see fuel economy
		</label>
		<p class="hint">Switching it off hides the Fuel tab. Fill-ups already logged are kept.</p>
		<div class="button-row"><button class="button secondary">Save</button></div>
	</form>
</section>

<h2 class="panel-heading">Status</h2>
<section class="panel padded">
	<form method="POST" action="?/status" class="button-row" use:enhance>
		{#if a.status === 'active'}
			<button class="button secondary" name="status" value="archived">Archive</button>
			<button class="button secondary" name="status" value="sold">Mark as sold</button>
		{:else}
			<button class="button secondary" name="status" value="active">Return to garage</button>
		{/if}
	</form>
	<p class="hint">
		Archived and sold vehicles keep all their history but leave the garage and stop sending
		reminders.
	</p>
</section>

{#if data.candidates.length > 0 || data.shares.length > 0}
	<h2 class="panel-heading">Give to someone else</h2>
	<section class="panel padded">
		<form method="POST" action="?/transfer" class="form" use:enhance>
			<label>
				New owner
				<select name="toUserId" required>
					<option value="" disabled selected>Choose…</option>
					{#each [...data.shares.map( (s) => ({ id: s.userId, displayName: s.displayName }) ), ...data.candidates] as u (u.id)}
						<option value={u.id}>{u.displayName}</option>
					{/each}
				</select>
				{#if errorFor('toUserId')}<span class="field-error">{errorFor('toUserId')}</span>{/if}
			</label>
			<label>
				Type <strong>{a.name}</strong> to confirm
				<input name="confirm" autocomplete="off" required />
			</label>
			<p class="hint">They become the owner. You keep edit access until they remove it.</p>
			<div class="button-row"><button class="button danger">Transfer ownership</button></div>
		</form>
	</section>
{/if}

<h2 class="panel-heading">Export</h2>
<section class="panel">
	<a class="panel-row row-link" href={resolve(`/export?scope=asset&asset=${a.id}`)} download>
		<span>Download everything about {a.name} (.zip)</span><span aria-hidden="true">↓</span>
	</a>
</section>

<h2 class="panel-heading">Delete</h2>
<section class="panel padded">
	<form method="POST" action="?/delete" class="form" use:enhance>
		<p class="hint">
			Deletes this vehicle, every reading and record, and its photos. This cannot be undone.
		</p>
		<label>
			Type <strong>{a.name}</strong> to confirm
			<input name="confirm" autocomplete="off" required />
			{#if errorFor('confirm')}<span class="field-error">{errorFor('confirm')}</span>{/if}
		</label>
		<div class="button-row"><button class="button danger">Delete vehicle</button></div>
	</form>
</section>

<style>
	.photo {
		display: grid;
		gap: 1rem;
	}
	.focus-picker {
		position: relative;
		padding: 0;
		border: 0;
		background: none;
		cursor: crosshair;
		display: block;
		width: 100%;
	}
	.focus-picker img {
		width: 100%;
		display: block;
		border-radius: 8px;
	}
	.crosshair {
		position: absolute;
		width: 28px;
		height: 28px;
		margin: -14px 0 0 -14px;
		border-radius: 50%;
		border: 3px solid #fff;
		box-shadow: 0 0 0 2px rgb(0 0 0 / 0.5);
		pointer-events: none;
	}
	.previews {
		display: flex;
		gap: 1rem;
		align-items: flex-end;
	}
	.preview {
		border-radius: 8px;
		overflow: hidden;
	}
	.preview.wide {
		aspect-ratio: 16 / 9;
		width: min(16rem, 100%);
	}
	.previews .preview.wide {
		width: 10rem;
	}
	/* Matches the asset header on phones (4:3); see assets/[id]/+page.svelte. */
	.preview.tall {
		aspect-ratio: 4 / 3;
		width: 7rem;
	}
	.grid {
		display: grid;
		gap: 1rem;
		grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
	}
	.span {
		grid-column: 1 / -1;
	}
	.meter {
		flex-wrap: wrap;
	}
	.rename {
		display: flex;
		gap: 0.5rem;
		flex: 1 1 12rem;
		align-items: center;
	}
	.add-share {
		display: grid;
		grid-template-columns: 1fr auto auto;
		gap: 0.5rem;
	}
	.add-meter {
		display: grid;
		grid-template-columns: 1fr auto auto;
		gap: 0.5rem;
	}
	.num {
		font-variant-numeric: tabular-nums;
	}
	.row-link {
		color: var(--text);
		text-decoration: none;
	}
	.danger-text {
		color: var(--status-overdue);
	}
	@media (max-width: 420px) {
		.add-meter {
			grid-template-columns: 1fr 1fr;
		}
		.add-meter input {
			grid-column: 1 / -1;
		}
	}
</style>
