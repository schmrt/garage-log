<!-- Account page: preferences, password, admin link, and log out.
     Each panel is its own small form posting to a named action. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// After a failed save, show what was typed; otherwise the saved values.
	const value = (name: string, saved: string) =>
		(form && 'values' in form ? form.values?.[name] : undefined) ?? saved;
	const errorFor = (name: string) => (form && 'errors' in form ? form.errors?.[name] : undefined);
</script>

<svelte:head><title>Account · {APP_NAME}</title></svelte:head>

<h1 class="page-title">Account</h1>

<h2 class="panel-heading">Preferences</h2>
<section class="panel padded">
	<form
		method="POST"
		action="?/preferences"
		class="form"
		use:enhance={() =>
			({ update }) =>
				update({ reset: false })}
	>
		<label>
			Display name
			<input name="displayName" required value={value('displayName', data.account.displayName)} />
			{#if errorFor('displayName')}<span class="field-error">{errorFor('displayName')}</span>{/if}
		</label>
		<label>
			Distance unit for new vehicles
			<select
				name="prefDistanceUnit"
				value={value('prefDistanceUnit', data.account.prefDistanceUnit)}
			>
				<option value="mi">Miles</option>
				<option value="km">Kilometres</option>
			</select>
		</label>
		<label>
			Fuel volume
			<select name="prefVolumeUnit" value={value('prefVolumeUnit', data.account.prefVolumeUnit)}>
				<option value="gal_us">US gallons</option>
				<option value="gal_uk">Imperial gallons</option>
				<option value="l">Litres</option>
			</select>
		</label>
		<label>
			Currency
			<input
				name="prefCurrency"
				maxlength="3"
				autocapitalize="characters"
				value={value('prefCurrency', data.account.prefCurrency)}
			/>
			<span class="hint">Three-letter code, such as USD, EUR or GBP.</span>
			{#if errorFor('prefCurrency')}<span class="field-error">{errorFor('prefCurrency')}</span>{/if}
		</label>
		<label>
			Date format
			<select name="prefDateFormat" value={value('prefDateFormat', data.account.prefDateFormat)}>
				<option value="auto">Automatic (from your browser)</option>
				<option value="iso">2026-11-26</option>
				<option value="mdy">11/26/2026</option>
				<option value="dmy">26/11/2026</option>
			</select>
		</label>
		<div class="button-row">
			<button class="button">Save preferences</button>
			{#if form && 'saved' in form && form.saved === 'preferences'}<span class="muted">
					Saved.
				</span>{/if}
		</div>
	</form>
</section>

<h2 class="panel-heading">Change password</h2>
<section class="panel padded">
	<form method="POST" action="?/password" class="form" use:enhance>
		<label>
			Current password
			<input name="currentPassword" type="password" autocomplete="current-password" required />
			{#if errorFor('currentPassword')}<span class="field-error">
					{errorFor('currentPassword')}
				</span>{/if}
		</label>
		<label>
			New password
			<input
				name="newPassword"
				type="password"
				autocomplete="new-password"
				required
				minlength="8"
			/>
			{#if errorFor('newPassword')}<span class="field-error">{errorFor('newPassword')}</span>{/if}
		</label>
		<label>
			Confirm new password
			<input name="confirmPassword" type="password" autocomplete="new-password" required />
			{#if errorFor('confirmPassword')}<span class="field-error">
					{errorFor('confirmPassword')}
				</span>{/if}
		</label>
		<div class="button-row">
			<button class="button">Change password</button>
			{#if form && 'saved' in form && form.saved === 'password'}
				<span class="muted">Changed. Other devices have been logged out.</span>
			{/if}
		</div>
	</form>
</section>

<section class="panel">
	<a class="panel-row nav-row" href={resolve('/data')}>
		Export and import <span aria-hidden="true">›</span>
	</a>
	<a class="panel-row nav-row" href={resolve('/account/notifications')}>
		Notifications <span aria-hidden="true">›</span>
	</a>
	<a class="panel-row nav-row" href={resolve('/account/templates')}>
		My templates <span aria-hidden="true">›</span>
	</a>
	<a class="panel-row nav-row" href={resolve('/account/api')}>
		API tokens <span aria-hidden="true">›</span>
	</a>
</section>

<section class="panel">
	{#if data.account.role === 'admin'}
		<a class="panel-row nav-row" href={resolve('/admin/backups')}>
			Backups <span aria-hidden="true">›</span>
		</a>
		<a class="panel-row nav-row" href={resolve('/admin/users')}>
			Manage users <span aria-hidden="true">›</span>
		</a>
	{/if}
	<form method="POST" action="/logout" class="panel-row">
		<button class="link-button danger-text">Log out</button>
	</form>
</section>

<style>
	.nav-row {
		color: var(--text);
		text-decoration: none;
	}
	.danger-text {
		color: var(--status-overdue);
	}
</style>
