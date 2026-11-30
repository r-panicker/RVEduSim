// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

const fs = require('fs');
const { installGodboltCache } = require('./godbolt_cache');
const { installExamplesFetch } = require('./examples_fetch');
const path = require('path');
const { JSDOM } = require('jsdom');

async function verifyAllBakedExamples() {
  console.log('===========================================================');
  console.log('🚀 COMPREHENSIVE VERIFICATION OF 4 BAKED EXAMPLES');
  console.log('===========================================================');
  const htmlContent = require('./page').html();
const CM6_BUNDLE_SOURCE = fs.readFileSync(path.resolve(__dirname, 'cm6_bundle.min.js'), 'utf8');

  const dom = new JSDOM(htmlContent, {
    runScripts: 'dangerously',
    resources: 'usable',
    url: 'http://localhost:8080/index.html',
    beforeParse(window) {
    window.__RVSIM_EXTERNAL_CM6 = true; // The fixture supplies the local CodeMirror bundle.
    // Inject CodeMirror after the document exists; the fixture supplies
    // the local bundle instead of fetching an external script.
    window.addEventListener('DOMContentLoaded', () => {
      try { window.eval(CM6_BUNDLE_SOURCE); } catch (e) { console.error('CM6 inject failed:', e.message); }
    });

      window.requestAnimationFrame = cb => setTimeout(cb, 16);
      window.cancelAnimationFrame = id => clearTimeout(id);
      window.matchMedia = () => ({ matches: false, addListener: () => {}, removeListener: () => {} });
      window.Range.prototype.getClientRects = () => [];
      window.Range.prototype.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 });
      window.Element.prototype.getClientRects = () => [];
      window.Element.prototype.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 });
      window.HTMLCanvasElement.prototype.getContext = () => ({
        fillRect: () => {},
        getImageData: (sx, sy, sw, sh) => ({ width: sw || 96, height: sh || 64, data: new Uint8ClampedArray((sw || 96) * (sh || 64) * 4) }),
        createImageData: (w, h) => ({ width: w || 96, height: h || 64, data: new Uint8ClampedArray((w || 96) * (h || 64) * 4) }),
        putImageData: () => {},
        clearRect: () => {}
      });
      installExamplesFetch(window); // before the page's own fetch() for the Example menu
    }
  });

  const win = dom.window;

  // jsdom has no fetch, so C mode reaches Godbolt's captured output through this.

  installGodboltCache(win);
  await new Promise(r => setTimeout(r, 400));

  // --- 1. ASM Mode: circle_accel ---
  console.log('\n[1] Testing circle_accel in Assembly Mode...');
  win.rvsimTest.setLanguageMode('asm');
  await win.rvsimTest.loadExample('circle_accel');
  const mc1 = win.rvsimTest.assembleOnly();
  console.log(`  - Assembled items (code + data): ${mc1.length}`);
  if (mc1.length !== 138) throw new Error(`Expected 138 assembled items, got ${mc1.length}`);
  
  // Set Accel input
  const xSlider = win.document.getElementById('accelXSlider');
  if (xSlider) xSlider.value = 64;
  win.rvsimTest.updateAccelValues();

  for (let s = 0; s < 4000; s++) win.rvsimTest.executeOne();

  const term1 = win.document.getElementById('uartTerminal');
  const uart1 = term1 ? term1.textContent : '';
  console.log(`  - UART output: ${JSON.stringify(uart1)}`);
  if (!uart1.includes('Tilt in various directions to see the colour change')) {
    throw new Error(`ASM circle_accel missing UART greeting, got ${JSON.stringify(uart1)}`);
  }

  let circlePixels = 0;
  for (let i = 0; i < win.rvsimTest.oled.frontBuffer.length; i += 4) {
    if (win.rvsimTest.oled.frontBuffer[i] > 0 || win.rvsimTest.oled.frontBuffer[i+1] > 0 || win.rvsimTest.oled.frontBuffer[i+2] > 0) circlePixels++;
  }
  console.log(`  - Circle pixels rendered on OLED: ${circlePixels}`);
  if (circlePixels === 0) throw new Error('No pixels rendered for circle_accel');
  console.log('✅ circle_accel (ASM) fully verified!');

  // --- 2. ASM Mode: image_display_accel ---
  console.log('\n[2] Testing image_display_accel in Assembly Mode...');
  await win.rvsimTest.loadExample('image_display_accel');
  const mc2 = win.rvsimTest.assembleOnly();
  console.log(`  - Assembled items (code + data): ${mc2.length}`);
  if (mc2.length !== 183) throw new Error(`Expected 183 assembled items, got ${mc2.length}`);

  for (let s = 0; s < 75000; s++) win.rvsimTest.executeOne();

  let imgPixels = 0;
  for (let i = 0; i < win.rvsimTest.oled.frontBuffer.length; i += 4) {
    if (win.rvsimTest.oled.frontBuffer[i] > 0 || win.rvsimTest.oled.frontBuffer[i+1] > 0 || win.rvsimTest.oled.frontBuffer[i+2] > 0) imgPixels++;
  }
  console.log(`  - Image pixels rendered on OLED: ${imgPixels}`);
  if (imgPixels !== 6144) throw new Error(`Expected 6144 pixels, got ${imgPixels}`);
  console.log('✅ image_display_accel (ASM) fully verified!');

  // --- 3. C Mode: circle_accel_c ---
  console.log('\n[3] Testing circle_accel_c in C Mode...');
  win.rvsimTest.setLanguageMode('c');
  await win.rvsimTest.loadExample('circle_accel_c');
  const mc3 = await win.rvsimTest.assembleOnly();
  console.log(`  - Assembled items (code + data): ${mc3.length}`);
  if (mc3.length !== 299) throw new Error(`Expected 299 assembled items, got ${mc3.length}`);

  for (let s = 0; s < 60000; s++) win.rvsimTest.executeOne();

  const term3 = win.document.getElementById('uartTerminal');
  const uart3 = term3 ? term3.textContent : '';
  console.log(`  - UART output: ${JSON.stringify(uart3)}`);
  if (!uart3.includes('Tilt in various directions to see the colour change')) {
    throw new Error(`C circle_accel_c missing UART greeting, got ${JSON.stringify(uart3)}`);
  }

  // The program presents each frame, so what reaches the canvas has been
  // through a page exchange and its copy - a count alone would not notice if
  // double buffering swallowed the drawing.
  let circleCPixels = 0;
  for (let i = 0; i < win.rvsimTest.oled.frontBuffer.length; i += 4) {
    if (win.rvsimTest.oled.frontBuffer[i] > 0 || win.rvsimTest.oled.frontBuffer[i+1] > 0 || win.rvsimTest.oled.frontBuffer[i+2] > 0) circleCPixels++;
  }
  console.log(`  - Circle pixels presented on OLED: ${circleCPixels}`);
  if (circleCPixels !== 2533) throw new Error(`Expected 2533 pixels, got ${circleCPixels}`);
  console.log('✅ circle_accel_c (C) fully verified!');

  // --- 4. C Mode: image_display_c ---
  console.log('\n[4] Testing image_display_c in C Mode...');
  await win.rvsimTest.loadExample('image_display_c');
  const mc4 = await win.rvsimTest.assembleOnly();
  console.log(`  - Assembled items (code + data): ${mc4.length}`);
  if (mc4.length !== 658) throw new Error(`Expected 658 assembled items, got ${mc4.length}`);

  for (let s = 0; s < 200000; s++) win.rvsimTest.executeOne();

  let cImgPixels = 0;
  for (let i = 0; i < win.rvsimTest.oled.frontBuffer.length; i += 4) {
    if (win.rvsimTest.oled.frontBuffer[i] > 0 || win.rvsimTest.oled.frontBuffer[i+1] > 0 || win.rvsimTest.oled.frontBuffer[i+2] > 0) cImgPixels++;
  }
  console.log(`  - Image pixels rendered on OLED: ${cImgPixels}`);
  if (cImgPixels !== 6144) throw new Error(`Expected 6144 pixels, got ${cImgPixels}`);

  const term4 = win.document.getElementById('uartTerminal');
  const uart4 = term4 ? term4.textContent : '';
  console.log(`  - UART output: ${JSON.stringify(uart4)}`);
  if (!uart4.includes('Tilt X to observe the effect')) {
    throw new Error(`C image_display_c missing UART greeting, got ${JSON.stringify(uart4)}`);
  }
  console.log('✅ image_display_c (C) fully verified!');

  console.log('\n===========================================================');
  console.log('🎉 ALL 4 BAKED EXAMPLES FULLY VERIFIED WITH 100% SUCCESS!');
  console.log('===========================================================');
}

verifyAllBakedExamples().catch(err => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
