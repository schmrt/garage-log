<!-- Home page. Phase 0 placeholder showing that the server and database work;
     becomes the garage screen in Phase 1. -->
<script lang="ts">
	import { APP_NAME, APP_VERSION } from '#lib/app-info.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<h1>{APP_NAME}</h1>
<p class="muted">Foundation is in place. Your garage arrives in the next phase.</p>

<h2 class="panel-heading">This instance</h2>
<section class="panel">
	<div class="panel-row">
		<span>First started</span><span class="muted">{data.firstStarted}</span>
	</div>
	<div class="panel-row">
		<span>Last started</span><span class="muted">{data.lastStarted}</span>
	</div>
	<div class="panel-row">
		<span>Times started</span><span class="muted" data-testid="start-count">{data.startCount}</span>
	</div>
	<div class="panel-row">
		<span>Server time zone</span><span class="muted">{data.timeZone}</span>
	</div>
	<div class="panel-row"><span>Version</span><span class="muted">{APP_VERSION}</span></div>
</section>
