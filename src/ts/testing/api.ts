// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

import { toolbar } from '../ui/toolbar-state';
import { assemble } from '../asm/assembler';
import { fpBits } from "../machine/fpregs";
import { PIPE_BP_DEFAULT, PIPE_HAZ_DEFAULT, pipeDone, pipeEvaluate, pipeStep } from "../machine/pipeline";
import { stepHistory } from "../machine/state";
import { uartGapInstr } from "../machine/uart";
import { DP_BLOCKS, DP_CLOCKS, DP_MUXES, DP_ROUTES, PDP_DRAW, dpEvaluate, dpOnModeChange, dpOverlayEl, dpPhase, dpPhaseList, dpSvg, pdpEvaluate, pdpHazardRoutes, pdpMuxes, pdpRoutes, pdpTable, setToolbarOutOfView, updateDatapathPanelAvailability, updateFloatSteps } from "../ui/datapath";
import { byId, requiredById } from '../ui/dom';
import { setPageMode } from "../ui/page-layout";
import { PDP_COLOUR } from "../ui/pipeline-colours";
import { setJsArch } from "../ui/pipeline-controls";
// Explicit inspection API for integration tests. Included only by testing/main.ts.
import { nativeImmReadings } from '../asm/assembler';
import { cProgram, compilerConfig } from '../c/state';
import { BAKED_ASM_EXAMPLE } from '../examples/builtins';
import { hdlBuildCkModule, hdlCkState, hdlCkTbState, hdlJoinCheck, hdlJoinSplit, hdlRecordList, hdlStitchVcd, hdlTimelineDiff, hdlVcdFromBytes } from '../hdl/checkpoints';
import { hdlGrowTrace, hdlPlayTo, hdlResumeRun, hdlStatementBackTarget, hdlStatementTarget, hdlStopPlay, runHdlSimulation } from '../hdl/chunked';
import { hdlCompareWithJs, hdlLooksPipelined } from '../hdl/compare';
import { hdlRxFile, hdlStimFile } from '../hdl/compile';
import { hdlReportVerilator, hdlStopWorker, hdlWorker } from '../hdl/engine';
import { hdlLintFile, hdlSynthLint } from '../hdl/lint';
import { hdlDiscoverRegBank, hdlMemFiles, hdlRequiredDepths, hdlSyncReferenceWrapperDepths } from '../hdl/memory-images';
import { hdlBreakAt, hdlDiscardTrace, hdlStartTrace, hdlWithBusy } from '../hdl/run';
import { hdlApplyPer, hdlCurrentCycle, hdlCutTrace, hdlResetPeripheralState, hdlSeek } from '../hdl/seek';
import { hdlClearFiles, hdlLoadPrebuiltProcessor, hdlPickFolder, hdlReadFolder, hdlRemoveFile } from '../hdl/sources';
import { hdlActivity, hdlBuild, hdlCheckpoints, hdlConfig, hdlRec, hdlSources } from '../hdl/state';
import { hdlAddParamShim, hdlCoreFiles, hdlFirstDifference, hdlObservable, loadYosysEngine } from '../hdl/synthesis';
import { hdlBuildTestbench, hdlHasDoubleBuffer } from '../hdl/testbench';
import { hdlBuildTrace, hdlParseTrace, hdlRunSummary, hdlTraceParser } from '../hdl/trace';
import { hdlFindWrapper } from '../hdl/verilog';
import { cpuHz, fmtHz } from '../machine/clock';
import { fetchInstruction } from '../machine/execute';
import { dregs } from '../machine/fpregs';
import { readMem, writeMem } from '../machine/memory';
import { mmioReadOnlyMessage, mmioRegisterAt } from '../machine/mmio';
import { oledResetPages } from '../machine/oled';
import { pipeline } from '../machine/pipeline';
import { accel, board, clock, cpu, layout, oled, program, run, uart, ui } from '../machine/state';
import { setUartSendMode, uartTickDelivery } from '../machine/uart';
import { RISCV_AUTOCOMPLETE_DOCS, extractEditorSymbols, getAssemblyLineContext } from '../ui/assembly-help';
import { compileAndAssembleC } from '../ui/c-compiler';
import { setClkDivBits, setRunPace } from '../ui/clock-controls';
import { CONSOLE_LIMIT, clearLog, consoleDropped, consoleLines, log, setStatus } from '../ui/console';
import { dpActive, dpHex, dpModel, dpNext, dpPanel, dpPlay, dpPrev, dpSetView, dpToggleView, dpView, toggleDpDock, toggleVisualisation } from '../ui/datapath';
import { setDisasmViewMode, updateDisassembly } from '../ui/disassembly';
import { formatActiveInstructionSignature, riscvAutocomplete } from '../ui/editor';
import { updateEditor } from '../ui/editor-controller';
import { editor } from '../ui/editor-document';
import { editorState } from '../ui/editor-state';
import { setSimEngineMode } from '../ui/engine-mode';
import { exampleSources, examplesBaseUrl, examplesFolderPicked } from '../ui/example-sources';
import { exampleEntries, exampleIndexReady, invalidateCompiledProgram, loadExample, setLanguageMode, switchTab } from '../ui/examples-language';
import { executeOne, sourceLineForPc, toggleBreakpoint } from '../ui/execution';
import { closeFindReplace, findNext, openFindReplace, replaceAll, replaceCurrent, updateFindMatches } from '../ui/find-replace';
import { escapeHtml } from '../ui/html';
import { cancelMemByteEdit, cancelMemWordEdit, commitMemWordEdit, commitRegEdit, commitRegEditModal, editMemByte, handleMemByteEditKey, memGo, openMemWordOverlay, setMemDecSigned, setMemViewMode, startMemByteEdit, startRegEdit, updateMemoryView, writeMemFromPanel } from '../ui/memory-register-views';
import { pageMode, setDockWidth } from '../ui/page-layout';
import { applyPanelColLayout, applyPanelDock, dockUsesTwoColumns, dockView, initPanelDock, invalidateMemHexNatural, memHexNaturalW, mobileMode, mobileTab, panelDock, refreshPanel, setMobileTab, setPanelVisible, togglePanelFind } from '../ui/panels';
import { clearOledDisplay, sendUartInput, updateAccelValues, updatePeripherals } from '../ui/peripherals';
import { pipeSetMode } from '../ui/pipeline-controls';
import { setRegDecSigned, updateRegisters } from '../ui/registers';
import { assembleOnly, resetAll, runProgram, stepBack, stepOnce, toggleRunPause, updateToolbarButtonStates } from '../ui/run-control';
import { applyAndCloseSettings, closeSettingsModal, openSettingsModal, resetCurrentSettingsTab, switchSettingsTab } from '../ui/settings';
import { refreshSimSettingsScope, settingsModel } from '../ui/settings-state';
import { settingsSnapshot } from '../ui/settings-store';
import { formatPC } from '../ui/stats';
import { afterViewFlush, afterViewLayout, batchViews, flushViews, viewRev } from '../ui/views.svelte';
import { hdlDetailMatch, parseVcd, setHdlCompare, setHdlCycles, setHdlDetail, setHdlDumpVcd, setHdlLiveWave, setHdlSimulator, setHdlSynth, setHdlTrace, setHdlWaveTop, toggleWaveDock, toggleWavePicker, updateWaveAvailability, waveEnsureParsed, waveFirstCycle, waveFit, waveFormatValue, waveGotoCycle, wavePan, waveSetSpan, waveTicksPerCycle, waveTimeOfCycle, waveValueAt } from '../ui/waveform';
import { createTestHooks } from './hooks';

export const testApi = {
  get toolbar() { return toolbar; },
  get uartGapInstr() { return uartGapInstr; },
  get setJsArch() { return setJsArch; },
  get setToolbarOutOfView() { return setToolbarOutOfView; },
  get updateFloatSteps() { return updateFloatSteps; },
  get setPageMode() { return setPageMode; },
  get updateDatapathPanelAvailability() { return updateDatapathPanelAvailability; },
  get dpOverlayEl() { return dpOverlayEl; },
  get pdpMuxes() { return pdpMuxes; },
  get pdpHazardRoutes() { return pdpHazardRoutes; },
  get pdpTable() { return pdpTable; },
  get pdpRoutes() { return pdpRoutes; },
  get pdpEvaluate() { return pdpEvaluate; },
  get PDP_DRAW() { return PDP_DRAW; },
  get dpOnModeChange() { return dpOnModeChange; },
  get pipeEvaluate() { return pipeEvaluate; },
  get fpBits() { return fpBits; },
  get pipeStep() { return pipeStep; },
  get pipeDone() { return pipeDone; },
  get PIPE_BP_DEFAULT() { return PIPE_BP_DEFAULT; },
  get PIPE_HAZ_DEFAULT() { return PIPE_HAZ_DEFAULT; },
  get dpPhaseList() { return dpPhaseList; },
  get PDP_COLOUR() { return PDP_COLOUR; },
  get dpPhase() { return dpPhase; },
  get dpEvaluate() { return dpEvaluate; },
  get DP_CLOCKS() { return DP_CLOCKS; },
  get DP_BLOCKS() { return DP_BLOCKS; },
  get DP_MUXES() { return DP_MUXES; },
  get DP_ROUTES() { return DP_ROUTES; },
  get dpSvg() { return dpSvg; },
  get stepHistory() { return stepHistory; },
  get assemble() { return assemble; },
  byId, requiredById,
  ...createTestHooks(),
  get BAKED_ASM_EXAMPLE() { return BAKED_ASM_EXAMPLE; },
  get CONSOLE_LIMIT() { return CONSOLE_LIMIT; },
  get RISCV_AUTOCOMPLETE_DOCS() { return RISCV_AUTOCOMPLETE_DOCS; },
  get accel() { return accel; },
  get afterViewFlush() { return afterViewFlush; },
  get afterViewLayout() { return afterViewLayout; },
  get applyAndCloseSettings() { return applyAndCloseSettings; },
  get applyPanelColLayout() { return applyPanelColLayout; },
  get applyPanelDock() { return applyPanelDock; },
  get assembleOnly() { return assembleOnly; },
  get batchViews() { return batchViews; },
  get board() { return board; },
  get cProgram() { return cProgram; },
  get cancelMemByteEdit() { return cancelMemByteEdit; },
  get cancelMemWordEdit() { return cancelMemWordEdit; },
  get clearLog() { return clearLog; },
  get clearOledDisplay() { return clearOledDisplay; },
  get clock() { return clock; },
  get closeFindReplace() { return closeFindReplace; },
  get closeSettingsModal() { return closeSettingsModal; },
  get commitMemWordEdit() { return commitMemWordEdit; },
  get commitRegEdit() { return commitRegEdit; },
  get commitRegEditModal() { return commitRegEditModal; },
  get compileAndAssembleC() { return compileAndAssembleC; },
  get compilerConfig() { return compilerConfig; },
  get consoleDropped() { return consoleDropped; },
  get consoleLines() { return consoleLines; },
  get cpu() { return cpu; },
  get cpuHz() { return cpuHz; },
  get dockUsesTwoColumns() { return dockUsesTwoColumns; },
  get dockView() { return dockView; },
  get dpActive() { return dpActive; },
  get dpHex() { return dpHex; },
  get dpModel() { return dpModel; },
  get dpNext() { return dpNext; },
  get dpPanel() { return dpPanel; },
  get dpPlay() { return dpPlay; },
  get dpPrev() { return dpPrev; },
  get dpSetView() { return dpSetView; },
  get dpToggleView() { return dpToggleView; },
  get dpView() { return dpView; },
  get dregs() { return dregs; },
  get editMemByte() { return editMemByte; },
  get editor() { return editor; },
  get editorState() { return editorState; },
  get escapeHtml() { return escapeHtml; },
  get exampleEntries() { return exampleEntries; },
  get exampleIndexReady() { return exampleIndexReady; },
  get exampleSources() { return exampleSources; },
  get examplesBaseUrl() { return examplesBaseUrl; },
  get examplesFolderPicked() { return examplesFolderPicked; },
  get executeOne() { return executeOne; },
  get extractEditorSymbols() { return extractEditorSymbols; },
  get fetchInstruction() { return fetchInstruction; },
  get findNext() { return findNext; },
  get flushViews() { return flushViews; },
  get fmtHz() { return fmtHz; },
  get formatActiveInstructionSignature() { return formatActiveInstructionSignature; },
  get formatPC() { return formatPC; },
  get getAssemblyLineContext() { return getAssemblyLineContext; },
  get handleMemByteEditKey() { return handleMemByteEditKey; },
  get hdlActivity() { return hdlActivity; },
  get hdlAddParamShim() { return hdlAddParamShim; },
  get hdlApplyPer() { return hdlApplyPer; },
  get hdlBreakAt() { return hdlBreakAt; },
  get hdlBuild() { return hdlBuild; },
  get hdlCheckpoints() { return hdlCheckpoints; },
  get hdlBuildCkModule() { return hdlBuildCkModule; },
  get hdlBuildTestbench() { return hdlBuildTestbench; },
  get hdlBuildTrace() { return hdlBuildTrace; },
  get hdlCkState() { return hdlCkState; },
  get hdlCkTbState() { return hdlCkTbState; },
  get hdlClearFiles() { return hdlClearFiles; },
  get hdlCompareWithJs() { return hdlCompareWithJs; },
  get hdlConfig() { return hdlConfig; },
  get hdlCoreFiles() { return hdlCoreFiles; },
  get hdlCurrentCycle() { return hdlCurrentCycle; },
  get hdlCutTrace() { return hdlCutTrace; },
  get hdlDetailMatch() { return hdlDetailMatch; },
  get hdlDiscardTrace() { return hdlDiscardTrace; },
  get hdlDiscoverRegBank() { return hdlDiscoverRegBank; },
  get hdlFindWrapper() { return hdlFindWrapper; },
  get hdlFirstDifference() { return hdlFirstDifference; },
  get hdlGrowTrace() { return hdlGrowTrace; },
  get hdlHasDoubleBuffer() { return hdlHasDoubleBuffer; },
  get hdlJoinCheck() { return hdlJoinCheck; },
  get hdlJoinSplit() { return hdlJoinSplit; },
  get hdlLintFile() { return hdlLintFile; },
  get hdlLoadPrebuiltProcessor() { return hdlLoadPrebuiltProcessor; },
  get hdlLooksPipelined() { return hdlLooksPipelined; },
  get hdlMemFiles() { return hdlMemFiles; },
  get hdlObservable() { return hdlObservable; },
  get hdlParseTrace() { return hdlParseTrace; },
  get hdlPickFolder() { return hdlPickFolder; },
  get hdlPlayTo() { return hdlPlayTo; },
  get hdlReadFolder() { return hdlReadFolder; },
  get hdlRec() { return hdlRec; },
  get hdlRecordList() { return hdlRecordList; },
  get hdlRemoveFile() { return hdlRemoveFile; },
  get hdlReportVerilator() { return hdlReportVerilator; },
  get hdlRequiredDepths() { return hdlRequiredDepths; },
  get hdlResetPeripheralState() { return hdlResetPeripheralState; },
  get hdlResumeRun() { return hdlResumeRun; },
  get hdlRunSummary() { return hdlRunSummary; },
  get hdlRxFile() { return hdlRxFile; },
  get hdlSeek() { return hdlSeek; },
  get hdlSources() { return hdlSources; },
  get hdlStartTrace() { return hdlStartTrace; },
  get hdlStatementBackTarget() { return hdlStatementBackTarget; },
  get hdlStatementTarget() { return hdlStatementTarget; },
  get hdlStimFile() { return hdlStimFile; },
  get hdlStitchVcd() { return hdlStitchVcd; },
  get hdlStopPlay() { return hdlStopPlay; },
  get hdlStopWorker() { return hdlStopWorker; },
  get hdlSyncReferenceWrapperDepths() { return hdlSyncReferenceWrapperDepths; },
  get hdlSynthLint() { return hdlSynthLint; },
  get hdlTimelineDiff() { return hdlTimelineDiff; },
  get hdlTraceParser() { return hdlTraceParser; },
  get hdlVcdFromBytes() { return hdlVcdFromBytes; },
  get hdlWithBusy() { return hdlWithBusy; },
  get hdlWorker() { return hdlWorker; },
  get initPanelDock() { return initPanelDock; },
  get invalidateCompiledProgram() { return invalidateCompiledProgram; },
  get invalidateMemHexNatural() { return invalidateMemHexNatural; },
  get layout() { return layout; },
  get loadExample() { return loadExample; },
  get loadYosysEngine() { return loadYosysEngine; },
  get log() { return log; },
  get memGo() { return memGo; },
  get memHexNaturalW() { return memHexNaturalW; },
  get mmioReadOnlyMessage() { return mmioReadOnlyMessage; },
  get mmioRegisterAt() { return mmioRegisterAt; },
  get mobileMode() { return mobileMode; },
  get mobileTab() { return mobileTab; },
  get nativeImmReadings() { return nativeImmReadings; },
  get oled() { return oled; },
  get oledResetPages() { return oledResetPages; },
  get openFindReplace() { return openFindReplace; },
  get openMemWordOverlay() { return openMemWordOverlay; },
  get openSettingsModal() { return openSettingsModal; },
  get pageMode() { return pageMode; },
  get panelDock() { return panelDock; },
  get parseVcd() { return parseVcd; },
  get pipeSetMode() { return pipeSetMode; },
  get pipeline() { return pipeline; },
  get program() { return program; },
  get readMem() { return readMem; },
  get refreshPanel() { return refreshPanel; },
  get refreshSimSettingsScope() { return refreshSimSettingsScope; },
  get replaceAll() { return replaceAll; },
  get replaceCurrent() { return replaceCurrent; },
  get resetAll() { return resetAll; },
  get resetCurrentSettingsTab() { return resetCurrentSettingsTab; },
  get riscvAutocomplete() { return riscvAutocomplete; },
  get run() { return run; },
  get runHdlSimulation() { return runHdlSimulation; },
  get runProgram() { return runProgram; },
  get sendUartInput() { return sendUartInput; },
  get setClkDivBits() { return setClkDivBits; },
  get setDisasmViewMode() { return setDisasmViewMode; },
  get setDockWidth() { return setDockWidth; },
  get setHdlCompare() { return setHdlCompare; },
  get setHdlCycles() { return setHdlCycles; },
  get setHdlDetail() { return setHdlDetail; },
  get setHdlDumpVcd() { return setHdlDumpVcd; },
  get setHdlLiveWave() { return setHdlLiveWave; },
  get setHdlSimulator() { return setHdlSimulator; },
  get setHdlSynth() { return setHdlSynth; },
  get setHdlTrace() { return setHdlTrace; },
  get setHdlWaveTop() { return setHdlWaveTop; },
  get setLanguageMode() { return setLanguageMode; },
  get setMemDecSigned() { return setMemDecSigned; },
  get setMemViewMode() { return setMemViewMode; },
  get setMobileTab() { return setMobileTab; },
  get setPanelVisible() { return setPanelVisible; },
  get setRegDecSigned() { return setRegDecSigned; },
  get setRunPace() { return setRunPace; },
  get setSimEngineMode() { return setSimEngineMode; },
  get setStatus() { return setStatus; },
  get setUartSendMode() { return setUartSendMode; },
  get settingsModel() { return settingsModel; },
  get settingsSnapshot() { return settingsSnapshot; },
  get sourceLineForPc() { return sourceLineForPc; },
  get startMemByteEdit() { return startMemByteEdit; },
  get startRegEdit() { return startRegEdit; },
  get stepBack() { return stepBack; },
  get stepOnce() { return stepOnce; },
  get switchSettingsTab() { return switchSettingsTab; },
  get switchTab() { return switchTab; },
  get toggleBreakpoint() { return toggleBreakpoint; },
  get toggleDpDock() { return toggleDpDock; },
  get togglePanelFind() { return togglePanelFind; },
  get toggleRunPause() { return toggleRunPause; },
  get toggleVisualisation() { return toggleVisualisation; },
  get toggleWaveDock() { return toggleWaveDock; },
  get toggleWavePicker() { return toggleWavePicker; },
  get uart() { return uart; },
  get uartTickDelivery() { return uartTickDelivery; },
  get ui() { return ui; },
  get updateAccelValues() { return updateAccelValues; },
  get updateDisassembly() { return updateDisassembly; },
  get updateEditor() { return updateEditor; },
  get updateFindMatches() { return updateFindMatches; },
  get updateMemoryView() { return updateMemoryView; },
  get updatePeripherals() { return updatePeripherals; },
  get updateRegisters() { return updateRegisters; },
  get updateToolbarButtonStates() { return updateToolbarButtonStates; },
  get updateWaveAvailability() { return updateWaveAvailability; },
  get viewRev() { return viewRev; },
  get waveEnsureParsed() { return waveEnsureParsed; },
  get waveFirstCycle() { return waveFirstCycle; },
  get waveFit() { return waveFit; },
  get waveFormatValue() { return waveFormatValue; },
  get waveGotoCycle() { return waveGotoCycle; },
  get wavePan() { return wavePan; },
  get waveSetSpan() { return waveSetSpan; },
  get waveTicksPerCycle() { return waveTicksPerCycle; },
  get waveTimeOfCycle() { return waveTimeOfCycle; },
  get waveValueAt() { return waveValueAt; },
  get writeMem() { return writeMem; },
  get writeMemFromPanel() { return writeMemFromPanel; },
};

export function installTestApi() {
  Object.defineProperty(window, 'rvsimTest', { value: testApi });
}
