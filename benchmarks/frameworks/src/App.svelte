<script>
  import { onMount } from 'svelte';
  import { links, settings, start, time } from './shared.js';
  let clock = time();
  onMount(() => start(state => { document.documentElement.dataset.theme = state.theme; clock = state.clock; }));
</script>
<header><h1>{clock}</h1><button on:click={settings}>Settings</button></header>
<p>Your shortcuts</p>
<nav aria-label="Starter links">{#each links as [label, href]}<a {href}>{label}</a>{/each}</nav>
