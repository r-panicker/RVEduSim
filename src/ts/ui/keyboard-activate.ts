// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Gives custom controls the Enter/Space activation behavior of a button.
export function activateOnKey(event: KeyboardEvent, action: () => void) {
  if (event.target !== event.currentTarget || event.repeat) return;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  action();
}
