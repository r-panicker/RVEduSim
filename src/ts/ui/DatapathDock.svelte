<!-- SPDX-FileCopyrightText: Rajesh Panicker
     SPDX-License-Identifier: CC-BY-NC-SA-4.0 -->

<script lang="ts">
  // The datapath strip: its header, the caption, and the diagrams (from
  // src/figures),
  // with the field encodings beside them and the pipeline timeline. The
  // diagrams are animated by datapath.ts, which also keeps the caption,
  // encodings and timeline in dpPanel.
  import single from '../../figures/datapath-single.svg';
  import pipelined from '../../figures/datapath-pipelined.svg';
  import pipelinedBp from '../../figures/datapath-pipelined-bp.svg';
  import { viewRev } from './views.svelte';
  import { dpHeader, dpPanel, dpDockMounted, dpPlaceEncoding, onDpBodyClick, onDpBodyKey } from './datapath';
  import DatapathHeader from './DatapathHeader.svelte';
  import DpEncoding from './DpEncoding.svelte';
  import DpTimeline from './DpTimeline.svelte';

  const flex = $derived.by(() => { viewRev.datapath; return dpHeader.dockFlex; });
  // Authored in datapath.ts, with markup for the signal names and values.
  const caption = $derived.by(() => { viewRev.dpPanel; return dpPanel.caption; });
  const encPlace = $derived.by(() => { viewRev.dpPanel; return dpPanel.encPlace; });
  let body: HTMLElement;
  $effect(() => {
    dpDockMounted();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => dpPlaceEncoding());
    ro.observe(body);
    return () => ro.disconnect();
  });
</script>

<div class="dp-dock" id="dpDock" style:flex={flex}>
  <DatapathHeader />
  <div class="dp-caption" id="dpCaption">{@html caption}</div>
  <div role="presentation" class="dp-body" id="dpBody" class:dp-enc-side={encPlace === 'side'} class:dp-enc-below={encPlace === 'below'}
    bind:this={body} onclick={onDpBodyClick} onkeydown={onDpBodyKey}>
    <DpEncoding />
    {@html single}{@html pipelined}{@html pipelinedBp}
    <DpTimeline />
  </div>
</div>
