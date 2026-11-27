<!-- Admin page for one user. Destructive actions (disable, delete) are kept at the bottom,
     and delete needs the username typed back. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errorFor = (name: string) => (form && 'errors' in form ? form.errors?.[name] : undefined);
</script>

<svelte:head><title>{data.person.displayName} · {APP_NAME}</title></svelte:head>

<p><a href={resolve('/admin/users')}>‹ Users</a></p>
<h1 class="page-title">{data.person.displayName}</h1>
<p class="muted">
	@{data.person.username} · {data.person.role === 'admin' ? 'Admin' : 'User'}
	{#if data.person.disabledAt}· Disabled{/if} · owns {data.assetCount}
	{data.assetCount === 1 ? 'vehicle' : 'vehicles'}
</p>

{#if form && 'done' in form && form.done}<p class="muted" role="status">{form.done}</p>{/if}
{#if form && 'message' in form && form.message}<p class="form-message" role="alert">
		{form.message}
	</p>{/if}

{#if data.isSelf}
	<p class="hint">
		This is you. Change your own password on the <a href={resolve('/account')}>account page</a>.
	</p>
{:else}
	<h2 class="panel-heading">Reset password</h2>
	<section class="panel padded">
		<form method="POST" action="?/resetPassword" class="form" use:enhance>
			<label>
				New password
				<input name="password" type="password" autocomplete="new-password" required minlength="8" />
				{#if errorFor('password')}<span class="field-error">{errorFor('password')}</span>{/if}
			</label>
			<button class="button">Set password</button>
		</form>
	</section>

	<h2 class="panel-heading">Role</h2>
	<section class="panel padded">
		<form method="POST" action="?/role" class="form" use:enhance>
			<select name="role" value={data.person.role}>
				<option value="user">User</option>
				<option value="admin">Admin (can manage users)</option>
			</select>
			<button class="button secondary">Save role</button>
		</form>
	</section>

	<h2 class="panel-heading">Access</h2>
	<section class="panel padded">
		{#if data.person.disabledAt}
			<form method="POST" action="?/enable" use:enhance>
				<button class="button secondary">Enable account</button>
			</form>
		{:else}
			<form method="POST" action="?/disable" use:enhance>
				<p class="hint">They will be logged out and unable to log in. Nothing is deleted.</p>
				<button class="button danger">Disable account</button>
			</form>
		{/if}
	</section>

	<h2 class="panel-heading">Delete account</h2>
	<section class="panel padded">
		<form method="POST" action="?/delete" class="form" use:enhance>
			<label>
				Their {data.assetCount}
				{data.assetCount === 1 ? 'vehicle' : 'vehicles'}
				<select name="assetsTo" required>
					<option value="" disabled selected>Choose…</option>
					{#each data.others as other (other.id)}
						<option value={other.id}>Give to {other.displayName}</option>
					{/each}
					<option value="delete">Delete with all history</option>
				</select>
				{#if errorFor('assetsTo')}<span class="field-error">{errorFor('assetsTo')}</span>{/if}
			</label>
			<label>
				Type <strong>{data.person.username}</strong> to confirm
				<input name="confirm" autocapitalize="none" spellcheck="false" required />
				{#if errorFor('confirm')}<span class="field-error">{errorFor('confirm')}</span>{/if}
			</label>
			<button class="button danger">Delete account</button>
		</form>
	</section>
{/if}
