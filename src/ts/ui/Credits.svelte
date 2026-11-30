<!-- SPDX-FileCopyrightText: Rajesh Panicker
     SPDX-License-Identifier: CC-BY-NC-SA-4.0 -->

<script lang="ts">
  // Credits, and the visit count when the page is served from its site.
  import { viewRev } from './views.svelte';
  import { creditsModel, closeCreditsModal, sendFeedback } from "./about";

  const version = __RVSIM_VERSION__;
  const m = $derived.by(() => { viewRev.credits; return creditsModel; });
</script>

<div role="presentation" class="cycles-overlay" class:open={m.open} id="creditsOverlay" onclick={(event) => { if(event.target===event.currentTarget)closeCreditsModal(); }}>
  <div role="dialog" aria-labelledby="creditsTitle" class="cycles-panel credits-modal">
    <div class="c-head">
      <span id="creditsTitle">Credits</span>
      <button onclick={() => closeCreditsModal()} aria-label="Close credits" title="Close">&times;</button>
    </div>
    <div class="c-body">
      <p>Version <span id="appVersion">{version}</span> (SGT)</p>
      <p>Created by <a href="https://blog.nus.edu.sg/rajesh/" target="_blank"
        rel="noopener noreferrer">Rajesh Panicker</a> for
        <a href="https://nus-cg3207.github.io/" target="_blank" rel="noopener noreferrer">CG3207</a>
        at the National University of Singapore.</p>
      <p class="credits-links">
        <a href="https://github.com/r-panicker/RVEduSim" target="_blank" rel="noopener noreferrer">Source code</a>
        <a href="https://github.com/r-panicker/RVEduSim/releases/latest" target="_blank" rel="noopener noreferrer">Desktop downloads</a>
      </p>
      <ul class="credits-list">
        <li><strong>Teaching reference and inspiration:</strong> Sarah L. Harris and David Money Harris,
          <cite>Digital Design and Computer Architecture: RISC-V Edition</cite>.
          RVEduSim draws inspiration from the book’s architectural ideas, terminology and visual style.
          Its microarchitecture differs from the designs presented in the book, and its diagrams were independently drawn.</li>
        <li><strong>Interface:</strong>
          <a href="https://svelte.dev/" target="_blank" rel="noopener noreferrer">Svelte</a> and
          <a href="https://www.typescriptlang.org/" target="_blank" rel="noopener noreferrer">TypeScript</a>, with
          <a href="https://codemirror.net/" target="_blank" rel="noopener noreferrer">CodeMirror 6</a> and
          <a href="https://lezer.codemirror.net/" target="_blank" rel="noopener noreferrer">Lezer</a>
          for the code editor and syntax parsing.</li>
        <li><strong>Desktop app:</strong>
          <a href="https://tauri.app/" target="_blank" rel="noopener noreferrer">Tauri</a> and
          <a href="https://www.rust-lang.org/" target="_blank" rel="noopener noreferrer">Rust</a>.
          <a href="https://ziglang.org/" target="_blank" rel="noopener noreferrer">Zig</a>
          supplies a C++ compiler when no system compiler is installed.</li>
        <li><strong>C compilation:</strong>
          <a href="https://godbolt.org/" target="_blank" rel="noopener noreferrer">Godbolt Compiler Explorer</a>.</li>
        <li><strong>HDL simulation:</strong>
          <a href="https://github.com/steveicarus/iverilog" target="_blank" rel="noopener noreferrer">Icarus Verilog</a>,
          with <a href="https://github.com/senolgulgonul/verisim" target="_blank" rel="noopener noreferrer">Verisim</a>
          by <a href="https://github.com/senolgulgonul" target="_blank" rel="noopener noreferrer">Senol Gulgonul</a>
          for the browser build, and
          <a href="https://www.veripool.org/verilator/" target="_blank" rel="noopener noreferrer">Verilator</a>
          for native desktop simulation.</li>
        <li><strong>Synthesis and post-synthesis checks:</strong>
          <a href="https://github.com/YosysHQ/yosys" target="_blank" rel="noopener noreferrer">Yosys</a> and its
          <a href="https://github.com/YoWASP/yosys" target="_blank" rel="noopener noreferrer">YoWASP</a>
          WebAssembly build.</li>
        <li><strong>System calls:</strong>
          <a href="https://github.com/TheThirdOne/rars" target="_blank" rel="noopener noreferrer">RARS</a>
          for the <code>ecall</code> service conventions.</li>
      </ul>
      <p>RVEduSim is released under the
        <a href="https://github.com/r-panicker/RVEduSim/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0 licence</a>.
        Dependencies retain their own licences; see the
        <a href="https://github.com/r-panicker/RVEduSim/blob/main/THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener noreferrer">third-party notices</a>.</p>
      <p>Feedback and bug reports: rajesh&lt;at&gt;nus.edu.sg.</p>
      <p class="visit-count" id="visitCount" hidden={!m.visits}>{m.visits}</p>
    </div>
    <div class="c-foot" style="justify-content:space-between;">
      <button type="button" onclick={() => sendFeedback()} title="Email rajesh&lt;at&gt;nus.edu.sg">✉ Feedback</button>
      <button class="primary" onclick={() => closeCreditsModal()}>Close</button>
    </div>
  </div>
</div>
