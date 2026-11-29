// Gives custom controls the Enter/Space activation behavior of a button.
export function activateOnKey(event: KeyboardEvent, action: () => void) {
  if (event.target !== event.currentTarget || event.repeat) return;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  action();
}
