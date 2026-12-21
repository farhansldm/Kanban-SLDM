/**
 * SLDM Kanban — Accessible Keyboard Shortcuts Hook
 *
 * - `n` : Open New Task modal
 * - `/` : Focus Board search input
 * - `m` : Toggle My Tasks / All Work view
 * - `r` : Refresh current board
 *
 * Automatically ignores keystrokes while typing inside inputs, textareas, selects,
 * contenteditable elements, or when modifier keys (Cmd/Ctrl/Alt) are held.
 */

import { useEffect } from 'react';

function isEditableTarget(target) {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[role="dialog"]'));
}

export function useKeyboardShortcuts({
  enabled = true,
  onNewTask,
  onFocusSearch,
  onToggleMyTasks,
  onRefresh,
}) {
  useEffect(() => {
    if (!enabled) return undefined;

    const handleKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      if (event.key === 'n' || event.key === 'N') {
        if (typeof onNewTask === 'function') {
          event.preventDefault();
          onNewTask();
        }
      } else if (event.key === '/') {
        if (typeof onFocusSearch === 'function') {
          event.preventDefault();
          onFocusSearch();
        }
      } else if (event.key === 'm' || event.key === 'M') {
        if (typeof onToggleMyTasks === 'function') {
          event.preventDefault();
          onToggleMyTasks();
        }
      } else if (event.key === 'r' || event.key === 'R') {
        if (typeof onRefresh === 'function') {
          event.preventDefault();
          onRefresh();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, onNewTask, onFocusSearch, onToggleMyTasks, onRefresh]);
}
