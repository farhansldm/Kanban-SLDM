import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { TASK_STATUS_LIST, TASK_STATUS_META } from '../../../shared/constants.js';

/**
 * Blueprint Section 3 (W3C Dragging Alternatives compliance):
 * "Build the status menu first so people can move cards by touch, mouse, or keyboard.
 *  If drag-and-drop is added, use the same save action and keep the menu available."
 */
export function StatusActionMenu({
  currentStatus,
  disabled = false,
  isSaving = false,
  compact = true,
  onSelectStatus,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const openAndFocusIndex = (idx) => {
    setIsOpen(true);
    window.setTimeout(() => {
      const target = itemRefs.current[idx];
      if (target instanceof HTMLElement) {
        target.focus();
      }
    }, 0);
  };

  const handleTriggerKeyDown = (event) => {
    if (disabled || isSaving) return;
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      openAndFocusIndex(0);
    }
  };

  const handleItemKeyDown = (event, idx, status) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIdx = (idx + 1) % TASK_STATUS_LIST.length;
      itemRefs.current[nextIdx]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prevIdx = (idx - 1 + TASK_STATUS_LIST.length) % TASK_STATUS_LIST.length;
      itemRefs.current[prevIdx]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      itemRefs.current[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      itemRefs.current[TASK_STATUS_LIST.length - 1]?.focus();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      if (status !== currentStatus) {
        onSelectStatus(status);
      }
    }
  };

  const currentLabel = TASK_STATUS_META[currentStatus]?.label || currentStatus;

  return (
    <div
      ref={containerRef}
      className="relative inline-block text-left"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        disabled={disabled || isSaving}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={`Move card status (currently ${currentLabel})`}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={`inline-flex items-center gap-1 rounded-md border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          compact
            ? 'border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:border-slate-300 hover:bg-slate-50'
            : 'border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 hover:bg-slate-50'
        }`}
      >
        <span>{isSaving ? 'Saving…' : compact ? 'Move' : currentLabel}</span>
        <ChevronDown className="h-3 w-3 text-slate-400" />
      </button>

      {isOpen ? (
        <div
          role="menu"
          aria-label="Select workflow stage"
          className="absolute right-0 z-30 mt-1 w-48 origin-top-right rounded-lg border border-slate-200 bg-white p-1 shadow-lg ring-1 ring-black/5"
        >
          {TASK_STATUS_LIST.map((status, idx) => {
            const meta = TASK_STATUS_META[status];
            const isCurrent = status === currentStatus;

            return (
              <button
                key={status}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsOpen(false);
                  if (!isCurrent) {
                    onSelectStatus(status);
                  }
                }}
                onKeyDown={(e) => handleItemKeyDown(e, idx, status)}
                className={`flex w-full items-start justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                  isCurrent
                    ? 'bg-blue-50 font-semibold text-blue-900'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div>
                  <p>{meta.label}</p>
                  <p className="text-[10px] font-normal text-slate-500">
                    {meta.shortHint}
                  </p>
                </div>
                {isCurrent ? (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
