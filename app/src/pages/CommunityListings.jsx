import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Plus, X, Phone, Mail, MessageSquare, Flag, BedDouble, Bath, PawPrint, MapPin, Car, TrainFront, ShieldAlert, RefreshCw, Trash2, ImageOff } from 'lucide-react';
import { useDB } from '@/api/store';
import { formatMoney } from '@/components/domain/money';
import { affordability } from '@/components/domain/rentals';
import { avgMilesToPlaces, directionsUrl, estimateDriveMinutes, formatMiles, geocode, matchScore, milesBetween } from '@/components/domain/geo';
import { Button, Card, Chip, Field, Input, SectionTitle, Sheet, Textarea, Toggle, confirmDialog } from '@/components/ui';
import {
  createListing, deleteListing, fetchMine, getMine, isMine, photoUrl, renewListing, reportListing, resizePhoto, searchListings, uploadPhoto,
} from '@/sync/listings';

const LEVEL_CLS = { good: 'text-teal-400', stretch: 'text-amber-400', risky: 'text-rose-400' };
const SORTS = [
  { id: 'best', label: 'Best match' },
  { id: 'price', label: 'Lowest rent' },
  { id: 'near', label: 'Closest' },
  { id: 'new', label: 'Newest' },
];
const bedsLabel = (b) => (b === 0 ? 'Studio' : `${b} bd`);
const daysAgo = (iso) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`;
};

function Gallery({ photos, alt, tall }) {
  const [broken, setBroken] = useState({});
  if (!photos?.length) return <div className={`${tall ? 'aspect-[4/3]' : 'aspect-[16/10]'} bg-line flex items-center justify-center`}><ImageOff className="w-6 h-6 text-gray-500" /></div>;
  return (
    <div className={`relative ${tall ? 'aspect-[4/3]' : 'aspect-[16/10]'} bg-line`}>
      <div className="absolute inset-0 flex overflow-x-auto snap-x snap-mandatory no-scrollbar">
        {photos.map((p, i) => (
          <div key={p} className="w-full h-full shrink-0 snap-center">
            {broken[p] ? <div className="w-full h-full flex items-center justify-center"><ImageOff className="w-6 h-6 text-gray-500" /></div> : (
              <img src={photoUrl(p)} alt={`${alt} photo ${i + 1}`} loading="lazy" className="w-full h-full object-cover" onError={() => setBroken((b) => ({ ...b, [p]: true }))} />
            )}
          </div>
        ))}
      </div>
      {photos.length > 1 && <span className="absolute bottom-2 right-2 text-[11px] bg-black/60 text-white rounded-full px-2 py-0.5">{photos.length} photos</span>}
    </div>
  );
}

export default function CommunityListings({ query, incomeCents, autoPost, onPostOpened }) {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const places = db.settings.rentalPlaces || [];
  const budgetCents = Math.round(incomeCents * 0.3);
  const [state, setState] = useState({ loading: false, error: '', items: null });
  const [sort, setSort] = useState('best');
  const [radius, setRadius] = useState(15);
  const [open, setOpen] = useState(null);
  const [posting, setPosting] = useState(false);
  useEffect(() => { if (autoPost) { setPosting(true); onPostOpened?.(); } }, [autoPost]); // eslint-disable-line react-hooks/exhaustive-deps
  const [mineTick, setMineTick] = useState(0);

  async function load() {
    if (!query) return;
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const items = await searchListings({ lat: query.lat, lon: query.lon, radius, maxPriceCents: query.maxRentCents, minBeds: query.beds });
      setState({ loading: false, error: '', items });
    } catch (e) {
      setState({ loading: false, error: e.message, items: null });
    }
  }
  useEffect(() => { load(); }, [query, radius]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    const out = (state.items || []).map((l) => {
      const avgMiles = places.length ? avgMilesToPlaces(l, places) : null;
      return { ...l, avgMiles, afford: affordability(l.price_cents, incomeCents), score: matchScore({ rentCents: l.price_cents, budgetCents, avgMiles: avgMiles ?? l.miles }) };
    });
    const by = {
      best: (a, b) => (b.score ?? -1) - (a.score ?? -1),
      price: (a, b) => a.price_cents - b.price_cents,
      near: (a, b) => (a.avgMiles ?? a.miles ?? 1e9) - (b.avgMiles ?? b.miles ?? 1e9),
      new: (a, b) => b.created_at.localeCompare(a.created_at),
    };
    return out.sort(by[sort]);
  }, [state.items, places, incomeCents, budgetCents, sort]);

  return (
    <>
      <Card>
        <SectionTitle action={<button onClick={() => setPosting(true)} className="text-xs text-accent flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Post a rental</button>}>
          Rentals posted in the app
        </SectionTitle>
        {!query ? (
          <p className="text-sm text-gray-400 -mt-1">Search above to see homes posted by owners and renters near you, with photos and prices. Have a place for rent? Post it free.</p>
        ) : (
          <>
            <p className="text-xs text-gray-400 -mt-2 mb-3">Within {radius} miles of {query.label}{query.maxRentCents ? ` · up to ${formatMoney(query.maxRentCents, sym)}` : ''}{query.beds ? ` · ${query.beds}+ bd` : ''}</p>
            {state.loading && <p className="text-sm text-gray-400">Loading rentals…</p>}
            {state.error && <div className="text-sm text-rose-400 flex items-center gap-2">{state.error} <button onClick={load} className="underline">Retry</button></div>}
            {state.items && rows.length === 0 && (
              <div className="text-sm text-gray-400 space-y-2">
                <p>No rentals posted here yet. The big sites above have more, and you can be the first to post one here.</p>
                {radius < 50 && <button onClick={() => setRadius(radius < 30 ? 30 : 50)} className="text-accent text-sm">Look farther ({radius < 30 ? 30 : 50} miles)</button>}
              </div>
            )}
            {rows.length > 0 && (
              <>
                <div className="flex gap-2 mb-3 overflow-x-auto no-scrollbar -mx-4 px-4">
                  {SORTS.map((s) => <Chip key={s.id} active={sort === s.id} onClick={() => setSort(s.id)}>{s.label}</Chip>)}
                </div>
                <div className="space-y-3">
                  {rows.map((l) => (
                    <div key={l.id} data-testid="listing" className="rounded-2xl overflow-hidden bg-primary border border-line">
                      <button className="block w-full text-left" onClick={() => setOpen(l)}>
                        <Gallery photos={l.photos} alt={l.title} />
                        <div className="p-3">
                          <div className="flex items-start gap-2">
                            <div className="flex-1 min-w-0">
                              <p className="text-lg font-bold">{formatMoney(l.price_cents, sym)}<span className="text-xs font-normal text-gray-400">/mo</span></p>
                              <p className="text-sm truncate">{l.title}</p>
                            </div>
                            {l.score != null && <span className="text-xs font-semibold bg-teal-500/15 text-teal-300 rounded-full px-2 py-1">{l.score} match</span>}
                          </div>
                          <p className="text-xs text-gray-400 mt-1">
                            {bedsLabel(l.beds)} · {Number(l.baths)} ba{l.city ? ` · ${l.city}` : ''}{l.miles != null ? ` · ${formatMiles(l.miles)} away` : ''}
                          </p>
                          <p className="text-xs mt-0.5">
                            {l.afford && <span className={LEVEL_CLS[l.afford.level]}>{Math.round(l.afford.pct * 100)}% of income</span>}
                            {l.avgMiles != null && <span className="text-gray-400"> · avg {formatMiles(l.avgMiles)} to your places</span>}
                          </p>
                        </div>
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </Card>

      <MyListings tick={mineTick} sym={sym} onChange={() => { setMineTick((n) => n + 1); load(); }} />

      <ListingSheet listing={open} onClose={() => setOpen(null)} sym={sym} places={places} budgetCents={budgetCents} incomeCents={incomeCents} />
      <PostSheet open={posting} onClose={() => setPosting(false)} sym={sym} onPosted={() => { setPosting(false); setMineTick((n) => n + 1); load(); }} />
    </>
  );
}

/* ---------------- Detail ---------------- */

function ListingSheet({ listing: l, onClose, sym, places, budgetCents, incomeCents }) {
  const [reporting, setReporting] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { setReporting(false); setMsg(''); }, [l]);
  if (!l) return null;
  const afford = affordability(l.price_cents, incomeCents);
  const tel = l.contact_phone.replace(/[^0-9+]/g, '');

  async function report(reason) {
    try {
      await reportListing(l.id, reason);
      setMsg('Thanks. We hide a rental after a few reports.');
      setReporting(false);
    } catch (e) {
      setMsg(e.message);
    }
  }

  return (
    <Sheet open onClose={onClose} title={formatMoney(l.price_cents, sym) + ' / month'}>
      <div className="-mx-5 -mt-1 mb-4"><Gallery photos={l.photos} alt={l.title} tall /></div>
      <h4 className="font-bold text-lg">{l.title}</h4>
      <p className="text-sm text-gray-400 flex items-center gap-1 mt-0.5"><MapPin className="w-3.5 h-3.5" /> {l.address}</p>
      <div className="flex gap-3 text-sm text-gray-300 mt-2">
        <span className="flex items-center gap-1"><BedDouble className="w-4 h-4" /> {bedsLabel(l.beds)}</span>
        <span className="flex items-center gap-1"><Bath className="w-4 h-4" /> {Number(l.baths)} ba</span>
        {l.pets && <span className="flex items-center gap-1"><PawPrint className="w-4 h-4" /> Pets OK</span>}
      </div>
      {afford && (
        <p className={`text-sm mt-3 ${LEVEL_CLS[afford.level]}`}>
          {Math.round(afford.pct * 100)}% of your income · {l.price_cents <= budgetCents ? `${formatMoney(budgetCents - l.price_cents, sym)} under` : `${formatMoney(l.price_cents - budgetCents, sym)} over`} your 30% budget
        </p>
      )}
      {l.description && <p className="text-sm text-gray-200 mt-3 whitespace-pre-line">{l.description}</p>}

      {places.length > 0 && (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-semibold">Distance to your places</p>
          {places.map((p) => {
            const mi = milesBetween(l, p);
            return (
              <div key={p.id} className="flex items-center gap-2 text-sm">
                <span className="flex-1 truncate">{p.label}</span>
                <span className="text-xs text-gray-400">{formatMiles(mi)} · ~{estimateDriveMinutes(mi)} min</span>
                <a href={directionsUrl(l, p, 'driving')} target="_blank" rel="noopener noreferrer" aria-label={`Drive to ${p.label}`} className="p-1.5 rounded-lg bg-line"><Car className="w-3.5 h-3.5" /></a>
                <a href={directionsUrl(l, p, 'transit')} target="_blank" rel="noopener noreferrer" aria-label={`Transit to ${p.label}`} className="p-1.5 rounded-lg bg-line"><TrainFront className="w-3.5 h-3.5" /></a>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2 mt-5">
        {tel && <a href={`tel:${tel}`} className="flex flex-col items-center gap-1 rounded-xl bg-accent text-white py-2.5 text-sm"><Phone className="w-4 h-4" /> Call</a>}
        {tel && <a href={`sms:${tel}`} className="flex flex-col items-center gap-1 rounded-xl bg-line py-2.5 text-sm"><MessageSquare className="w-4 h-4" /> Text</a>}
        {l.contact_email && <a href={`mailto:${l.contact_email}?subject=${encodeURIComponent('About your rental: ' + l.title)}`} className="flex flex-col items-center gap-1 rounded-xl bg-line py-2.5 text-sm"><Mail className="w-4 h-4" /> Email</a>}
      </div>

      <div className="mt-4 rounded-xl bg-amber-500/10 px-3 py-2.5 flex gap-2">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="text-xs text-gray-300">Posted by a community member {daysAgo(l.created_at).toLowerCase()}. See the home in person before paying anything, and never wire money or pay with gift cards.</p>
      </div>

      {msg && <p className="text-sm text-teal-300 mt-3">{msg}</p>}
      {!isMine(l.id) && !msg && (reporting ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {['Looks like a scam', 'Already rented', 'Wrong info', 'Offensive'].map((r) => <Chip key={r} onClick={() => report(r)}>{r}</Chip>)}
          <Chip onClick={() => setReporting(false)}>Cancel</Chip>
        </div>
      ) : (
        <button onClick={() => setReporting(true)} className="mt-3 text-xs text-gray-500 flex items-center gap-1"><Flag className="w-3.5 h-3.5" /> Report this rental</button>
      ))}
    </Sheet>
  );
}

/* ---------------- Post ---------------- */

const EMPTY = { title: '', rent: '', beds: 1, baths: 1, pets: false, address: '', description: '', phone: '', email: '' };

function PostSheet({ open, onClose, onPosted, sym }) {
  const [f, setF] = useState(EMPTY);
  const [photos, setPhotos] = useState([]); // { file, preview }
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  useEffect(() => { if (open) { setError(''); setBusy(''); } }, [open]);
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.preview)), []); // eslint-disable-line react-hooks/exhaustive-deps

  function addFiles(list) {
    const imgs = [...list].filter((x) => x.type.startsWith('image/'));
    setPhotos((cur) => [...cur, ...imgs.map((file) => ({ file, preview: URL.createObjectURL(file) }))].slice(0, 8));
  }
  function removePhoto(i) {
    setPhotos((cur) => { URL.revokeObjectURL(cur[i].preview); return cur.filter((_, j) => j !== i); });
  }

  async function submit(e) {
    e.preventDefault();
    const rent = parseFloat(f.rent);
    if (!photos.length) return setError('Add at least one photo.');
    if (f.title.trim().length < 3) return setError('Add a short title, like "Sunny 2-bedroom near downtown".');
    if (!(rent >= 100)) return setError('Add the monthly rent.');
    if (!f.address.trim()) return setError('Add the address.');
    if (!f.phone.trim() && !f.email.trim()) return setError('Add a phone number or email so renters can reach you.');
    setError('');
    try {
      setBusy('Checking the address…');
      const g = await geocode(f.address);
      if (!g) throw new Error('We could not find that address. Add the city and state.');
      const paths = [];
      for (let i = 0; i < photos.length; i++) {
        setBusy(`Uploading photo ${i + 1} of ${photos.length}…`);
        paths.push(await uploadPhoto(await resizePhoto(photos[i].file)));
      }
      setBusy('Posting…');
      await createListing({
        title: f.title.trim(), price_cents: Math.round(rent * 100), beds: f.beds, baths: f.baths, pets: f.pets,
        address: f.address.trim(), city: g.city, state: g.state, zip: g.zip, lat: g.lat, lon: g.lon,
        description: f.description.trim(), contact_phone: f.phone.trim(), contact_email: f.email.trim(), photos: paths,
      });
      photos.forEach((p) => URL.revokeObjectURL(p.preview));
      setPhotos([]);
      setF(EMPTY);
      onPosted();
    } catch (err) {
      setError(err.message || 'Could not post. Try again.');
    } finally {
      setBusy('');
    }
  }

  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title="Post a rental">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <p className="text-sm text-gray-400 mb-1.5">Photos (up to 8)</p>
          <div className="grid grid-cols-4 gap-2">
            {photos.map((p, i) => (
              <div key={p.preview} className="relative aspect-square rounded-lg overflow-hidden bg-line">
                <img src={p.preview} alt={`Selected photo ${i + 1}`} className="w-full h-full object-cover" />
                <button type="button" onClick={() => removePhoto(i)} aria-label={`Remove photo ${i + 1}`} className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 flex items-center justify-center"><X className="w-3.5 h-3.5 text-white" /></button>
              </div>
            ))}
            {photos.length < 8 && (
              <button type="button" onClick={() => fileRef.current?.click()} className="aspect-square rounded-lg border border-dashed border-line flex flex-col items-center justify-center text-gray-400 text-xs gap-1">
                <Camera className="w-5 h-5" /> Add
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden data-testid="photo-input" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        </div>
        <Field label="Title"><Input value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Sunny 2-bedroom near downtown" /></Field>
        <Field label={`Monthly rent (${sym.trim()})`}>
          <Input inputMode="numeric" value={f.rent} onChange={(e) => setF({ ...f, rent: e.target.value.replace(/[^0-9]/g, '') })} placeholder="1650" />
        </Field>
        <div>
          <p className="text-sm text-gray-400 mb-1.5">Bedrooms</p>
          <div className="flex gap-2">{[[0, 'Studio'], [1, '1'], [2, '2'], [3, '3'], [4, '4+']].map(([v, l]) => <Chip key={v} active={f.beds === v} onClick={() => setF({ ...f, beds: v })}>{l}</Chip>)}</div>
        </div>
        <div>
          <p className="text-sm text-gray-400 mb-1.5">Bathrooms</p>
          <div className="flex gap-2">{[1, 1.5, 2, 2.5, 3].map((v) => <Chip key={v} active={f.baths === v} onClick={() => setF({ ...f, baths: v })}>{v === 3 ? '3+' : v}</Chip>)}</div>
        </div>
        <Toggle checked={f.pets} onChange={(v) => setF({ ...f, pets: v })} label="Pets allowed" />
        <Field label="Address" hint="Street, city and state. Renters see it so they can check the distance.">
          <Input value={f.address} maxLength={160} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="1200 Oak Ave, Austin, TX" />
        </Field>
        <Field label="Description (optional)"><Textarea rows={3} maxLength={1500} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Move-in date, utilities, parking, lease length…" /></Field>
        <Field label="Phone"><Input type="tel" value={f.phone} maxLength={30} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="(512) 555-0100" /></Field>
        <Field label="Email"><Input type="email" value={f.email} maxLength={120} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="you@example.com" /></Field>
        <p className="text-[11px] text-gray-500">Your listing is public for 30 days and you can renew or remove it from this phone. By posting you confirm you can rent this home and that you follow Fair Housing rules.</p>
        {error && <p className="text-sm text-rose-400">{error}</p>}
        <Button type="submit" className="w-full" disabled={!!busy}>{busy || 'Post rental'}</Button>
      </form>
    </Sheet>
  );
}

/* ---------------- My listings ---------------- */

function MyListings({ tick, sym, onChange }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const has = getMine().length > 0;

  useEffect(() => {
    if (!has) { setItems([]); return; }
    fetchMine().then(setItems).catch((e) => setError(e.message));
  }, [tick, has]);

  if (!has || !items?.length) return error ? <Card><p className="text-sm text-rose-400">{error}</p></Card> : null;

  async function renew(l) {
    try { await renewListing(l.id); onChange(); } catch (e) { setError(e.message); }
  }
  async function remove(l) {
    if (!(await confirmDialog('Remove this rental? It disappears for everyone.', { okText: 'Remove' }))) return;
    try { await deleteListing(l.id); onChange(); } catch (e) { setError(e.message); }
  }

  return (
    <Card>
      <SectionTitle>My posted rentals</SectionTitle>
      <div className="space-y-2 -mt-1">
        {items.map((l) => {
          const status = l.hidden ? ['Hidden after reports', 'text-rose-400'] : l.expired ? ['Expired', 'text-amber-400'] : [`Live until ${new Date(l.expires_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`, 'text-teal-400'];
          return (
            <div key={l.id} className="flex items-center gap-3 rounded-xl bg-primary border border-line p-2" data-testid="my-listing">
              <div className="w-14 h-14 rounded-lg overflow-hidden bg-line shrink-0">{l.photos?.[0] && <img src={photoUrl(l.photos[0])} alt="" className="w-full h-full object-cover" />}</div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{l.title}</p>
                <p className="text-xs text-gray-400">{formatMoney(l.price_cents, sym)}/mo · <span className={status[1]}>{status[0]}</span></p>
              </div>
              <button onClick={() => renew(l)} aria-label="Renew for 30 days" className="p-2 rounded-lg bg-line"><RefreshCw className="w-4 h-4" /></button>
              <button onClick={() => remove(l)} aria-label="Remove rental" className="p-2 rounded-lg bg-line text-rose-300"><Trash2 className="w-4 h-4" /></button>
            </div>
          );
        })}
      </div>
      {error && <p className="text-sm text-rose-400 mt-2">{error}</p>}
    </Card>
  );
}
