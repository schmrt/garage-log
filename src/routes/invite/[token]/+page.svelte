<!-- Invite sign-up page: a new person picks a username and password.
     Shows a short explanation instead if the link is expired or used. -->
<script lang="ts">
	import AccountForm from '#lib/components/AccountForm.svelte';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Join · {APP_NAME}</title></svelte:head>

<div class="narrow">
	{#if data.valid}
		<h1 class="page-title">You're invited</h1>
		<p class="muted">Choose a username and password for {APP_NAME}.</p>
		<section class="panel padded">
			<AccountForm {form} submitLabel="Create my account" />
		</section>
	{:else}
		<h1 class="page-title">This link no longer works</h1>
		<p class="muted">Invite links work once and expire after 7 days. Ask for a new one.</p>
	{/if}
</div>
