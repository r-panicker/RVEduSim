<div align="center">

<img src="docs/icon.svg" alt="" width="88">

# RVEduSim

**A RISC-V simulator for learning computer architecture, from assembly down to your own Verilog processor.**
Write RV32I(M) assembly or C, watch it run on a single-cycle, multi-cycle or pipelined model, then run the same program on your own Verilog processor, with simulated peripherals matching Nexys 4 / Nexys A7 boards.
Runs in the browser with nothing to install, or as a desktop app on Windows, macOS (Apple silicon) and Linux with fast native Verilog simulation.

[![Pages](https://github.com/r-panicker/RVEduSim/actions/workflows/pages.yml/badge.svg)](https://github.com/r-panicker/RVEduSim/actions/workflows/pages.yml)
[![Desktop app](https://github.com/r-panicker/RVEduSim/actions/workflows/desktop.yml/badge.svg)](https://github.com/r-panicker/RVEduSim/actions/workflows/desktop.yml)
[![Latest release](https://img.shields.io/github/v/release/r-panicker/RVEduSim)](https://github.com/r-panicker/RVEduSim/releases)

**[Open in the browser](https://r-panicker.github.io/RVEduSim/)** · [Download the desktop app](https://github.com/r-panicker/RVEduSim/releases/latest) · [User guide](riscv_simulator.md) · [Specification](riscv_simulator_specs.md)

<img src="docs/images/pipeline.png" alt="The 5-stage pipeline stepping through a program, with its datapath drawn below the editor: each stage's instruction, the instruction fields, and forwarding paths highlighted" width="900">

</div>

## Why RVEduSim

| | |
|---|---|
| **One program, two engines** | Run a program on a fast JavaScript model of the processor, or on your own Verilog design, with the same breakpoints, stepping and peripherals. |
| **See inside the processor** | Single-cycle, multi-cycle and 5-stage pipelined models, with an animated datapath, a pipeline timeline, hazard and forwarding detail, and configurable branch prediction. |
| **Step forward and back** | By instruction, by C statement or pseudo-instruction, or by clock cycle in the pipeline. Stepping back restores registers, memory and peripherals. |
| **Test your Verilog** | Simulate your processor with Icarus Verilog, see every signal in the waveform viewer, check the netlist Yosys synthesises from it, and cross-check it against the JavaScript model to find the first instruction where they disagree. |
| **Interactive peripherals** | LEDs, switches, buttons, 7-segment display, UART and accelerometer matching Nexys 4 / Nexys A7 boards, plus a Pmod OLED display. |
| **Ready for Vivado** | Export `.mem` images and the generated testbench, so the program and inputs you simulated go straight onto the FPGA. |

The MMIO map is defined by the simulator and reference processor/peripheral RTL. An FPGA board does not impose a CPU address map; a hardware design's address decoding and its software must agree.

<img src="docs/images/hdl-waveform.png" alt="A Verilog processor running the DIP-to-LED program: the switches and LEDs in the Peripherals panel, and the processor's signals in the waveform viewer" width="900">

## Get it

### Desktop app
Download the installer for your OS from [Releases](https://github.com/r-panicker/RVEduSim/releases):

| OS | File |
|---|---|
| Windows | `RVEduSim_<version>_x64-setup.exe` |
| macOS (Apple silicon) | `RVEduSim_<version>_aarch64.dmg` |
| Ubuntu 24.04 or later | `RVEduSim_<version>_amd64.deb` |
| Other Linux | `RVEduSim_<version>_amd64.AppImage` |

The builds are not code-signed yet, so the first launch needs one extra step:

| OS | First launch |
|---|---|
| Windows | On the SmartScreen warning, click **More info → Run anyway**. |
| macOS | Open the `.dmg` and drag RVEduSim to Applications. Open it once and dismiss the warning, then go to **System Settings → Privacy & Security** and click **Open Anyway**. |
| Ubuntu | `sudo apt install ./RVEduSim_*_amd64.deb`, which also installs `g++` for Verilator. |
| Other Linux | `chmod +x RVEduSim_*.AppImage`, then run it. |

Verilator compiles your design to C++, so it needs a C++ compiler: `g++` on Linux, the Xcode command line tools on macOS. Where there is none, the app downloads one (Zig) the first time.

### Browser
Nothing to install: **https://r-panicker.github.io/RVEduSim/** always runs the latest code on `main`. To run a copy yourself, build the page from `src/` (Node.js 20 or later) and serve `dist/`:

```bash
npm install && npm run build
python3 -m http.server 8000 -d dist     # then open http://localhost:8000/
```

Opened straight from disk, only the built-in example works: browsers block the files the other examples and the Verilog engines load over `file://`.

### Browser or desktop?
Both run the same simulator. The desktop app runs the Verilog tools natively instead of as WebAssembly, which matters once your processor runs real programs:

| | Browser | Desktop |
|---|---|---|
| Install | none | installer |
| Icarus Verilog | WebAssembly | native, faster |
| Verilator | no | yes: compiles your design and simulates it 20 to 100 times faster than Icarus |
| Speed of a long run | about 8,000 cycles a second | hundreds of thousands to millions a second with Verilator |

## For CG3207

RVEduSim was written for [CG3207](https://nus-cg3207.github.io/), the computer architecture course at the National University of Singapore. The course site documents the [peripherals and their reference RTL interfaces](https://nus-cg3207.github.io/rv_resources/peripherals/) and the [Verilog templates](https://github.com/NUS-CG3207/nus-cg3207.github.io/tree/main/docs/code_templates/Asst_02) that HDL mode expects: a Wrapper module that connects the processor to the peripherals, and the processor's own modules.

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

MIT, for everything in this repository except the third-party components listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), which keep their own licences.
