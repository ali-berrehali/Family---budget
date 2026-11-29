import React, { useMemo, useState } from 'react';
import { MapPin, Plus, Trash2, ExternalLink, Car, TrainFront, ChevronDown, Building2 } from 'lucide-react';
import { Settings, useDB } from '@/api/store';
import { formatMoney } from '@/components/domain/money';
import { affordability } from '@/components/domain/rentals';
import {
  PLACE_FREQ, PLACE_PRESETS, avgMilesToPlaces, directionsUrl, estimateDriveMinutes, formatMiles, geocode, matchScore, milesBetween,
} from '@/components/domain/geo';
import { Button, Card, Chip, Field, Input, SectionTitle, Sheet, confirmDialog } from '@/components/ui';
import { toCents } from '@/utils';

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

const LEVEL_CLS = { good: 'text-teal-400', stretch: 'text-amber-400', risky: 'text-rose-400' };

function shortAddress(a = '') {
  return a.split(',').slice(0, 2).join(',').trim();
}

/* ---------------- Places that matter ---------------- */

export function PlacesPanel() {
  const db = useDB();
  const places = db.settings.rentalPlaces || [];
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('Work');
  const [address, setAddress] = useState('');
  const [freq, setFreq] = useState('daily');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function start() {
    const used = new Set(places.map((p) => p.label));
    setLabel(PLACE_PRESETS.find((p) => !used.has(p)) || '');
    setAddress('');
    setFreq('daily');
    setError('');
    setOpen(true);
  }

  async function save(e) {
    e.preventDefault();
    if (!label.trim() || !address.trim()) return setError('Add a name and an address.');
    setBusy(true);
    setError('');
    try {
      const g = await geocode(address);
      if (!g) throw new Error('We could not find that address. Add the city and state, for example "500 Main St, Austin, TX".');
      const next = [...places, { id: newId(), label: label.trim(), address: address.trim(), freq, lat: g.lat, lon: g.lon }];
      Settings.update({ rentalPlaces: next });
      setOpen(false);
    } catch (err) {
      setError(err.message || 'Could not look up that address. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(p) {
    if (!(await confirmDialog(`Remove ${p.label}?`, { okText: 'Remove' }))) return;
    Settings.update({ rentalPlaces: places.filter((x) => x.id !== p.id) });
  }

  return (
    <Card>
      <SectionTitle action={<button onClick={start} className="text-xs text-accent flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Add place</button>}>
        Places that matter
      </SectionTitle>
      {places.length === 0 ? (
        <p className="text-sm text-gray-400 -mt-1">Add work, school, groceries and other places you go. We'll rank apartments by how close they are to all of them and find the area closest to everything.</p>
      ) : (
        <div className="divide-y divide-line -mt-1">
          {places.map((p) => (
            <div key={p.id} className="flex items-center gap-3 py-2.5">
              <span className="w-8 h-8 rounded-lg bg-teal-500/15 flex items-center justify-center"><MapPin className="w-4 h-4 text-teal-400" /></span>
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{p.label} <span className="text-[11px] text-gray-500 font-normal">· {PLACE_FREQ[p.freq]?.label || 'Weekly'}</span></p>
                <p className="text-xs text-gray-400 truncate">{p.address}</p>
              </div>
              <button onClick={() => remove(p)} aria-label={`Remove ${p.label}`} className="p-2 text-gray-500"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
        </div>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title="Add a place">
        <form onSubmit={save} className="space-y-4">
          <div className="flex gap-2 flex-wrap">
            {PLACE_PRESETS.map((p) => <Chip key={p} active={label === p} onClick={() => setLabel(p)}>{p}</Chip>)}
          </div>
          <Field label="Name"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Work" /></Field>
          <Field label="Address" hint="Street, city and state work best.">
            <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="500 Main St, Austin, TX" autoComplete="street-address" />
          </Field>
          <div>
            <p className="text-sm text-gray-400 mb-1.5">How often do you go?</p>
            <div className="flex gap-2">
              {Object.entries(PLACE_FREQ).map(([k, v]) => <Chip key={k} active={freq === k} onClick={() => setFreq(k)}>{v.label}</Chip>)}
            </div>
            <p className="text-[11px] text-gray-500 mt-1.5">Daily places count the most when ranking apartments.</p>
          </div>
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Finding address…' : 'Save place'}</Button>
        </form>
      </Sheet>
    </Card>
  );
}

/* ---------------- Compare apartments ---------------- */

const SORTS = [
  { id: 'best', label: 'Best match' },
  { id: 'price', label: 'Lowest rent' },
  { id: 'near', label: 'Closest' },
];

export function ComparePanel({ incomeCents }) {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const places = db.settings.rentalPlaces || [];
  const list = db.settings.rentalCandidates || [];
  const budgetCents = Math.round(incomeCents * 0.3);
  const [sort, setSort] = useState('best');
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ address: '', rent: '', beds: 2, url: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const rows = useMemo(() => {
    const out = list.map((c) => {
      const rentCents = toCents(c.rent);
      const avgMiles = places.length ? avgMilesToPlaces(c, places) : null;
      return {
        ...c,
        rentCents,
        avgMiles,
        afford: affordability(rentCents, incomeCents),
        score: matchScore({ rentCents, budgetCents, avgMiles }),
      };
    });
    const by = {
      best: (a, b) => (b.score ?? -1) - (a.score ?? -1) || a.rentCents - b.rentCents,
      price: (a, b) => a.rentCents - b.rentCents,
      near: (a, b) => (a.avgMiles ?? 1e9) - (b.avgMiles ?? 1e9) || a.rentCents - b.rentCents,
    };
    return out.sort(by[sort]);
  }, [list, places, incomeCents, budgetCents, sort]);

  async function save(e) {
    e.preventDefault();
    if (!form.address.trim()) return setError('Add the apartment address.');
    if (!(parseFloat(form.rent) > 0)) return setError('Add the monthly rent.');
    let url = form.url.trim();
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    setBusy(true);
    setError('');
    try {
      const g = await geocode(form.address);
      if (!g) throw new Error('We could not find that address. Add the city and state.');
      const item = { id: newId(), address: form.address.trim(), rent: parseFloat(form.rent), beds: form.beds, url, lat: g.lat, lon: g.lon, added: new Date().toISOString().slice(0, 10) };
      Settings.update({ rentalCandidates: [item, ...list].slice(0, 30) });
      setAdding(false);
      setForm({ address: '', rent: '', beds: form.beds, url: '' });
    } catch (err) {
      setError(err.message || 'Could not look up that address. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(c) {
    if (!(await confirmDialog('Remove this apartment?', { okText: 'Remove' }))) return;
    Settings.update({ rentalCandidates: list.filter((x) => x.id !== c.id) });
  }

  return (
    <Card>
      <SectionTitle action={<button onClick={() => { setError(''); setAdding(true); }} className="text-xs text-accent flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Add apartment</button>}>
        Compare apartments
      </SectionTitle>

      {list.length === 0 ? (
        <p className="text-sm text-gray-400 -mt-1">Paste the address and rent of apartments you find. We'll show what each costs against your budget and how far it is from your places, then rank them.</p>
      ) : (
        <>
          <div className="flex gap-2 mb-3 -mt-1">
            {SORTS.map((s) => <Chip key={s.id} active={sort === s.id} onClick={() => setSort(s.id)}>{s.label}</Chip>)}
          </div>
          {!places.length && <p className="text-[11px] text-gray-500 mb-2">Add places that matter above to rank by distance too.</p>}
          <div className="space-y-2">
            {rows.map((c, i) => {
              const expanded = openId === c.id;
              return (
                <div key={c.id} className="rounded-xl bg-primary border border-line" data-testid="candidate">
                  <button onClick={() => setOpenId(expanded ? null : c.id)} className="w-full flex items-center gap-3 px-3 py-3 text-left">
                    <span className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center shrink-0 ${i === 0 && sort === 'best' && c.score != null ? 'bg-teal-500 text-white' : 'bg-line text-gray-200'}`}>
                      {c.score != null ? <><span className="text-sm font-bold leading-none">{c.score}</span><span className="text-[9px] opacity-80">match</span></> : <Building2 className="w-4 h-4" />}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{shortAddress(c.address)}</p>
                      <p className="text-xs text-gray-400">
                        <span className="text-gray-100 font-semibold">{formatMoney(c.rentCents, sym)}</span>/mo
                        {c.afford && <span className={LEVEL_CLS[c.afford.level]}> · {Math.round(c.afford.pct * 100)}% of income</span>}
                        {c.avgMiles != null && <> · avg {formatMiles(c.avgMiles)}</>}
                        {c.beds > 0 && <> · {c.beds} bd</>}
                      </p>
                    </div>
                    <ChevronDown className={`w-4 h-4 text-gray-500 transition ${expanded ? 'rotate-180' : ''}`} />
                  </button>
                  {expanded && (
                    <div className="px-3 pb-3 space-y-2 border-t border-line pt-2">
                      {budgetCents > 0 && (
                        <p className="text-xs text-gray-400">
                          {c.rentCents <= budgetCents
                            ? `${formatMoney(budgetCents - c.rentCents, sym)} under your 30% budget of ${formatMoney(budgetCents, sym)}.`
                            : `${formatMoney(c.rentCents - budgetCents, sym)} over your 30% budget of ${formatMoney(budgetCents, sym)}.`}
                        </p>
                      )}
                      {places.map((p) => {
                        const mi = milesBetween(c, p);
                        return (
                          <div key={p.id} className="flex items-center gap-2 text-sm">
                            <span className="flex-1 truncate">{p.label}</span>
                            <span className="text-xs text-gray-400">{formatMiles(mi)} · ~{estimateDriveMinutes(mi)} min</span>
                            <a href={directionsUrl(c, p, 'driving')} target="_blank" rel="noopener noreferrer" aria-label={`Drive to ${p.label}`} className="p-1.5 rounded-lg bg-line"><Car className="w-3.5 h-3.5" /></a>
                            <a href={directionsUrl(c, p, 'transit')} target="_blank" rel="noopener noreferrer" aria-label={`Transit to ${p.label}`} className="p-1.5 rounded-lg bg-line"><TrainFront className="w-3.5 h-3.5" /></a>
                          </div>
                        );
                      })}
                      {places.length > 0 && <p className="text-[11px] text-gray-500">Distances are straight-line; times are rough. Tap the car or train for real directions.</p>}
                      <div className="flex gap-2 pt-1">
                        {c.url && (
                          <a href={c.url} target="_blank" rel="noopener noreferrer" className="flex-1 flex items-center justify-center gap-1.5 text-sm rounded-lg bg-line py-2">
                            <ExternalLink className="w-3.5 h-3.5" /> Open listing
                          </a>
                        )}
                        <button onClick={() => remove(c)} className="flex items-center justify-center gap-1.5 text-sm rounded-lg bg-line px-3 py-2 text-rose-300">
                          <Trash2 className="w-3.5 h-3.5" /> Remove
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add an apartment">
        <form onSubmit={save} className="space-y-4">
          <Field label="Address"><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="1200 Oak Ave, Austin, TX" /></Field>
          <Field label={`Monthly rent (${sym.trim()})`}>
            <Input inputMode="numeric" value={form.rent} onChange={(e) => setForm({ ...form, rent: e.target.value.replace(/[^0-9.]/g, '') })} placeholder="1650" />
          </Field>
          <div>
            <p className="text-sm text-gray-400 mb-1.5">Bedrooms</p>
            <div className="flex gap-2">
              {[[0, 'Studio'], [1, '1'], [2, '2'], [3, '3'], [4, '4+']].map(([v, l]) => (
                <Chip key={v} active={form.beds === v} onClick={() => setForm({ ...form, beds: v })}>{l}</Chip>
              ))}
            </div>
          </div>
          <Field label="Listing link (optional)"><Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="zillow.com/…" inputMode="url" /></Field>
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Finding address…' : 'Add to compare'}</Button>
        </form>
      </Sheet>
    </Card>
  );
}
