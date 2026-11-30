// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Loads window.CM6 from a local bundle, with jsDelivr as the final fallback.
// One self-contained bundle keeps a single instance of each CodeMirror/Lezer
// package: mixing instances makes EditorState reject otherwise valid extensions.
// An injected window.CM6 skips loading; application boot waits for it to exist.

// Run once the page has loaded every module (main.ts), in page order.
export function onCm6LoaderLoad() {
  (function () {
    if (window.CM6) return; // already available
    // Tests and embedding pages using an external loader supply window.CM6
    // themselves, so this loader must not fetch another bundle.
    if (window.__RVSIM_EXTERNAL_CM6) return;

    // The copy vendored next to the page first: it is already on the way
    // (see the preload in index.html's <head>), and it works from file:// too. jsDelivr
    // serves this repository only while it is public, so it comes last.
    // See vendor/README.md.
    var SOURCES = ['vendor/codemirror/cm6_bundle.min.js',
                   'riscv_simulator_tests/cm6_bundle.min.js',
                   'https://cdn.jsdelivr.net/gh/r-panicker/RVEduSim@main/vendor/codemirror/cm6_bundle.min.js'];

    function load(i: number) {
      if (i >= SOURCES.length) {
        console.error('[CM6] No bundle could be loaded: ' + SOURCES.join(', '));
        return;
      }
      var s = document.createElement('script');
      s.src = SOURCES[i];
      s.onerror = function () { load(i + 1); };
      document.head.appendChild(s);
    }
    load(0);
  })();
}
