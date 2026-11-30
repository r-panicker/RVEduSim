# RVEduSim User Guide

<p align="center">
  <a href="https://r-panicker.github.io/RVEduSim/" target="_blank" rel="noopener">
    <img alt="Start the Simulator" src="https://img.shields.io/badge/▶%20Start%20the%20Simulator-2ea44f?style=for-the-badge">
  </a>
</p>

A RISC-V simulator that runs in the browser with nothing to install, or as a
[desktop app](#6-the-desktop-app) with faster Verilog simulation.

- **Assembly or C.** RV32I(M) assembly is assembled in the browser. C is compiled with
  GCC or Clang through Godbolt Compiler Explorer.
- **Two simulation engines.** Programs run either on a fast functional model written in
  JavaScript, or on your own Verilog processor, simulated with Icarus Verilog. Breakpoints,
  stepping and the simulated peripherals behave the same with both.
- **Microarchitecture models** (JavaScript engine): single-cycle, multi-cycle with
  user-configurable cycle counts for each instruction type, and a 5-stage pipeline. The
  single-cycle and pipelined models have an animated datapath diagram, and the pipeline also
  has a timeline view. Each part of the hazard unit can be switched off individually, and
  configurable branch prediction can be enabled. Cycle count and CPI are reported for each
  run.
- **Step forward and back** by one machine instruction, by one statement (a C statement or
  an assembly pseudo-instruction such as `li`), or by one clock cycle on the pipeline.
  Stepping back restores registers, memory and peripherals.
- **Maximum speed or real time**, at a clock frequency set through a clock divider.
- **RTL and post-synthesis simulation.** Your Verilog can be simulated as written, and also
  as the gate-level netlist that Yosys synthesises from it. Sources are also checked for
  code that would behave differently after synthesis.
- **Cross-checking** of your processor against the JavaScript model, reporting the first
  point at which they disagree.
- **Waveform viewer** (Verilog simulation only) for every signal in your design, kept in step
  with the rest of the simulator.
- **Simulated peripherals matching Digilent Nexys 4 / Nexys 4 DDR / Nexys A7 boards:**
  LEDs, switches, push buttons, 7-segment display, UART and accelerometer, plus a Pmod OLED
  display. Register interfaces and UART receive timing follow the reference peripheral RTL.
- **Export** of `.mem` memory images for Vivado, and of the generated Verilog testbench and
  the VCD waveform.

The MMIO register map is a convention of the simulator and reference processor/peripheral
RTL.

Most of these features, and the options that control them, are in **Settings**. Settings
and the page layout are remembered between visits, in the desktop app too. Execution state,
recordings and checkpoints are cleared when the page reopens or the simulation settings or
engine change. **Reset All** in
Settings returns all of them to the defaults.

## 1. Writing and debugging programs

- **PC** in the status bar is the address of the *next* instruction. **Cycles** is computed
  by the selected microarchitecture model in JavaScript mode, and counts clock edges in HDL
  mode. The multi-cycle and pipelined models also report **CPI**, and the pipeline reports
  branch mispredictions when prediction is enabled.
- Each example program sets the code and data segment sizes (Settings → Linker) from
  the values in its header. A program that stops part-way through has usually exceeded the
  code segment, which is most common at `-O0`; the status bar reports the overflow after
  assembling. Increase the Linker size, and for hardware the matching
  `IROM_DEPTH_BITS`/`DMEM_DEPTH_BITS` in the Wrapper. The simulator accepts sizes larger
  than the FPGA's block RAM can hold.
- **Example sources…**, at the end of the Example menu, lists where examples come from: the
  simulator's own and the
  [CG3207 lecture examples](https://github.com/NUS-CG3207/nus-cg3207.github.io/tree/main/docs/miscellaneous/LectureExamples)
  by default. You can add more GitHub folders
  (`https://github.com/<owner>/<repo>/tree/<branch>/<folder>`) laid out like
  [the simulator's own](https://github.com/r-panicker/RVEduSim/tree/main/examples):
  `index.txt`, `asm/` and `c/`. Folders on your computer can be added as well. They need no
  `index.txt`: without one, every `.asm`, `.s` and `.c` file in it is listed, and selecting one
  leaves the Linker sizes as they are. Examples are read afresh each time, so edits show up
  immediately.
- **The M extension is off by default.** Without it, `*`, `/` and `%` in C compile to calls
  to libgcc helper functions (`__mulsi3`, ...), which are not linked in. Enable the M
  extension, or use a higher `-O` level, where multiplication by a constant often becomes
  shifts and adds.
- `ecall` provides RARS-compatible system calls in the functional engine. A hardware
  processor needs trap handling and runtime software to implement those services. Programs
  for the reference RTL use the memory-mapped peripherals instead.
- The text segment is read-only; stores to it are ignored.
- Writing to a writable memory-mapped register in the Memory panel has the same effect as a
  store to it. Writing to `UART RX` queues a received character.
- The Locals panel locates C local variables from the stack layout rather than from debug
  information, and may occasionally be inaccurate.
- The diagnostic console keeps the latest 5,000 messages. When older messages are
  discarded, a notice shows how many were removed; **Save retained log** downloads the
  messages still available. Loading or assembling a program clears this console.
  This limit does not apply to the peripheral UART terminal.

## 2. Microarchitecture models (JavaScript mode)

The model is selected under *Microarchitecture* in Settings → Simulation. Changing it resets
the program.

- **The datapath diagram's values are computed from the drawn datapath's own decoder and
  control logic**, separately from the instruction-level simulation, so they show what that
  hardware would do.
- The diagrams cover the RV32I ALU, jump and branch instructions, and `lw` and `sw`. Other
  instructions still execute, but are not drawn. The pipeline executes all of RV32IM:
  `mul` and `div` take one cycle in Execute, and floating-point, atomic and `ecall`
  instructions wait in Decode until the stages ahead of them are empty.
- **Multi-cycle** is a performance model only, with no diagram. The number of cycles for
  each instruction type (ALU, multiply/divide, load, store, branch, jump, floating point,
  system) is user-configurable in Settings → Simulation.
- **Pipeline:** Step and Back move by one clock cycle, and the PC shown is that of the
  instruction being fetched (PCF). A breakpoint stops execution when its instruction reaches
  Execute, after which it can no longer be flushed. Statement stepping runs until the
  statement's last instruction leaves Writeback.
- **Hazard unit switches:** forwarding to Execute, forwarding from Writeback to Decode,
  forwarding from Writeback to Memory (a store of a value just loaded), the load-use stall,
  and flushing after a taken branch or jump. With a switch off, the pipeline behaves as
  hardware without that logic would: results are incorrect unless the hazard is resolved
  in software, for example with `nop`s. The load-use stall is raised only
  when the instruction in Decode reads the loaded register as a source operand; a store's
  data operand is handled by Writeback-to-Memory forwarding instead.
- **Branch prediction** (off by default) adds a branch history table to Fetch. It has 4 to
  256 untagged entries, indexed by PC[k+1:2], each holding a predicted direction (the last
  outcome, or a 2-bit saturating counter) and a target address. The lookup happens before
  the instruction is decoded, so every instruction fetched is looked up, branch or not, and
  instructions that share an entry interfere with each other. A misprediction is detected in
  Execute and flushes Decode and Execute.

## 3. Clock and real time

The clock model follows the reference RTL's top-level module: `CLK_DIV_BITS` divides a
100 MHz input clock by 2^`CLK_DIV_BITS`. 1 gives 50 MHz, and
the default of 5 gives 3.125 MHz. The setting also determines how many cycles a UART
character takes.

*Max speed* runs as fast as the browser allows. *Real time* runs at the set clock frequency,
so delay loops take as long as on the hardware. The editor shows the current instruction
when paused; Pause, Step and Back bring it into view. Real time is sustainable only at low clock frequencies, about
12.5 MHz for the single-cycle model and about 1.56 MHz for the pipeline. Above that, the
toolbar shows the fraction of real time achieved.

In HDL mode, real time is a replay. Icarus Verilog cannot be slowed to a given rate, so the
run is first simulated at full speed (see [§5](#how-hdl-simulation-runs)) and the recorded
result is then played back at the set clock frequency.

## 4. Peripherals

The registers and behaviour of each peripheral are described in the
[peripherals reference](https://nus-cg3207.github.io/rv_resources/peripherals/). The
simulation follows the hardware closely, including its limitations. In particular:

- **Push buttons:** clicking a button toggles it. Holding `J`, `K` or `L` produces a
  momentary press and release, as required by edge-detection code.
- **UART receive has no FIFO.** A character that arrives before the previous one has been
  read is lost. The console reports this; the hardware does not. At 115200 baud a character
  takes 8640 cycles of the 100 MHz clock, which is about 270 processor cycles at the default
  `CLK_DIV_BITS` and fewer at lower settings. *Paste* sends characters one character time
  apart and *Typed* much further apart, whether or not the program has read the previous
  one. *Forgiving* holds each character until the previous one has been read, so program
  logic can be tested independently of timing.
- **`OLED_STATUS` never reads busy** in the simulator, because the display is not scanned
  out. A program that does not wait after presenting a frame displays correctly in the
  simulator (with a console warning) but loses pixels on the hardware, and a program that
  relies on the busy wait for pacing runs faster in the simulator than on the hardware.

## 5. Simulating your own Verilog (HDL mode)

In HDL mode, load the file that declares `module Wrapper`, your processor and all of its
submodules in **Settings → Simulation**, as files or as the folder they are in. The files
are compiled on your computer by Icarus Verilog, not uploaded anywhere. Files have to be
loaded again in each new browser tab; a folder is remembered.
**Prebuilt processor** loads a working RV32I+M processor and Wrapper for comparison.

From a folder, only files declaring modules that are instantiated under `Wrapper` are
loaded, so testbenches and unused copies beside your design are left out; the console
lists them. Vivado's output folders (`*.runs`, `*.sim`, `*.cache` and so on) are skipped.
If two files declare the same module, both are loaded and the compilation fails; remove
one with ×. The folder is read again whenever the simulator window regains focus and
before each run after **Reset**, so changes saved in another editor are picked up, and a
recording of the old sources is discarded. Firefox and Safari hand the page a copy of the
folder instead, which is not read again, so pick the folder again after editing.

### How HDL simulation runs

Although stepping looks the same as in JavaScript mode, the design is not simulated one step
at a time. Icarus Verilog cannot take input while it runs, so Run simulates *Cycles per
Run/Resume* in stretches of a fraction of a second, each starting from a checkpoint at the end
of the last, and records them; the page shows each stretch as it arrives. Step, Back and
breakpoints move through that recording.

- A simulation takes time in proportion to the number of cycles. A Run with Icarus records
  *Cycles per Run / Resume* (200,000 by default, about 11 s in the desktop app and a few times
  that in a browser; 50,000 with post-synthesis simulation on). **Pause** cancels the current
  stretch and keeps the last completed state. **Reset** stops it and clears the recording.
- **Changing an input** applies it at the cycle shown, whether the simulation is running or
  paused. What had been recorded past that cycle is simulated again with the change, from the
  last checkpoint before it; while running, the change shows within a fraction of a second,
  and while paused the re-run keeps a small lookahead past it. With post-synthesis
  simulation on, a Run is recorded in one go and cannot be paused, since the netlist can only be
  simulated from reset; an input changed while it runs takes effect where it stops.
- Resuming, or stepping past the end of the recording, simulates further cycles, starting
  from a checkpoint taken just before the end of the recording. Step records at most a
  256-cycle lookahead instead of a full Run increment.
- Checkpoints are taken every 1024 cycles or more (every 200,000 with Verilator in the
  desktop app) and hold every `reg` and memory the simulator finds in your sources. A
  design that keeps state in a `generate` block re-runs from reset instead, and so does one
  whose re-run does not reproduce the recording it replaces. With Verilator that includes a
  design that assigns with `<=` in an `initial` block, since the assignment lands after the
  checkpoint is loaded. The console says when either applies.
- Registers and memory cannot be edited, since what is shown is a recording.
- Registers that have not been written show `xxxxxxxx`.
- Step, Back and breakpoints follow the Wrapper's `PC` output, which is the fetch address.
  In a pipelined processor this runs ahead of the results, and includes instructions that
  are fetched and later flushed.

### Speed

Some options cost run time. They are under *Recording & output* in **Settings →
Simulation**, and *Detail* sets them together: *Full* records everything, with Verilator
following a live run in the waveform; *Balanced* records only the Wrapper's signals,
building the waveform on Pause; *Fastest* records neither the waveform nor the
architectural trace. The cross-check and post-synthesis simulation are off in all three.
A waveform followed live stops at 20 MB, which a run at full speed reaches in seconds,
and is then built for the last 50,000 cycles when the run stops.

| Option | Cost when on | Lost when off |
|---|---|---|
| Waveform | about 30% of the run time | the waveform and the VCD download |
| Waveform signals: All rather than Wrapper only | about 25% more | signals inside `RV` |
| Waveform built while running (Verilator) | a re-read twice a second | the waveform during the run |
| Architectural trace | about 30% (Icarus) | Step, Back, breakpoints and the Registers panel |
| Cross-check against the JS model | a second run of the program | the cross-check |
| Post-synthesis simulation | 20 to 35 s to synthesise, then a run 2 to 4 times slower | the netlist check |

### Interfaces

It is recommended to start from the
[Wrapper and processor templates](https://github.com/NUS-CG3207/nus-cg3207.github.io/tree/main/docs/code_templates/Asst_02).
Only two interfaces must match them: `Wrapper` (the processor together with its instruction
and data memories and memory-mapped I/O) and `RV` (the processor). The internal structure of
`RV` is unrestricted. The simulator does not modify the design, but its generated
testbench connects to the Wrapper's ports by name, so a renamed or resized port causes a
compilation error.

- Exactly one file may declare `module Wrapper`.
- The Wrapper must declare `IROM_DEPTH_BITS` and `DMEM_DEPTH_BITS` and initialise its
  memories with its own `$readmemh`. A program that does not fit in these memories is
  rejected.
- The Registers panel needs a 32×32-bit array somewhere inside `RV`; the register file's
  module and port names do not matter. The array is found automatically, or its hierarchical
  path can be given. Without it, the program still runs but registers are not shown.

### Debugging

- **Cross-check against the JS model** compares the two engines by effect: the order in
  which registers change and data memory is written. It reports the first difference with
  its cycle, both values, and the instruction responsible in the JavaScript model. It works
  for single-cycle, multi-cycle and pipelined designs alike.
- **Synthesis checks** run whenever sources are loaded, and list code that simulates
  differently from the hardware synthesised from it, or does not synthesise at all: `#`
  delays, `$display` and other simulation-only tasks, `real`, unbounded loops, `casex`,
  blocking assignments in clocked blocks, and incomplete sensitivity lists. The results
  appear in the console with file and line numbers. They are warnings only and never prevent
  a simulation.
- **Post-synthesis functional simulation** also simulates the netlist produced by Yosys and
  reports the first point at which it differs from the RTL, which exposes problems such as
  unintended latches and races between blocking assignments. The first use downloads about
  13 MB, and each synthesis takes 20 to 35 seconds.
- **The waveform** includes internal signals, with registers named `x5_t0` and so on.
  *Signals: Wrapper only* leaves out everything inside `RV`, which makes runs about a
  quarter faster; to see an internal signal, choose *All* and run again from Reset.
  Memories are not recorded in a VCD; their contents are shown in the Memory panel. Clicking
  a cycle in the waveform moves the whole simulator to that cycle. The waveform covers about the
  last 50,000 cycles of a longer run. The VCD can be downloaded for
  GTKWave or [Surfer](https://surfer-project.org/). Pause before clicking a waveform or typing
  a cycle to move the simulator; while running, the views follow simulation progress.
- If every register shows `xxxxxxxx`, either none has been written yet or the register file
  was not found; the Registers panel indicates which.

## 6. The desktop app

RVEduSim is also a desktop app for Linux, Windows and macOS (Apple silicon), downloaded from the
[Releases page](https://github.com/r-panicker/RVEduSim/releases/latest). It looks and behaves
like the page, with these differences:

- The example programs other than DIP to LED are read from the RVEduSim website, so they
  need the network; a folder of your own (Example sources…) does not.
- Icarus Verilog runs as a native program, so HDL mode works offline. It is about one and a
  half times as fast as in the browser. The exception is post-synthesis simulation: the app
  does not include Yosys, so turning it on for the first time downloads it, as in the browser.
- **Verilator** can be chosen instead of Icarus under *Simulator* in **Settings →
  Simulation**; in the browser the setting is shown but disabled. Verilator compiles your
  design to C++ before running it, which takes several seconds after each change to your
  Verilog (not after a change of program, a Reset or an input change), and then simulates
  about 20 times as fast as Icarus, or about 100 times without the architectural trace
  (*Detail: Fastest*).
- Verilator is two-state: a signal that Icarus shows as `x`, such as a register that has
  never been written, is 0. Use Icarus when looking for uninitialised state. Post-synthesis
  simulation is only available with Icarus.
- With Verilator, a run is live: switches, buttons, the accelerometer and UART input take
  effect while it runs, and it continues until **Pause**, a breakpoint or *Cycles per Run /
  Resume* (20,000,000 by default). Back reaches only the last 2,000,000 cycles of a longer
  run. *Real time* slows the simulation to the set clock, and with the waveform *Built: While
  running* it follows the simulation, which is useful at a slow clock.
- Verilator needs a C++ compiler. On a computer without one (`g++` on Linux, the Xcode
  command line tools on macOS), the first build downloads one, about 60 MB (100 MB on
  Windows), and prepares it, which can take several minutes (about 7 on Windows in testing).
  Later builds use it offline.
- On Ubuntu 24.04 or later, install the `.deb` with `sudo apt install ./RVEduSim_*_amd64.deb`,
  which also installs `g++` for Verilator. On other Linux systems, use the AppImage and make it
  executable.
- The installers are not signed. On macOS the app is refused the first time it is opened;
  allow it in System Settings → Privacy & Security → *Open Anyway*. On Windows, choose
  *More info* → *Run anyway*.

## 7. Running locally, and the full reference

To run a local copy, build the page (Node.js 20 or later) and serve it through a web server
rather than opening the file directly. From a `file://` address the browser blocks the
page's own requests, so only the **DIP to LED** example loads, and everything else fails
with `Failed to fetch`.

```bash
npm install && npm run build
python3 -m http.server 8000 -d dist      # then open http://localhost:8000/
```

C programs need an internet connection either way, since they are compiled on Compiler
Explorer.

The memory map, ISA coverage, system calls and implementation details are documented in
[`riscv_simulator_specs.md`](riscv_simulator_specs.md).
