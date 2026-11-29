import React, { useId, useMemo, useRef, useState } from 'react';
import { Search, X, ChevronRight, Plus, List } from 'lucide-react';
import { allBanks, bankById, KIND_LABEL, searchBanks } from '@/components/domain/banks';
import BankLogo from './BankLogo';

const POPULAR = ['chase', 'bofa', 'wellsfargo', 'citi', 'capitalone', 'usbank', 'navyfederal', 'ally'];

// Type-ahead bank finder. onPick(bank) gets a directory entry, or { custom: true, name } when the bank isn't listed.
export default function BankSearch({ onPick, autoFocus = true }) {
  const [q, setQ] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef(null);

  const results = useMemo(() => (q.trim() ? searchBanks(q, 25) : showAll ? allBanks() : []), [q, showAll]);
  const custom = q.trim().length >= 2 ? { custom: true, name: q.trim() } : null;
  const options = custom ? [...results, custom] : results;

  function move(delta) {
    if (!options.length) return;
    const next = (active + delta + options.length) % options.length;
    setActive(next);
    listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: 'nearest' });
  }
  function onKey(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter' && options[active]) { e.preventDefault(); onPick(options[active]); }
    else if (e.key === 'Escape' && q) { e.preventDefault(); setQ(''); }
  }

  return (
    <div>
      <div className="relative">
        <Search className="w-5 h-5 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={options.length ? `${listId}-${active}` : undefined}
          aria-label="Search for your bank"
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => { setQ(e.target.value); setActive(0); }}
          onKeyDown={onKey}
          placeholder="Search banks and credit unions"
          autoComplete="off"
          className="w-full bg-primary border border-line rounded-xl pl-10 pr-10 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-accent"
        />
        {q && (
          <button type="button" onClick={() => { setQ(''); setActive(0); }} className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-gray-400" aria-label="Clear search">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {!q.trim() && !showAll && (
        <div className="mt-4">
          <p className="text-xs uppercase tracking-wide text-gray-500 mb-2">Popular</p>
          <div className="grid grid-cols-4 gap-2">
            {POPULAR.map((id) => bankById(id)).map((b) => (
              <button key={b.id} type="button" onClick={() => onPick(b)} className="flex flex-col items-center gap-1.5 rounded-xl border border-line bg-primary p-2 hover:border-accent transition">
                <BankLogo bank={b} size={36} />
                <span className="text-[11px] leading-tight text-center text-gray-300 line-clamp-2">{b.name}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setShowAll(true)} className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl border border-line py-3 text-sm text-accent">
            <List className="w-4 h-4" /> Browse all banks
          </button>
        </div>
      )}

      {options.length > 0 && (
        <ul id={listId} ref={listRef} role="listbox" aria-label="Banks" className="mt-3 max-h-[52vh] overflow-y-auto -mx-1 px-1 space-y-1">
          {results.map((b, i) => (
            <li key={b.id} id={`${listId}-${i}`} role="option" aria-selected={i === active} data-index={i}>
              <button type="button" onMouseEnter={() => setActive(i)} onClick={() => onPick(b)}
                className={`w-full flex items-center gap-3 rounded-xl px-2 py-2 text-left transition ${i === active ? 'bg-accent/15' : 'hover:bg-line/60'}`}>
                <BankLogo bank={b} size={36} />
                <span className="flex-1 min-w-0">
                  <span className="block font-medium truncate">{highlight(b.name, q)}</span>
                  <span className="block text-xs text-gray-500">{KIND_LABEL[b.kind]} · {b.domain}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-gray-500" />
              </button>
            </li>
          ))}
          {custom && (
            <li id={`${listId}-${results.length}`} role="option" aria-selected={active === results.length} data-index={results.length}>
              <button type="button" onMouseEnter={() => setActive(results.length)} onClick={() => onPick(custom)}
                className={`w-full flex items-center gap-3 rounded-xl px-2 py-2.5 text-left border border-dashed border-line ${active === results.length ? 'bg-accent/15' : ''}`}>
                <span className="w-9 h-9 rounded-xl bg-line flex items-center justify-center"><Plus className="w-4 h-4 text-gray-300" /></span>
                <span className="flex-1 min-w-0">
                  <span className="block font-medium truncate">Add “{custom.name}”</span>
                  <span className="block text-xs text-gray-500">Not in the list? Add it by hand</span>
                </span>
              </button>
            </li>
          )}
        </ul>
      )}
      {q.trim() && !results.length && <p className="text-sm text-gray-400 mt-3 px-1">No bank matches “{q.trim()}”. You can still add it by hand.</p>}
    </div>
  );
}

function highlight(name, q) {
  const t = q.trim();
  if (!t) return name;
  const i = name.toLowerCase().indexOf(t.toLowerCase());
  if (i < 0) return name;
  return <>{name.slice(0, i)}<mark className="bg-transparent text-accent font-semibold">{name.slice(i, i + t.length)}</mark>{name.slice(i + t.length)}</>;
}
