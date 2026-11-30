// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Checks the shipped dependency graph, including imports in Svelte scripts.
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const { bundleOptions } = require('./bundle-options');

async function checkBoundaries() {
  const result = await build(bundleOptions({ minify: true, metafile: true }));
  const inputs = result.metafile.inputs;
  const names = Object.keys(inputs).filter(n => n.startsWith('src/ts/'));
  assert.ok(names.length > 0, 'The production graph must contain application modules');
  const keys = new Set(names);
  const graph = new Map(names.map(n => [n, inputs[n].imports.map(i => i.path).filter(p => keys.has(p))]));
  const cycles = [], ids = new Map(), low = new Map(), stack = [], active = new Set();
  let id = 0;
  function visit(n) {
    ids.set(n, id); low.set(n, id++); stack.push(n); active.add(n);
    for (const next of graph.get(n)) {
      if (!ids.has(next)) { visit(next); low.set(n, Math.min(low.get(n), low.get(next))); }
      else if (active.has(next)) low.set(n, Math.min(low.get(n), ids.get(next)));
    }
    if (low.get(n) === ids.get(n)) {
      const cycle = []; let m;
      do { m = stack.pop(); active.delete(m); cycle.push(m); } while (m !== n);
      if (cycle.length > 1) cycles.push(cycle.sort());
    }
  }
  for (const name of names) if (!ids.has(name)) visit(name);
  for (const [from, imports] of graph) {
    assert.ok(!from.startsWith('src/ts/testing/'), 'Production imports test inspection: ' + from);
    if (/^src\/ts\/(machine|hdl|asm|isa|c|examples)\//.test(from)) {
      for (const to of imports) assert.ok(!/^src\/ts\/(ui|app|testing)\//.test(to), `${from} imports application code: ${to}`);
    }
  }
  const uiCycles = cycles.filter(c => c.some(n => /^src\/ts\/(ui|app)\//.test(n)));
  assert.deepEqual(uiCycles, [], 'UI and application modules must have no dependency cycles:\n' + uiCycles.map(c => c.join('\n')).join('\n\n'));
  const bytes = result.outputFiles[0].contents.length;
  console.log(`PASS: ${names.length} application inputs; no UI cycles, domain-to-UI imports or production test API; ${bytes} bytes of minified JavaScript`);
  return { cycles, bytes };
}

if (require.main === module) checkBoundaries().catch(e => { console.error(e); process.exitCode = 1; });
module.exports = { checkBoundaries };
