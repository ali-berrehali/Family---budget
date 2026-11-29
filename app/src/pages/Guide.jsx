import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, Info, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/ui';
import guide from '@/guide/guide.json';

// Visual guide: real screenshots of the app (with a fictional example household) and numbered callouts.
// Tap a number on the screen or in the list to highlight that part.
const img = (name) => `./guide/${name}.webp`;

function Screen({ s }) {
  const [active, setActive] = useState(null);
  const notes = Object.entries(s.notes).filter(([n]) => s.boxes.some((b) => String(b.n) === n));
  return (
    <figure className="bg-card border border-line rounded-3xl p-3">
      <div className="relative mx-auto rounded-[22px] overflow-hidden border border-line bg-[#0a0e27]" style={{ maxWidth: 300, aspectRatio: '390 / 844' }}>
        <img src={img(s.img)} alt={s.caption} loading="lazy" decoding="async" className="w-full h-full object-cover" />
        {s.boxes.map((b) => {
          const on = active === String(b.n);
          return (
            <button key={b.n} type="button" onClick={() => setActive(on ? null : String(b.n))} aria-label={`${b.n}. ${s.notes[b.n][0]}`}
              className={`absolute rounded-lg border-2 transition ${on ? 'border-teal-300 bg-teal-300/15 shadow-[0_0_0_4px_rgba(94,234,212,.25)]' : active ? 'border-teal-400/30' : 'border-teal-400/80'}`}
              style={{ left: `calc(${b.x}% - 3px)`, top: `calc(${b.y}% - 3px)`, width: `calc(${b.w}% + 6px)`, height: `calc(${b.h}% + 6px)` }}>
              <span className={`absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center text-[#04201d] ${on ? 'bg-white' : 'bg-teal-400'}`}>{b.n}</span>
            </button>
          );
        })}
      </div>
      <figcaption className="text-xs uppercase tracking-wider text-accent font-semibold text-center mt-3">{s.caption}</figcaption>
      {notes.length > 0 && (
        <ol className="mt-2 space-y-1">
          {notes.map(([n, [t, d]]) => (
            <li key={n}>
              <button type="button" onClick={() => setActive(active === n ? null : n)} className={`w-full text-left flex gap-3 rounded-xl px-2 py-2 transition ${active === n ? 'bg-teal-500/15' : ''}`}>
                <span className="w-6 h-6 shrink-0 rounded-full bg-teal-500/15 text-teal-400 text-xs font-bold flex items-center justify-center">{n}</span>
                <span className="text-sm leading-snug"><b className="font-semibold">{t}</b>{d && <span className="text-gray-400"> {d}</span>}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </figure>
  );
}

const STATUS_CLS = { manual: 'bg-line text-gray-300', connected: 'bg-teal-500/15 text-teal-300', pending: 'bg-sky-500/15 text-sky-300', reconnect: 'bg-amber-500/15 text-amber-300', failed: 'bg-rose-500/15 text-rose-300' };

function Section({ s }) {
  return (
    <section id={`g-${s.id}`} className="scroll-mt-28 space-y-4">
      <div>
        <p className="text-xs font-bold tracking-widest uppercase text-accent">{s.num} · {s.kicker}</p>
        <h2 className="text-xl font-bold mt-1">{s.title}</h2>
        <p className="text-sm text-gray-400 mt-1">{s.lede}</p>
      </div>
      {s.flow && (
        <div>
          <p className="text-sm font-semibold mb-2">First-time setup, step by step</p>
          <div className="flex gap-3 overflow-x-auto no-scrollbar snap-x -mx-4 px-4 pb-1">
            {s.flow.map((f) => <div key={f.img} className="snap-start shrink-0 w-[78%]"><Screen s={f} /></div>)}
          </div>
        </div>
      )}
      {s.cats && (
        <div className="flex flex-wrap gap-2">
          {s.cats.map(([e, l, c]) => <span key={l} className="px-3 py-1.5 rounded-xl bg-card border border-line text-sm font-medium" style={{ borderLeft: `4px solid ${c}` }}>{e} {l}</span>)}
        </div>
      )}
      {s.honest && (
        <div className="flex gap-3 rounded-2xl p-4 bg-amber-500/10 border border-amber-500/30">
          <Info className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <p className="text-sm text-gray-300">{s.honest}</p>
        </div>
      )}
      <div className="space-y-3">{(s.screens || []).map((x) => <Screen key={s.id + x.img} s={x} />)}</div>
      {s.statuses && (
        <div className="bg-card border border-line rounded-2xl p-4">
          <p className="font-semibold mb-3">Connection statuses</p>
          <ul className="space-y-3">
            {s.statuses.map(([l, d, k, live]) => (
              <li key={k} className={live ? '' : 'opacity-70'}>
                <span className={`text-[11px] px-2 py-0.5 rounded-full ${STATUS_CLS[k]}`}>{l}</span>
                <p className="text-sm text-gray-400 mt-1">{d}</p>
              </li>
            ))}
          </ul>
          <p className="text-xs text-gray-500 mt-3 border-t border-line pt-3">{s.statusNote}</p>
        </div>
      )}
      {s.ways && (
        <div className="bg-card border border-line rounded-2xl p-4 space-y-3">
          <p className="font-semibold">Three ways to get it</p>
          {s.ways.map(([t, d]) => <p key={t} className="text-sm"><b>{t}.</b> <span className="text-gray-400">{d}</span></p>)}
          <a href={guide.apk} className="flex items-center justify-between rounded-xl px-3 py-2.5 bg-teal-500/15 text-teal-400 text-sm font-semibold">Download the Android app <ChevronRight className="w-4 h-4" /></a>
        </div>
      )}
      {s.points && (
        <div className="grid grid-cols-2 gap-2">
          {s.points.map(([t, d]) => (
            <div key={t} className="bg-card border border-line rounded-2xl p-3">
              <p className="text-sm font-semibold flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" />{t}</p>
              <p className="text-xs text-gray-400 mt-1 leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function Guide() {
  const { search } = useLocation();
  const [current, setCurrent] = useState(guide.sections[0].id);
  const navRef = useRef(null);

  useEffect(() => {
    const id = new URLSearchParams(search).get('s');
    if (id) setTimeout(() => document.getElementById(`g-${id}`)?.scrollIntoView(), 50);
  }, [search]);

  useEffect(() => {
    const io = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setCurrent(vis.target.id.slice(2));
    }, { rootMargin: '-120px 0px -60% 0px' });
    guide.sections.forEach((s) => { const el = document.getElementById(`g-${s.id}`); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const nav = navRef.current; const chip = nav?.querySelector(`[data-id="${current}"]`);
    if (nav && chip) nav.scrollTo({ left: chip.offsetLeft - nav.clientWidth / 2 + chip.clientWidth / 2, behavior: 'smooth' });
  }, [current]);

  return (
    <div>
      <PageHeader title="Visual guide" subtitle="How Family Budget works, screen by screen" />
      <div className="px-4">
        <div className="rounded-3xl p-5 bg-gradient-to-br from-teal-500 to-teal-700">
          <p className="text-sm text-teal-50/90">Welcome to Family Budget</p>
          <p className="text-2xl font-bold mt-1 leading-tight">{guide.tagline}</p>
          <p className="text-sm text-teal-50 mt-2">Tap any number on a screen to see what it does. The household shown is a made-up example.</p>
        </div>
      </div>
      <nav ref={navRef} className="sticky top-[env(safe-area-inset-top)] z-30 bg-primary/95 backdrop-blur mt-4 py-2 flex gap-2 overflow-x-auto no-scrollbar px-4" aria-label="Guide sections">
        {guide.sections.map((s) => (
          <a key={s.id} data-id={s.id} href={`#g-${s.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`g-${s.id}`)?.scrollIntoView({ behavior: 'smooth' }); }}
            className={`shrink-0 text-xs px-3 py-1.5 rounded-full border whitespace-nowrap ${current === s.id ? 'bg-accent border-accent text-white' : 'bg-card border-line text-gray-300'}`}>
            {s.num} {s.kicker}
          </a>
        ))}
      </nav>
      <div className="px-4 pt-4 pb-10 space-y-10">
        {guide.sections.map((s) => <Section key={s.id} s={s} />)}
        <div className="text-center space-y-3">
          <Link to="/" className="inline-flex items-center gap-1 rounded-full px-5 py-3 bg-teal-500 text-white font-semibold">Go to my budget <ChevronRight className="w-4 h-4" /></Link>
          <a href="./Family-Budget-Catalog.pdf" target="_blank" rel="noopener" className="block text-sm text-accent">Download the full catalog (PDF)</a>
          <p className="text-xs text-gray-500">Screens are from the current version of the app. Names and amounts are fictional examples.</p>
        </div>
      </div>
    </div>
  );
}
