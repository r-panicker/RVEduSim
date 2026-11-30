// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Optional elements may be absent while a conditional panel is unmounted.
export function byId<T extends Element = HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

// Required controls must be mounted by the caller before this lookup.
export function requiredById<T extends Element = HTMLElement>(id: string): T {
  const element = byId<T>(id);
  if (!element) throw new Error(`Required UI element #${id} is not mounted`);
  return element;
}

// The element an event happened on, or null when it was not an element
// (a text node, the document, the window).
export function targetEl(e: Event): Element | null {
  return e.target instanceof Element ? e.target : null;
}
