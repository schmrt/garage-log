<!-- Login screen. `use:enhance` submits the form without a full page reload when
     JavaScript is available; without it, the form still works as a normal post. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
</script>

<svelte:head><title>Log in · {APP_NAME}</title></svelte:head>

<div class="narrow">
	<h1 class="page-title">Log in</h1>
	<section class="panel padded">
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
			</label>
			<label>
				Password
				<input name="password" type="password" autocomplete="current-password" required />
			</label>
			<button class="button" disabled={busy}>Log in</button>
		</form>
	</section>
	{#if data.registrationOpen}
		<p class="muted">No account? <a href={resolve('/register')}>Create one</a>.</p>
	{:else}
		<p class="hint">Need an account? Ask the person who runs this {APP_NAME} for an invite link.</p>
	{/if}
</div>
