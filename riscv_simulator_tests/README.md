# RVEduSim: test suites

This directory contains the automated test suites, bundling tools, and generator utilities for the simulator page (**[src/](../src/)**) and **[riscv_simulator_specs.md](../riscv_simulator_specs.md)**.

---

## 📦 Prerequisites & Required Node Modules

To keep the repository clean and lightweight, `node_modules/` is **not** committed to Git. The dependencies needed to run the test suite or rebuild the bundle are:

### 1. Test Dependencies (Required for Running Tests)
- **`jsdom`** (`^24.0.0`): Headless DOM & HTML5 Canvas environment for executing browser scripts and testing CodeMirror 6 in Node.js.
- **`playwright-core`**: drives Chrome for `test_hdl_folder_browser.js`. It downloads no browser; it uses the installed Chrome.

```bash
# Install test dependencies
npm --prefix riscv_simulator_tests install
# or
cd riscv_simulator_tests && npm install
```

### 2. Rebuilding the CodeMirror bundle (optional)
`npm run build:cm6` at the repository root rebuilds `cm6_bundle.min.js` from `cm6_entry.js`, using `esbuild` and the `@codemirror/*` and `@lezer/highlight` versions pinned in the root `package.json` (`npm install` there first). The bundle is committed, so it need not be rebuilt for tests. Root dependencies are still required to bundle the TypeScript/Svelte application.

---

## 📋 Quick Test Commands

```bash
# 1. Install dependencies from the repository root
npm install
npm --prefix riscv_simulator_tests install
cd riscv_simulator_tests

# 2. Run the default suites sequentially
npm test
# or from the repo root:
npm --prefix riscv_simulator_tests test

# 3. Run one suite
npm run test:hdl          # or any other script in package.json
node test_hdl_mode.js
```

`npm test` runs 37 suites. Eight additional suites have separate commands for their
browser, native-tool or network prerequisites:

```bash
npm run test:native    # test_hdl_native.js: Rust and a native Icarus build (see desktop/README.md)
npm run test:folder    # test_hdl_folder_browser.js: Chrome and processor RTL
npm run test:state     # test_state_consistency.js: Chrome, Godbolt access and processor RTL
npm run test:offline-engines   # test_offline_engines.js: Chrome/Chromium
npm run test:rendering-browser # test_rendering_browser.js: Chrome/Chromium
npm run test:hdl-session-browser # first Step/waveform, input response, Pause/Reset and reload; Chrome/Chromium
npm run test:desktop   # test_desktop_app.js: a test-enabled app (npm run desktop:build:test), tauri-driver and WebDriver; opens a window
npm run test:verilator # test_verilator.js: native Icarus and Verilator builds, and a C++ compiler
```

Browser suites accept `CHROME_PATH` for a Chrome/Chromium executable; otherwise
`CHROME_CHANNEL` selects an installed Playwright channel.

What each checks is in §12 of the specs. Page integration suites build from `src/` in memory
(`page.js`), so there is no build to run first; `RVSIM_TEST_MINIFIED=1` tests the minified
build. The root `package.json` provides esbuild and Svelte for it (`npm install` there once).

Test pages explicitly request `testApi: true` from `tools/page.js`. Inspection and test
fixtures live under `window.rvsimTest`; production builds expose no simulator globals.
The API is an explicit list in `src/ts/testing/api.ts`, so adding an export to a module
does not change the test interface. The desktop suite requires `npm run desktop:build:test`;
normal desktop builds omit inspection.

The default suite includes `test_machine_host.js` (browser-free syscall input),
`test_multicycle_timing.js` (configured FP and integer costs through Step/Back), and
`test_application_boundaries.js` (startup, production API isolation, DOM lookup contracts
and CodeMirror undo/redo).

`npm test` also includes `test_fp_rounding.js` (all static rounding modes,
ties, subnormals, overflow and fused arithmetic) and `test_compile_races.js`
(superseded responses, edits, reset, language and settings changes).

`npm run test:offline-engines` is a separate real-browser check. It blocks
external requests, serves the app under a path prefix, and runs actual
Icarus/WASM simulation and Yosys synthesis using the public prebuilt core.
It needs Chrome/Chromium; `CHROME_PATH` can name its executable. No private
RTL is required. The Stack byte/word display and edit round trip are covered
by `test_memory_row_granularity_and_shortcuts.js`.

`npm test` includes `test_view_batching.js`: nested and throwing action
batches, post-render read/write ordering, deferred console output, Clear,
5,000-message retention and export, and memory-width cache invalidation.
Console models update immediately; callers needing its DOM before the next
frame can call `flushViews()`. Step/Back and other batched actions flush
before returning. Async work starts a new batch after each awaited boundary.

`npm run test:rendering-browser` checks actual Step/Back autoscroll, input
focus, byte/word and font changes, viewport resizing, mobile transitions,
and queued console output in Chrome/Chromium (`CHROME_PATH` is supported).

---

## 📂 Detailed File-by-File Documentation

### 1. `test_comprehensive_suite.js` — End-to-End System & Peripheral Integration Test
- **Purpose**: Validates full system integration across all layers of the simulator (CodeMirror 6 editor, assembler, CPU execution engine, stepping, Find & Replace, read-only memory protection, and simulated peripherals matching Nexys 4 / Nexys A7 boards with the reference RTL's MMIO map).
- **Test Scenarios & Assertions**:
  1. **Editor Proxy Facade**: Verifies bidirectional synchronization between `window.rvsimTest.editor.value`, `selectionStart`, `selectionEnd`, and CodeMirror 6's document state.
  2. **In-Line Tab Precision**: Verifies pressing `Tab` at a collapsed cursor inserts a literal `\t` without auto-indenting or shifting the line.
  3. **Breakpoint Gutter & Snapping**: Tests setting a breakpoint on non-instruction lines (comments/directives) and verifies automatic snapping to line 5 (`li x1, 10`).
  4. **Two-Pass Assembler**: Confirms assembly of the `basic` example produces valid machine code with 0 errors.
  5. **Stepping & State History**: Single steps forward (`F8`), verifies register updates (`x1 = 10`), checks `run.currentLine = 6`, and executes `stepBack()` (`Shift+F8`) to confirm previous state restoration (`x1 = 0, PC = 0x00400000`).
  6. **All Pre-Loaded Examples**: Assembles all 5 standard built-in programs (`basic`, `fib`, `fact`, `loop`, `circle_accel`) with zero syntax or translation errors.
  7. **In-Editor Find & Replace**: Tests search match counting (`1/3` matches for `ecall`), single replacement (`replaceCurrent()`), and replace-all (`replaceAll()`).
  8. **Peripheral MMIO**: Tests memory reads/writes for LEDs (`0xFFFF0060`), 7-Segment SVG display (`0xFFFF0080`), 3-Axis Accelerometer (`0xFFFF0040`), and Cycle counter (`0xFFFF00A0`).
  9. **Memory Protection**: Verifies Code segment (`0x00400000`) is strictly read-only while Data (`0x10010000`), Stack, and MMIO regions are editable.
- **Run Command**: `node riscv_simulator_tests/test_comprehensive_suite.js`

---

### 2. `test_baked_examples_full.js` — Heaviest Built-in Examples, End to End
- **Purpose**: Compiles, assembles and runs the four most demanding built-in examples — two in Assembly, two in C — to the point where their output is visible on the peripherals.
- **Test Scenarios & Assertions**:
  - Tests `circle_accel` (ASM) and `circle_accel_c` (C): verifies pixel writes on 96x64 OLED display and UART terminal output (`"Tilt in various directions to see the colour change\r\n"`).
  - Tests `image_display_accel` (ASM) and `image_display_c` (C): verifies Mode 5 auto-advance rendering of 6,144 pixels and UART telemetry (`"Tilt X to observe the effect\r\n"`).
- **Run Command**: `node riscv_simulator_tests/test_baked_examples_full.js`

---

### 3. `test_c_godbolt_simulation.js` — Godbolt Compiler Explorer C Compilation Pipeline
- **Purpose**: Verifies online Godbolt REST API compilation, CRT0 startup shim injection, bidirectional source-to-assembly line mapping, C breakpoints, and C variable inspection across standard C examples (`dip_led_c`, `fibonacci_c`, `hello_world_c`, `hello_jal_c`, `circle_accel_c`, `image_display_c`).
- **Run Command**: `node riscv_simulator_tests/test_c_godbolt_simulation.js`

---

### 4. `test_new_c_simulation.js` — Advanced C Simulation & Peripheral Integration Test
- **Purpose**: Tests simulation of the complex C examples (`Circle_delay_accel.c`, `ImageDisplay_autoadvance_accel.c`), against both live Godbolt output and a response injected by the harness, verifying midpoint circle drawing, OLED Mode 5 auto-advance row-major rendering, accelerometer sensor polling, and 7-segment display output.
- **Run Command**: `node riscv_simulator_tests/test_new_c_simulation.js`

---

### 5. `test_statement_stepping.js` — Statement-Level Stepping & Step Back Test
- **Purpose**: Verifies **Statement Stepping (Fast Mode)** in both C and Assembly modes.
- **Test Scenarios & Assertions**:
  - Asserts that stepping forward (`F8`) advances through all machine instructions belonging to the active C statement or multi-instruction pseudo-op in a single discrete step.
  - Asserts that stepping back (`Shift+F8`) restores all CPU registers, memory, and highlighted source lines in a single step.
- **Run Command**: `node riscv_simulator_tests/test_statement_stepping.js`

---

### 6. `test_sim_max_instructions_setting.js` — Simulation Batch Limit & Settings Sync Test
- **Purpose**: Verifies the **Max Instructions / Batch (UI Cycle)** configuration in the Simulator Settings tab.
- **Test Scenarios & Assertions**:
  - Confirms default value of `100,000` (`#simMaxInstrPerCycle`).
  - Tests modal synchronization when opening settings, applying custom values (e.g. `50,000`), and resetting defaults.
  - Verifies runtime execution throttling with custom batch chunk sizes.
- **Run Command**: `node riscv_simulator_tests/test_sim_max_instructions_setting.js`

---

### 7. `test_disassembly_labels_and_warnings.js` — Disassembly Labels & Linker Notice Test
- **Purpose**: Verifies disassembly formatting, label header rows (`.disasm-label-row`), jump/branch target annotations (`.disasm-target-label`), and the FPGA Hardware Memory Notice in the Linker settings tab.
- **Run Command**: `node riscv_simulator_tests/test_disassembly_labels_and_warnings.js`

---

### 8. `test_reset_and_image_display.js` — Reset Override & OLED Mode 5 Rendering Test
- **Purpose**: Tests that pressing Reset halts any running infinite loop simulation and returns cleanly to ready state. Validates pixel-for-pixel accuracy of OLED Mode 5 auto-advance rendering between C and Assembly implementations.
- **Run Command**: `node riscv_simulator_tests/test_reset_and_image_display.js`

---

### 9. `test_tab_and_autocomplete.js` — Tab Key & IntelliSense Autocomplete Test
- **Purpose**: Focuses on CodeMirror 6 keyboard event handling, custom Tab indentation rules, operand-locked autocomplete documentation, and dynamic parameter signature highlighting.
- **Run Command**: `node riscv_simulator_tests/test_tab_and_autocomplete.js`

---

### 10. `test_breakpoint_highlight_and_snap.js` — Breakpoint Snapping & Line Number Highlight Test
- **Purpose**: Verifies that setting breakpoints on non-instruction lines (comments, directives, labels) snaps to the next executable instruction, and verifies visual gutter styling (line number highlight alone without line background tint).
- **Run Command**: `node riscv_simulator_tests/test_breakpoint_highlight_and_snap.js`

---

### 11. `test_jsdom.js` — DOM Lifecycle, Stepping & UI Simulation Test
- **Purpose**: Simulates a complete headless browser session using JSDOM to test DOM structure, editor rendering, stepping, breakpoints, and example loading.
- **Run Command**: `node riscv_simulator_tests/test_jsdom.js`

---

### 12. `test_all_instructions_v2.js` — Full RV32GC Instruction Set Assembler Coverage
- **Purpose**: Verifies that the assembler correctly translates all 90+ supported instructions and pseudo-ops across RV32I, RV32M, RV32A, RV32F, RV32D, and RV32C extensions without syntax errors.
- **Run Command**: `node riscv_simulator_tests/test_all_instructions_v2.js`

---

### 13. `test_execution_programs.js` — Algorithmic Simulation Execution Test
- **Purpose**: Validates multi-step CPU execution, branch resolution, arithmetic correctness, and register state across Factorial ($5! = 120$) and Fibonacci ($F_9 = 34, F_{10} = 55$).
- **Run Command**: `node riscv_simulator_tests/test_execution_programs.js`

---

### 14. `test_mobile_keyboard_focus.js` — Mobile On-Screen Keyboard Focus Preservation
- **Purpose**: Regression test for the mobile UART console keyboard issue. When the on-screen soft keyboard opens/closes on Android it fires a `window` `resize` (the visual viewport shrinks). This test verifies that while a form field (UART input, memory box, find/replace) is focused:
  - A `resize` event does **not** relayout the panel stack (the guarded resize handler returns early), so the focused input keeps focus and the keyboard stays open.
  - If `applyPanelDock()` *does* run for any other reason, it captures the active form field + caret position before moving panels and restores both afterwards.
  - Resizing with a non-form focus (e.g. a `<button>`) still performs the normal panel relayout.
- **Run Command**: `node riscv_simulator_tests/test_mobile_keyboard_focus.js`

---

### 15. `test_disassembly_machine_code.js` — Disassembly Machine-Code Byte/Word & Binary Rendering
- **Purpose**: Regression test for the Disassembly **Machine-code** column:
  - **Word mode** renders one whole 8-digit little-endian hex word per 4-byte chunk; **Byte mode** renders separate space-separated hex bytes in memory order.
  - **Binary mode** groups the 8 digits of each byte together and separates bytes with **spaces in Byte mode** and **underscores in Word mode** (so a byte's digits are never split across rows).
  - The toolbar **`LSB to the left` / `LSB to the right`** hint updates with the active mode.
  - The `Byte`/`Word` toggle buttons stay in sync, and bytes remain unbroken across lines.
- **Run Command**: `node riscv_simulator_tests/test_disassembly_machine_code.js`

---

### 16. `test_instruction_semantics.js` — Instruction Execution Semantics
- **Purpose**: For every instruction, run it and check the answer. `test_all_instructions_v2.js` only proves a long program assembles without errors; this one proves the result is right, which exercises **encoder → machine code → decoder → execution** end to end. The encoder and the interpreter are separate code paths, so a mistake in either shows up as a wrong number.
- **Covers**: all of RV32I (register-register, register-immediate, the upper-immediate pair, every load and store width with its sign- or zero-extension, all six branches, `jal`/`jalr`/`call`/`ret`), the M extension including division by zero and the sign of `rem`, `x0` semantics, and the pseudo-instructions.
- **Expected values are worked out from the RISC-V spec**, not read off the simulator — a check that agrees with the implementation by construction tests nothing.
- **Boundary coverage**: equal operands, zero, signed/unsigned extremes and sign extension distinguish comparison, shift, load and pseudo-instruction semantics. Seeded encoder and execution faults verify that these cases detect incorrect results.
- **Run Command**: `npm run test:semantics`

---

### 17. `test_hdl_mode.js` — HDL Simulation Mode, End to End
- **Purpose**: Exercises the HDL engine with real external tooling. It loads the page, assembles through the normal assembler, asks the page for the artefacts it would hand to Icarus (the generated testbench, the memory images, the stimulus files), then runs the **real** Icarus/WASM pipeline over the unmodified `RV/*.v` sources.
- **Covers**: settings layout, engine toggle, register-file discovery (including after the module, instance and array are all renamed), synthesis lint, post-synthesis plumbing, compiler-setting invalidation, the program-independent testbench, the memory depths an example declares (a program too big for the loaded Wrapper is refused rather than half-loaded, and the Wrapper shipped with the prebuilt processor is sized to fit while an uploaded one is left alone), MMIO timing in both directions, breakpoints and Resume, `UART_RX_valid` behaviour, and Statement Stepping through the recording.
- **Requires**: a processor's RTL, from the folder `RVSIM_CORE_DIR` names (see `core_dir.js`); without one the suite skips.
- **Run Command**: `npm run test:hdl`

---

### 18. `test_panel_grid.js` sections [16]–[18] — Intra-panel Column-Resize Separators & Column Sizing
- **Purpose**: Regression coverage for the per-column `.col-resizer` separators and the `PANEL_COLS`/`applyPanelColLayout()` sizing model (also part of the 2×2 grid suite):
  - **[16]** All three panels freeze their header row (`position: sticky`), Disassembly's is a real `<thead>`, Memory's columns read `Addr` / `Content (Hex)` / `Content (DEC)` (the third column reads `Content (ASCII)` in Byte mode instead — see test 19 — the default view mode is Word, so this check is against `Content (DEC)`), and `.col-resizer` separators exist for **Registers** (3: `#`, `Name`, `Content (Hex)`), **Memory** (2: `Addr`, `Content (Hex)`, in the `.mem-col-header` bar), and **Disassembly** (3: `Addr`, `Machine code`, `Native instruction`) but **not** for **Peripherals** (deliberately untouched).
  - **[17]** Both tables carry a 4-`<col>` `<colgroup>` and every column gets an explicit px width; `Addr`/`Machine code` sit at their content-sized widths. With the panel body's `clientWidth` stubbed to a real value, widening the panel **does not stretch** `Addr`/`Machine code` while `Native`+`Source` absorb the surplus **equally**; a too-narrow panel holds the natural widths and scrolls via the table's `min-width` instead of crushing a column. Guards the `width: 1%` regression that collapsed the last two columns while ballooning the first two.
  - **[18]** Dragging a separator resizes only that column while the columns to its right keep their widths (spreadsheet behaviour) and the table's `min-width` grows with it; the first move pins the whole row; a click without dragging pins nothing; double-click clears every pinned width for the panel. Also covers Memory's `--mem-*-w` custom properties staying in sync between the data rows and the header bar (shared `min-width` so they scroll together) and the `Content (Hex)` column being clamped to its floor rather than draggable back over the hex data.
- **Run Command**: `node riscv_simulator_tests/test_panel_grid.js`

---

### 19. `test_mmio_editability_and_content_column.js` — MMIO Read-Only Enforcement & the Content Column
- **Purpose**: Checks read-only MMIO enforcement in program writes and memory edits, the deliberate `UART_RX` edit exception for injecting input, immediate peripheral display updates without visiting the Peripherals tab, and Byte/Word content columns with signed/unsigned display controls.
- **Covers**: Peripherals DOM existing right after boot with no tab visit; a WO write (LED) sticking and showing on the DOM immediately; RO writes (DIP, PB) being no-ops; `MMIO_REGISTERS`/`isMMIOReadOnlyAddr()`/`mmioRegisterAt()` classifying every register correctly, `UART_RX` included; read-only MMIO byte cells rendering non-`contenteditable`; the Content column's label and sign-toggle visibility tracking Byte/Word mode; an MMIO register's name/access rendering as a label above its cell instead of after the row with its address; the sign toggle changing the rendered value in both the Memory and Registers panels.
- **Run Command**: `npm run test:mmio`

---

### 20. `test_memory_row_granularity_and_shortcuts.js` — Memory Rows, Labels & Keyboard Shortcuts
- **Purpose**: Checks one 32-bit word per memory row in Byte and Word mode, including Stack; trailing colons on labels; J/K/L push-button controls; and X/Y/Z/T plus comma/period for accelerometer and temperature adjustments. Arrow keys retain their Step/Back behavior.
- **Covers**: address rows stepping by exactly 4 bytes (not 8) in Code, and decreasing by 4 bytes in Stack; exactly one `.word-cell` / `.mem-row-bytes` group per row; a code label and an MMIO register label both rendering with a trailing `:`; J, K and L pressing BTNL, BTNC and BTNR while held, and the arrow keys pressing none; holding X (or T) and pressing `,`/`.` changing `accel.x`/`accel.temp` by ±5 without stepping, and releasing the letter ending it; the axis shortcut clamping at the slider's max; `→` stepping and `←` stepping back.
- **Run Command**: `npm run test:memory-rows`

---

### 21. `test_m_extension.js` — RV32M, Three Ways
- **Purpose**: `MCycle.v` against the JS engine, and both against a reference computed here with BigInt. A generated straight-line program runs all eight M instructions over six awkward operand pairs — mixed signs, `-2**31 / -1`, a product that needs the full 64 bits, division by zero — storing every result to its own word of data memory. The three sets of stored words are then compared. Agreement between the two engines is what the processor must preserve; the BigInt reference is there so that both agreeing on something wrong still fails.
- **Covers**: the M encodings coming out of the assembler; the program fitting the Wrapper's 128-word IROM (silent truncation of the IROM image is what a too-long program looks like from the hardware side, so it fails on the length instead); all 48 results on the JS engine, on `RV/*.v` through the real Icarus/WASM pipeline, and against the reference; the stall — no PC executed twice in a row, one write-back per M instruction rather than one per cycle, and a signed multiply taking 65 cycles; and section [5], `examples/hdl/RV_reference.v`, which is generated from those same sources and so goes stale silently if `RV/` changes and nobody reruns `examples/hdl/build_reference_core.sh` — it is checked for its stripped names, for `RegBank` surviving the flattening (`dut.RV1.RegFile1.RegBank`), and for running the same program to the same results.
- **Note**: register writes are found by shadow-comparing the array, so a write of the value already in the register is invisible. The write count is compared against the results that actually change `x3`, not against all of them.
- **Requires**: a processor's RTL, as `test_hdl_mode.js` does, and the vendored engine.
- **Run Command**: `npm run test:m`

---

## 🛠️ The CodeMirror bundle

### `cm6_bundle.min.js` & `cm6_entry.js`
- **`cm6_entry.js`**: Source entrypoint that imports CodeMirror 6 and Lezer modules and attaches them to `window.CM6`.
- **`cm6_bundle.min.js`**: Minified single-file IIFE bundle, built by `npm run build:cm6` at the repository root from the CodeMirror versions pinned in the root `package.json` (the same pins the page's type check uses). Contains zero external dependencies and runs 100% offline.


---

## 🌐 examples/ and the Godbolt cache

Every example but `dip_led` / `dip_led_c` lives outside the page entirely, in
[`../examples/`](../examples/) (`asm/*.asm`, `c/*.c`) — the page `fetch()`es one when it is
selected. The **menu itself** is data too: `index.txt` holds one markdown-style table
(`| key | lang | label | file | irom | dmem | description |`), fetched and parsed at page load
into the dropdown, the file each key maps to, and the two memory depths that key needs —
which set the Linker segment sizes when the example is selected. The `.txt` extension lets
static site generators serve the table verbatim. jsdom has no built-in `fetch`, so two
shims supply example files and cached compiler responses:

- **`examples_fetch.js`**: `installExamplesFetch(win)` patches `window.fetch` to serve
  `examples/asm/*`, `examples/c/*`, `examples/hdl/*` and `examples/index.txt` from disk, so
  `win.loadExample(name)` and the menu itself work under test exactly as they would over
  `http://`.

  **Install inside `beforeParse`.** Startup requests `examples/index.txt` while jsdom
  executes the page script, before `new JSDOM()` returns. Installing the shim first
  lets that initial request populate the complete menu. The two built-in examples,
  `dip_led` and `dip_led_c`, require no source fetch.
- **`godbolt_cache.json` / `godbolt_cache_dip_led.json` / `godbolt_cache.js`**: Cached
  compiler responses for the C examples let tests run without Godbolt access.
  `godbolt_cache.js` merges both JSON files into one lookup table.
  `installGodboltCache(win)` supplies `window.__mockGodboltResponse`, matching the incoming
  source against `examples/c/*.c` read from disk. Entries are keyed by **filename**.
  **After editing a C example, refresh its entry**, or its suite runs against stale
  assembly: POST `examples/c/<file>.c` to
  `https://godbolt.org/api/compiler/rv32-cclang2010/compile` and store the response under
  that filename — in `godbolt_cache.json`, or in `godbolt_cache_dip_led.json` if the file is
  `DIP_to_LED.c`. This is *only* for compiling a C example, not for loading its source —
  `dip_led_c` still needs an entry despite being baked, since baking only skips the fetch,
  not Godbolt.

Both `async` — `loadExample()` fetches, and C-mode `assembleOnly()` calls Godbolt (or
the mock) — so every call to either for a non-baked example, or in C mode, needs
`await`.
