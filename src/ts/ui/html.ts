// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Escapes values inserted into authored HTML fragments.

// Quotes are escaped as well as the tag characters: most callers here
// interpolate into a double-quoted attribute, where a bare quote in a
// signal path or a file name would end the attribute early.
export function escapeHtml(s: unknown) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
