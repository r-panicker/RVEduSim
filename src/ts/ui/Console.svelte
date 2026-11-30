<!-- SPDX-FileCopyrightText: Rajesh Panicker
     SPDX-License-Identifier: CC-BY-NC-SA-4.0 -->

<script lang="ts">
  // The console under the editor: the lines log() has written, kept
  // scrolled to the newest.
  import { viewRev } from './views.svelte';
  import { consoleLines, consoleDropped, saveConsoleLog } from "./console";
  import { pageLayout } from './page-layout';

  const c = $derived.by(() => { viewRev.console; viewRev.page; return { lines: consoleLines.slice(), dropped: consoleDropped, h: pageLayout.consoleH }; });
  let el: HTMLElement;
  $effect(() => { c.lines.length; el.scrollTop = el.scrollHeight; });
</script>

{#if c.dropped}
  <div class="console-notice" role="status">Showing the latest {c.lines.length.toLocaleString()} messages;
    {c.dropped.toLocaleString()} earlier messages discarded.
    <button type="button" onclick={saveConsoleLog}>Save retained log</button>
  </div>
{/if}
<div class="console" id="console" bind:this={el} style:height={c.h === null ? null : c.h + 'px'}
  style:max-height={c.h === null ? null : c.h + 'px'}>
  {#each c.lines as line (line)}<div class={line.cls}>{line.text}</div>{/each}
</div>
