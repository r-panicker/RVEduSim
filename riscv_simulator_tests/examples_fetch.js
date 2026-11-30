// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Serves examples/index.txt, program sources and the public prebuilt core
// from disk so application fetches work in jsdom. Install in beforeParse,
// before application startup can request the menu or a source file.
//
// Install other fetch stand-ins first: unhandled requests fall through to
// the existing fetch, or fail if none is available. The compiler response
// cache is installed separately by godbolt_cache.js.

const fs = require('fs');
const path = require('path');

const EXAMPLES_ROOT = path.resolve(__dirname, '..', 'examples');

function installExamplesFetch(win) {
  const existing = typeof win.fetch === 'function' ? win.fetch : null;
  win.fetch = async (url, opts) => {
    // examples/index.txt, examples/<lang>/<program>, and examples/hdl/<file>
    // for the prebuilt processor.
    const m = String(url).match(/(?:^|\/)examples\/(?:([a-z]+)\/)?([^/?#]+)$/);
    if (m) {
      const filePath = m[1] ? path.join(EXAMPLES_ROOT, m[1], m[2])
                            : path.join(EXAMPLES_ROOT, m[2]);
      try {
        const text = fs.readFileSync(filePath, 'utf8');
        return { ok: true, status: 200, text: async () => text, json: async () => JSON.parse(text) };
      } catch (e) {
        return { ok: false, status: 404, text: async () => '', json: async () => { throw e; } };
      }
    }
    if (existing) return existing(url, opts);
    throw new Error('examples_fetch: no handler for ' + url);
  };
  return win;
}

module.exports = { installExamplesFetch, EXAMPLES_ROOT };
