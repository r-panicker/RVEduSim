<div align="center">

<img src="docs/icon.svg" alt="" width="88">

# RVEduSim

**A RISC-V simulator for learning computer architecture, from assembly down to your own Verilog processor.**
Write RISC-V assembly or C, watch it run on a single-cycle, multi-cycle or pipelined model, then run the same program on your own Verilog processor, with simulated peripherals matching Nexys 4 / Nexys A7 boards.
Runs in the browser with nothing to install, or as a desktop app on Windows, macOS (Apple silicon) and Linux with fast native Verilog simulation.

[![Pages](https://github.com/NUS-CG3207/RVEduSim/actions/workflows/pages.yml/badge.svg)](https://github.com/NUS-CG3207/RVEduSim/actions/workflows/pages.yml)
[![Desktop app](https://github.com/NUS-CG3207/RVEduSim/actions/workflows/desktop.yml/badge.svg)](https://github.com/NUS-CG3207/RVEduSim/actions/workflows/desktop.yml)
[![Latest release](https://img.shields.io/github/v/release/NUS-CG3207/RVEduSim)](https://github.com/NUS-CG3207/RVEduSim/releases)

**[Open in the browser](https://nus-cg3207.github.io/RVEduSim/)** · [Download the desktop app](https://github.com/NUS-CG3207/RVEduSim/releases/latest) · [User guide](riscv_simulator.md) · [Specification](riscv_simulator_specs.md)

<img src="docs/images/pipeline.png" alt="The 5-stage pipeline stepping through a program, with its datapath drawn below the editor: each stage's instruction, the instruction fields, and forwarding paths highlighted" width="900">

</div>

## Why RVEduSim

| Feature | What you can explore |
|---|---|
| **One program, two engines** | Run integer, multiply/divide, atomic and floating-point code in the functional model (RV32I/M/A/F/D), or use your own Verilog processor. Both share breakpoints, stepping and peripherals; HDL instruction support depends on your design. |
| **Detailed editor help** | Syntax highlighting, autocomplete, operand hints while typing, and hover explanations for instructions, registers, directives and symbols. Tooltips throughout the interface explain controls and settings. |
| **See inside the processor** | Single-cycle, multi-cycle and 5-stage pipelined models, with an animated datapath, a pipeline timeline, hazard and forwarding detail, and configurable branch prediction. |
| **Step forward and back** | Both C and assembly support instruction stepping (one machine instruction) and statement stepping (one C statement or a complete assembly statement, including a pseudo-instruction's expansion). Step back restores registers, memory and peripherals. The pipeline also supports clock-cycle stepping. |
| **Inspect program state** | Edit registers and memory, follow source-linked disassembly, and inspect the stack and C local variables. |
| **Test your Verilog** | Simulate your processor with Icarus Verilog, see every signal in the waveform viewer, check the netlist Yosys synthesises from it, and cross-check it against the JavaScript model to find the first instruction where they disagree. |
| **Interactive peripherals** | LEDs, switches, buttons, 7-segment display, UART and accelerometer matching Nexys 4 / Nexys A7 boards, plus a Pmod OLED display. |
| **Ready for Vivado** | Export `.mem` images and the generated testbench, so the program and inputs you simulated go straight onto the FPGA. |

Start with the included assembly and C examples, or add example libraries from GitHub and local folders through **Example sources…**. Panels can be shown, hidden and rearranged; settings and layout are remembered between visits.

Run at maximum speed or use real-time pacing at a chosen clock frequency.

<img src="docs/images/hdl-waveform.png" alt="A Verilog processor running the DIP-to-LED program: the switches and LEDs in the Peripherals panel, and the processor's signals in the waveform viewer" width="900">

## Get it

### Desktop app
Download the installer for your OS from [Releases](https://github.com/NUS-CG3207/RVEduSim/releases). The builds are not signed by a verified publisher yet, so the first launch needs an extra step.

#### Windows

1. Right-click the downloaded installer and choose **Properties → General**. Under **Security**, select **Unblock**, then **Apply → OK**. If there is no Unblock option, this step is not needed.
2. Run the installer. If SmartScreen appears, choose **More info → Run anyway**.

Antivirus software may also flag an unsigned or unfamiliar executable. RVEduSim's code and [installer build workflow](.github/workflows/desktop.yml) are available in this repository for review.

#### macOS (Apple silicon)

Open the `.dmg` and drag **RVEduSim** to **Applications**. Then open Terminal and run:

```bash
xattr -dr com.apple.quarantine /Applications/RVEduSim.app
open /Applications/RVEduSim.app
```

The first command removes the download quarantine attribute from this app. If it reports a permission error, run that command again with `sudo`.

#### Linux

On Ubuntu 24.04 or later, install the `.deb` from the folder where you downloaded it. This also installs `g++` for Verilator:

```bash
sudo apt install ./RVEduSim_*_amd64.deb
```

For other Linux distributions, make the AppImage executable and run it:

```bash
chmod +x RVEduSim_*.AppImage
./RVEduSim_*.AppImage
```

Verilator compiles your design to C++, so it needs a C++ compiler: `g++` on Linux, the Xcode command line tools on macOS. Where there is none, the app downloads one (Zig) the first time.

### Browser
Nothing to install: **https://nus-cg3207.github.io/RVEduSim/** always runs the latest code on `main`. To run a copy yourself, build the page from `src/` (Node.js 20 or later) and serve `dist/`:

```bash
npm install && npm run build
python3 -m http.server 8000 -d dist     # then open http://localhost:8000/
```

Opened straight from disk, only the built-in example works: browsers block the files the other examples and the Verilog engines load over `file://`.

### Browser or desktop?
Both run the same simulator. Your Verilog is compiled and simulated on your own computer; it is never uploaded. C compilation sends your C source to [Godbolt Compiler Explorer](https://godbolt.org/) and needs an internet connection.

The desktop app runs the Verilog tools natively instead of as WebAssembly:

| | Browser | Desktop |
|---|---|---|
| Install | none | installer |
| Icarus Verilog | WebAssembly | native, faster |
| Verilator | no | yes, for faster simulation of long runs |

Simulation speed depends on the processor design, computer and trace settings. The functional JavaScript engine is available in both versions.

## Simulate your own processor

HDL mode needs a `Wrapper` module and an `RV` processor module (normally in `Wrapper.v` and `RV.v`), plus any submodules they instantiate. The [CG3207 templates](https://github.com/NUS-CG3207/nus-cg3207.github.io/tree/main/docs/code_templates/Asst_02) provide compatible interfaces. Keep the Wrapper's ports, trace signals and memory initialization compatible with the [HDL interface requirements](riscv_simulator.md#interfaces); the processor's internal architecture, submodules and file organization are flexible.

With architectural tracing enabled, the HDL Registers view needs a 32-entry array of 32-bit integer registers. The simulator looks for it in `RV` and its direct submodules. You can also enter its hierarchical path under Settings → Simulation → Register file. Without a valid path, simulation continues without the architectural register view.

## For CG3207

RVEduSim was written for [CG3207](https://nus-cg3207.github.io/), the computer architecture course at the National University of Singapore. The course site has a [RISC-V ISA tutorial](https://nus-cg3207.github.io/rv_resources/isa_tutorial/getting-started/), the [processor memory map](https://nus-cg3207.github.io/rv_resources/rv_memmap/), and [details of the peripherals](https://nus-cg3207.github.io/rv_resources/peripherals/).

## Build from source

The page is built from `src/` by `npm run build` (see *Browser* above). The desktop app is in `desktop/`, a Tauri app with its native parts in Rust, and [desktop/README.md](desktop/README.md) explains how to build Icarus Verilog and Verilator for it, run it and package installers:

```bash
npm install
bash desktop/scripts/build-iverilog.sh desktop/iverilog/linux-x64
bash desktop/scripts/build-verilator.sh desktop/verilator/linux-x64
npm run desktop:build && desktop/target/release/rvedusim
```

### Tests

```bash
npm install
npm --prefix riscv_simulator_tests install
npm --prefix riscv_simulator_tests test
```

`npm run typecheck` checks TypeScript modules and Svelte components.
`npm run check:architecture` verifies application dependency boundaries and production/test separation.

Each suite can be run on its own. Most load the application in jsdom; separate suites cover pure machine logic, Chrome and the desktop app. The suites that need a processor's RTL skip themselves unless `RVSIM_CORE_DIR` names a folder holding `RV.v`, its modules and `Wrapper.v` (see `core_dir.js`). The native engine, Verilator and app suites run on the prebuilt core in `examples/hdl/` without one; they need the desktop app's builds. See [the test guide](riscv_simulator_tests/README.md) for individual commands and prerequisites.

## Acknowledgements

- **Teaching reference and inspiration:** Sarah L. Harris and David Money Harris, *Digital Design and Computer Architecture: RISC-V Edition*. RVEduSim draws inspiration from the book’s architectural ideas, terminology and visual style. Its microarchitecture differs from the designs presented in the book, and its diagrams were independently drawn.
- **Interface:** [Svelte](https://svelte.dev/) and [TypeScript](https://www.typescriptlang.org/), with [CodeMirror 6](https://codemirror.net/) and [Lezer](https://lezer.codemirror.net/) for the code editor and syntax parsing.
- **Desktop app:** [Tauri](https://tauri.app/) and [Rust](https://www.rust-lang.org/). [Zig](https://ziglang.org/) supplies a C++ compiler when no system compiler is installed.
- **C compilation:** [Godbolt Compiler Explorer](https://godbolt.org/).
- **HDL simulation:** [Icarus Verilog](https://github.com/steveicarus/iverilog), with [Verisim](https://github.com/senolgulgonul/verisim) by [Senol Gulgonul](https://github.com/senolgulgonul) for the browser build, and [Verilator](https://www.veripool.org/verilator/) for native desktop simulation.
- **Synthesis and post-synthesis checks:** [Yosys](https://github.com/YosysHQ/yosys) and its [YoWASP](https://github.com/YoWASP/yosys) WebAssembly build.
- **System calls:** [RARS](https://github.com/TheThirdOne/rars) for the `ecall` service conventions.

## Licence

RVEduSim's original source code, examples, documentation and diagrams are licensed under [Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)](LICENSE). Third-party components listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) retain their own licences.

Not a condition of the license, but if you find this code useful, an email to rajesh.panicker &lt;at&gt; u.nus.edu briefly mentioning its use would be appreciated.
