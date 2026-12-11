/** Keep keyboard navigation inside a budget dialog and restore its trigger. */
export function budgetDialogFocus(node: HTMLElement) {
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const focusable = () => [...node.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, a[href], [tabindex="0"]')].filter(el => el.getClientRects().length > 0);
  const handle = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const controls = focusable(); const first = controls[0]; const last = controls.at(-1);
    if (!first || !last) { event.preventDefault(); return; }
    if (event.shiftKey && (document.activeElement === first || !node.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
    if (!event.shiftKey && (document.activeElement === last || !node.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
  };
  node.addEventListener('keydown', handle);
  // Wait for the entering dialog to be mounted before moving keyboard focus.
  const frame = requestAnimationFrame(() => focusable()[0]?.focus());
  return { destroy() { cancelAnimationFrame(frame); node.removeEventListener('keydown', handle); if (previous?.isConnected) previous.focus(); } };
}
