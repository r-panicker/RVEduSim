// Mounts the Svelte application before startup hooks query its controls.
// Conditional panels manage their own mounting and teardown.

import { mount } from 'svelte';
import App from './App.svelte';

export function mountComponents() {
  mount(App, { target: document.body, anchor: document.body.firstElementChild ?? undefined });
}
