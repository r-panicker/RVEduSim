// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Credits, feedback, optional visit counting and the branch-predictor figure.
import { redraw } from './views.svelte';

export let creditsModel = { open: false, visits: '' };

// Assembled here rather than written into the page, so the address is not
// there for a scraper to find.
export function sendFeedback() {
  const to = ['rajesh', 'nus.edu.sg'].join('@');
  window.location.href = 'mailto:' + to + '?subject=' + encodeURIComponent('RISC-V simulator feedback');
}

// Visits are counted by GoatCounter (goatcounter.com): open source, no
// cookies, ads or banners. Its image request counts the visit without
// running any of its script here; the total is shown in Credits. Empty
// turns it off. Nothing is sent from a local copy (file:, localhost).
export const GOATCOUNTER_SITE = 'cg3207sim';

export function visitCounterOn() {
  const h = location.hostname;
  return !!GOATCOUNTER_SITE && /^https?:$/.test(location.protocol) &&
    h !== 'localhost' && h !== '127.0.0.1' && h !== '[::1]' && !h.endsWith('.localhost');
}

export function countVisit() {
  if (!visitCounterOn()) return;
  const img = new Image();
  img.referrerPolicy = 'no-referrer-when-downgrade';
  img.src = 'https://' + GOATCOUNTER_SITE + '.goatcounter.com/count?p=' +
    encodeURIComponent(location.pathname) + '&r=' + encodeURIComponent(document.referrer) + '&rnd=' + Date.now();
}

export function showVisitCount() {
  if (!visitCounterOn()) return;
  fetch('https://' + GOATCOUNTER_SITE + '.goatcounter.com/counter/' + encodeURIComponent(location.pathname) + '.json')
    .then(r => r.ok ? r.json() : null)
    .then((j: { count?: number } | null) => {
      if (j && j.count) { creditsModel = { ...creditsModel, visits: j.count + ' visits' }; redraw('credits'); }
    })
    .catch(() => { /* offline, or the site not set up: say nothing */ });
}

export function openCreditsModal() {
  showVisitCount();
  creditsModel = { ...creditsModel, open: true };
  redraw('credits');
}

// The drawing of what is inside the Branch Predictor (BpFigure.svelte).
export let bpFigureOpen = false;

export function openBpFigure() {
  bpFigureOpen = true;
  redraw('bpFigure');
}

export function closeBpFigure() {
  bpFigureOpen = false;
  redraw('bpFigure');
}

export function closeCreditsModal() {
  creditsModel = { ...creditsModel, open: false };
  redraw('credits');
}
