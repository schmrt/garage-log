<!-- Open sign-up page (only reachable when REGISTRATION=open). -->
<!-- Uses the same fields as setup and invites. -->
<script lang="ts">
	import AccountForm from '#lib/components/AccountForm.svelte';
	import { APP_NAME } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head><title>Create account · {APP_NAME}</title></svelte:head>

<div class="narrow">
	<h1 class="page-title">Create an account</h1>
	<section class="panel padded">
		<AccountForm {form} submitLabel="Create account" />
	</section>
</div>
