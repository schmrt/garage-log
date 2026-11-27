<!-- The username / display name / password fields shared by setup, sign-up and invite pages.
     Shows the server's message under each field and keeps what was typed (except passwords). -->
<script lang="ts">
	import { enhance } from '$app/forms';

	type Failure = {
		errors?: Record<string, string>;
		values?: Record<string, string>;
		message?: string;
	};

	let { form, submitLabel }: { form: Failure | null | undefined; submitLabel: string } = $props();

	let busy = $state(false);
</script>

<form
	method="POST"
	class="form"
	use:enhance={() => {
		busy = true;
		return async ({ update }) => {
			await update();
			busy = false;
		};
	}}
>
	{#if form?.message}<p class="form-message" role="alert">{form.message}</p>{/if}

	<label>
		Username
		<input
			name="username"
			autocomplete="username"
			autocapitalize="none"
			spellcheck="false"
			required
			value={form?.values?.username ?? ''}
		/>
		{#if form?.errors?.username}<span class="field-error">{form.errors.username}</span>{/if}
	</label>

	<label>
		Display name
		<input
			name="displayName"
			autocomplete="name"
			required
			value={form?.values?.displayName ?? ''}
		/>
		{#if form?.errors?.displayName}<span class="field-error">{form.errors.displayName}</span>{/if}
	</label>

	<label>
		Password
		<input name="password" type="password" autocomplete="new-password" required minlength="8" />
		{#if form?.errors?.password}<span class="field-error">{form.errors.password}</span>{/if}
	</label>

	<label>
		Confirm password
		<input name="confirmPassword" type="password" autocomplete="new-password" required />
		{#if form?.errors?.confirmPassword}
			<span class="field-error">{form.errors.confirmPassword}</span>
		{/if}
	</label>

	<button class="button" disabled={busy}>{submitLabel}</button>
</form>
