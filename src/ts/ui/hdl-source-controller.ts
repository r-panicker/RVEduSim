// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

import { viewEffects } from './view-effects';
// Source readiness, Wrapper warnings and the HDL toolbar chip.
import { hdlSources } from '../hdl/state';
import { hdlFindWrapper, hdlWrappers } from '../hdl/verilog';
import { ui } from '../machine/state';
import { setWrapperWarning } from './settings-state';

import { redrawToolbar, toolbar } from './toolbar-state';

export function updateHdlReadiness() {
  const wrapper = hdlFindWrapper();
  const wrappers = hdlWrappers();
  // Settings warns when there is no Wrapper, or more than one.
  setWrapperWarning(hdlSources.files.length && wrappers.length !== 1 ? wrappers.map(w => w.name) : null);

  // The toolbar's chip: whether the Verilog is loaded (Toolbar.svelte).
  const n = hdlSources.files.length;
  const show = ui.engine === 'hdl';
  toolbar.hdlChip = !n
    ? { show, long: '⚠ no Verilog', short: '⚠ no .v', warn: true,
        title: 'HDL mode needs your processor sources - click to load them' }
    : !wrapper
    ? { show, long: '⚠ no Wrapper', short: '⚠ no top', warn: true,
        title: 'None of the ' + n + ' loaded files declares `module Wrapper` - click to fix' }
    : wrappers.length > 1
    ? { show, long: '⚠ ' + wrappers.length + ' Wrappers', short: '⚠ ' + wrappers.length + ' tops', warn: true,
        title: wrappers.length + ' files declare `module Wrapper` (' + wrappers.map(w => w.name).join(', ') + ') - click to remove all but one' }
    : { show, long: n + ' files', short: n + ' files', warn: false,
        title: 'Loaded: ' + hdlSources.files.map(f => f.name).join(', ') + ' - click to manage them' };
  redrawToolbar();
  // The toolbar's Run/Step buttons gate on the same conditions, so they
  // have to be refreshed here too - loading the sources is exactly the
  // moment they become usable.
  viewEffects.updateToolbarButtonStates();
}
