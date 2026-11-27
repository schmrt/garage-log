<!-- First-run setup screen: create the admin account.
     Shown only while the instance has no accounts at all. -->
<script lang="ts">
	import AccountForm from '#lib/components/AccountForm.svelte';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head><title>Set up · {APP_NAME}</title></svelte:head>

<div class="narrow">
	<h1 class="page-title">Welcome to {APP_NAME}</h1>
	<p class="muted">
		Create the admin account. The admin can invite others and manage accounts, but cannot see anyone
		else's vehicles unless they are shared.
	</p>
	<section class="panel padded">
		<AccountForm {form} submitLabel="Create admin account" />
	</section>
</div>
