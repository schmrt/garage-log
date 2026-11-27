<!-- Admin user list: everyone on the instance, invite links, and a form to add someone directly.
     Click a user to reset their password, change role, disable or delete them. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import { formatDate } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errorFor = (name: string) => (form && 'errors' in form ? form.errors?.[name] : undefined);
	const valueFor = (name: string) =>
		(form && 'values' in form ? form.values?.[name] : undefined) ?? '';
	const date = (iso: string) =>
		formatDate(iso.slice(0, 10), data.user?.prefDateFormat ?? 'auto', data.locale);

	let copied = $state(false);
	async function copy(text: string) {
		await navigator.clipboard.writeText(text);
		copied = true;
	}
</script>

<svelte:head><title>Users · {APP_NAME}</title></svelte:head>

<h1 class="page-title">Users</h1>

<section class="panel">
	{#each data.users as person (person.id)}
		<a class="panel-row row-link" href={resolve('/admin/users/[id]', { id: person.id })}>
			<span>
				{person.displayName}
				<span class="muted">@{person.username}</span>
			</span>
			<span class="muted">
				{person.disabledAt ? 'Disabled' : person.role === 'admin' ? 'Admin' : ''}
				<span aria-hidden="true">›</span>
			</span>
		</a>
	{/each}
</section>

<h2 class="panel-heading">Invite someone</h2>
<section class="panel padded">
	<form
		method="POST"
		action="?/invite"
		class="form"
		use:enhance={() => {
			copied = false;
			return ({ update }) => update();
		}}
	>
		<label>
			Who is it for? (optional, only you see this)
			<input name="note" maxlength="80" placeholder="e.g. Sam" />
		</label>
		<button class="button">Make invite link</button>
	</form>
	{#if form && 'inviteLink' in form && form.inviteLink}
		<div class="invite">
			<p class="hint">Send this link to the person. It works once and expires in 7 days.</p>
			<input readonly value={form.inviteLink} onfocus={(e) => e.currentTarget.select()} />
			<button type="button" class="button secondary" onclick={() => copy(form.inviteLink)}>
				{copied ? 'Copied' : 'Copy link'}
			</button>
		</div>
	{/if}
</section>

{#if data.invites.length > 0}
	<h2 class="panel-heading">Invite links</h2>
	<section class="panel">
		{#each data.invites as invite (invite.id)}
			<div class="panel-row">
				<span>
					{invite.note || 'Invite'}
					<span class="muted">· made {date(invite.createdAt)}</span>
				</span>
				{#if invite.usedAt}
					<span class="muted">Used by {invite.usedByName ?? 'a deleted user'}</span>
				{:else if invite.expiresAt < new Date().toISOString()}
					<span class="muted">Expired</span>
				{:else}
					<form method="POST" action="?/revokeInvite" use:enhance>
						<input type="hidden" name="inviteId" value={invite.id} />
						<button class="link-button">Revoke</button>
					</form>
				{/if}
			</div>
		{/each}
	</section>
{/if}

<h2 class="panel-heading">Add an account directly</h2>
<section class="panel padded">
	<form method="POST" action="?/createUser" class="form" use:enhance>
		{#if form && 'created' in form && form.created}
			<p class="muted">Created @{form.created}. Give them their password in person.</p>
		{/if}
		{#if form && 'message' in form && form.message}<p class="form-message">{form.message}</p>{/if}
		<label>
			Username
			<input
				name="username"
				autocapitalize="none"
				spellcheck="false"
				required
				value={valueFor('username')}
			/>
			{#if errorFor('username')}<span class="field-error">{errorFor('username')}</span>{/if}
		</label>
		<label>
			Display name
			<input name="displayName" required value={valueFor('displayName')} />
			{#if errorFor('displayName')}<span class="field-error">{errorFor('displayName')}</span>{/if}
		</label>
		<label>
			Password
			<input name="password" type="password" autocomplete="new-password" required minlength="8" />
			{#if errorFor('password')}<span class="field-error">{errorFor('password')}</span>{/if}
		</label>
		<label>
			Confirm password
			<input name="confirmPassword" type="password" autocomplete="new-password" required />
			{#if errorFor('confirmPassword')}<span class="field-error">
					{errorFor('confirmPassword')}
				</span>{/if}
		</label>
		<label>
			Role
			<select name="role">
				<option value="user">User</option>
				<option value="admin">Admin (can manage users)</option>
			</select>
		</label>
		<button class="button">Create account</button>
	</form>
</section>

<p class="hint">
	Open sign-up is {data.registrationOpen ? 'on' : 'off'}. Change it with REGISTRATION in the
	server's .env file.
</p>

<style>
	.row-link {
		color: var(--text);
		text-decoration: none;
	}
	.invite {
		display: grid;
		gap: 0.5rem;
		margin-top: 1rem;
	}
</style>
