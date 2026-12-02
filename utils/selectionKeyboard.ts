import { type KeyboardEvent } from 'react';
import { Platform } from 'react-native';

function handleSelectionKey(event: KeyboardEvent<HTMLElement>) {
  const option = event.currentTarget;
  if (event.key === ' ') {
    event.preventDefault();
    if (!event.repeat) option.click();
    return;
  }

  const direction = {
    ArrowDown: 1,
    ArrowRight: 1,
    ArrowUp: -1,
    ArrowLeft: -1,
  }[event.key];
  if (!direction || option.getAttribute('role') !== 'radio') return;

  const group = option.closest('[role="radiogroup"]');
  if (!group) return;

  const options = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]:not([aria-disabled="true"])'));
  const next = options[(options.indexOf(option) + direction + options.length) % options.length];
  if (!next) return;

  event.preventDefault();
  next.focus();
  next.click();
}

export function selectionKeyboardProps(tabStop = true) {
  const tabIndex: 0 | -1 = tabStop ? 0 : -1;
  return Platform.OS === 'web' ? { onKeyDown: handleSelectionKey, tabIndex } : {};
}
