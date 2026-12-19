import { useEffect, useRef, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { fetchSuggestions } from '../api';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (query: string) => void;
  variant?: 'hero' | 'compact';
  mode?: 'live' | 'local';
  placeholder?: string;
  autoFocus?: boolean;
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  variant = 'hero',
  mode = 'live',
  placeholder = 'Search anything on the web, math, weather, code, news…',
  autoFocus = false,
}: SearchBarProps) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestIdRef = useRef(0);
  const lastSubmittedRef = useRef('');

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = value.trim();
    if (
      !trimmed ||
      trimmed.length < 2 ||
      trimmed.includes('"') ||
      trimmed.includes(':') ||
      trimmed === lastSubmittedRef.current
    ) {
      requestIdRef.current += 1;
      setSuggestions([]);
      setOpen(false);
      setActiveIndex(-1);
      return;
    }

    const reqId = ++requestIdRef.current;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchSuggestions(trimmed, mode)
        .then((res) => {
          if (cancelled || reqId !== requestIdRef.current) return;
          setSuggestions(res.suggestions);
          setActiveIndex(-1);
          if (document.activeElement === inputRef.current && res.suggestions.length > 0) {
            setOpen(true);
          }
        })
        .catch(() => {
          if (!cancelled && reqId === requestIdRef.current) setSuggestions([]);
        });
    }, 110);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, mode]);

  function dismissDropdownAndSubmit(chosen: string) {
    requestIdRef.current += 1;
    lastSubmittedRef.current = chosen.trim();
    setSuggestions([]);
    setOpen(false);
    setActiveIndex(-1);
    inputRef.current?.blur();
    onChange(chosen);
    onSubmit(chosen);
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const chosen = activeIndex >= 0 && suggestions[activeIndex] ? suggestions[activeIndex] : value;
    dismissDropdownAndSubmit(chosen);
  }

  function handleSelectSuggestion(item: string) {
    dismissDropdownAndSubmit(item);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  const isHero = variant === 'hero';

  return (
    <div ref={containerRef} className={`relative w-full ${isHero ? 'max-w-2xl' : 'max-w-2xl'}`}>
      <form
        onSubmit={handleFormSubmit}
        role="search"
        aria-label="Search the indexed corpus"
        className={`flex items-center gap-2 bg-white border transition-colors ${
          open && suggestions.length > 0
            ? 'rounded-t-xl border-blue-600 border-b-slate-200'
            : 'rounded-xl border-slate-300 focus-within:border-blue-600'
        } ${isHero ? 'px-4 py-2.5 shadow-[0_2px_12px_rgba(15,23,42,0.06)]' : 'px-3.5 py-1.5'}`}
      >
        <Search
          className={`shrink-0 text-slate-400 ${isHero ? 'w-5 h-5' : 'w-4 h-4'}`}
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="text"
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => {
            lastSubmittedRef.current = '';
            onChange(e.target.value);
          }}
          onFocus={() => {
            if (value.trim() !== lastSubmittedRef.current && suggestions.length > 0) {
              setOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label="Search query"
          aria-autocomplete="list"
          aria-expanded={open && suggestions.length > 0}
          className={`flex-1 min-w-0 bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none ${
            isHero ? 'text-base py-1' : 'text-sm py-1'
          }`}
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              requestIdRef.current += 1;
              lastSubmittedRef.current = '';
              onChange('');
              setSuggestions([]);
              setOpen(false);
              inputRef.current?.focus();
            }}
            aria-label="Clear search query"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <button
          type="submit"
          className={`shrink-0 whitespace-nowrap font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
            isHero ? 'px-5 py-2 text-sm' : 'px-4 py-1.5 text-xs'
          }`}
        >
          Search
        </button>
      </form>

      {open && suggestions.length > 0 && (
        <ul
          role="listbox"
          aria-label="Autocomplete suggestions"
          className="absolute z-30 left-0 right-0 bg-white border border-t-0 border-blue-600 rounded-b-xl shadow-[0_12px_28px_rgba(15,23,42,0.10)] overflow-hidden py-1"
        >
          {suggestions.map((suggestion, idx) => (
            <li key={suggestion} role="option" aria-selected={idx === activeIndex}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelectSuggestion(suggestion);
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`w-full flex items-center justify-between gap-3 px-4 py-2 text-left text-sm transition-colors cursor-pointer ${
                  idx === activeIndex
                    ? 'bg-blue-50 text-blue-900'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0 truncate">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">{suggestion}</span>
                </span>
                <CornerDownLeft className="w-3.5 h-3.5 text-slate-300 shrink-0" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
