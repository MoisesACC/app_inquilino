import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
}

/**
 * Desplegable personalizado con estetica Liquid Glass y soporte WAI-ARIA Listbox.
 * Reemplaza el <select> nativo para mantener coherencia visual en Safari, Chrome y Brave.
 */
export const Select: React.FC<SelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Seleccione una opcion...',
  disabled = false,
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const selectedOption = options.find((opt) => opt.value === value);

  useEffect(() => {
    if (!open) return;

    const currentIdx = options.findIndex((opt) => opt.value === value);
    setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => (options.length > 0 ? (prev + 1) % options.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          options.length > 0 ? (prev - 1 + options.length) % options.length : 0
        );
      } else if (e.key === 'Enter' && options[highlightedIndex]) {
        e.preventDefault();
        onChange(options[highlightedIndex].value);
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, options, value, highlightedIndex, onChange]);

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full min-w-0 min-h-[42px] sm:min-h-[38px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-base sm:text-xs transition-all bg-white/90 dark:bg-zinc-950/80 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100 ${
          open
            ? 'border-zinc-900 dark:border-zinc-200 ring-2 ring-zinc-900/10 dark:ring-white/10'
            : 'border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600'
        }`}
      >
        <span
          className={`truncate ${
            selectedOption
              ? 'text-zinc-900 dark:text-zinc-100 font-medium'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 stroke-[1.75] text-zinc-500 dark:text-zinc-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-zinc-900 dark:text-zinc-100' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 z-50 max-h-56 overflow-y-auto glass-modal rounded-xl p-1.5 space-y-0.5"
        >
          {options.length === 0 ? (
            <li className="px-3 py-2.5 text-xs text-zinc-500 dark:text-zinc-400 text-center">
              Sin opciones disponibles
            </li>
          ) : (
            options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlightedIndex;
              return (
                <li
                  key={opt.value}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : isHighlighted
                      ? 'bg-zinc-900/6 dark:bg-white/10 text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-900/6 dark:hover:bg-white/10'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{opt.label}</div>
                    {opt.description && (
                      <div
                        className={`text-[11px] truncate ${
                          isSelected
                            ? 'text-zinc-300 dark:text-zinc-600'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {opt.description}
                      </div>
                    )}
                  </div>
                  {isSelected && <Check className="w-4 h-4 stroke-[2] shrink-0" />}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
};
