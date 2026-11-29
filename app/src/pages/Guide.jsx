import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Info, ShieldCheck, List, FileDown, Smartphone } from 'lucide-react';
import { PageHeader } from '@/components/ui';
import guide from '@/guide/guide.json';

// Visual guide: real screenshots of the app (with a fictional example household) and numbered callouts.
// A contents page lists the ten sections; each section is its own page with Previous / Next buttons.
const img = (name) => `./guide/${name}.webp`;
const SECTIONS = guide.sections;
const count = (s) => (s.flow || []).length + s.screens.length;

// One complete phone screen with tappable numbered boxes and the matching list underneath.
function Screen({ s, label }) {
  const [active, setActive] = useState(null);
  useEffect(() => setActive(null), [s.img]);
  const notes = Object.entries(s.notes).filter(([n]) => s.boxes.some((b) => String(b.n) === n));
  return (
    <figure className="bg-card border border-line rounded-3xl overflow-hidden">
      <figcaption className="flex items-center justify-between gap-3 px-4 pt-4">
        <span className="font-semibold">{s.caption}</span>
        {label && <span className="text-xs text-gray-400 shrink-0">{label}</span>}
      </figcaption>
      <div className="px-4 pt-3">
        <div className="relative mx-auto rounded-[26px] overflow-hidden border-4 border-[#1f2747] bg-[#0a0e27] shadow-xl shadow-black/30" style={{ maxWidth: 290, aspectRatio: '390 / 844' }}>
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
      </div>
      {notes.length > 0 && (
        <ol className="p-3 pt-4 space-y-1">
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

// First-time setup: one full screen at a time, with step tabs and Previous / Next.
function Flow({ flow }) {
  const [i, setI] = useState(0);
  const f = flow[i];
  return (
    <div className="space-y-3">
      <p className="font-semibold">First-time setup in {flow.length} steps</p>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${flow.length}, minmax(0, 1fr))` }}>
        {flow.map((x, k) => (
          <button key={x.img} type="button" onClick={() => setI(k)} aria-pressed={k === i}
            className={`rounded-xl py-2 text-xs font-semibold border ${k === i ? 'bg-accent border-accent text-white' : 'bg-card border-line text-gray-300'}`}>
            Step {k + 1}
          </button>
        ))}
      </div>
      <Screen s={f} label={`Step ${i + 1} of ${flow.length}`} />
      <div className="flex gap-2">
        <button type="button" disabled={i === 0} onClick={() => setI(i - 1)} className="flex-1 rounded-xl py-2.5 text-sm font-semibold bg-card border border-line disabled:opacity-40">Previous step</button>
        <button type="button" disabled={i === flow.length - 1} onClick={() => setI(i + 1)} className="flex-1 rounded-xl py-2.5 text-sm font-semibold bg-teal-500/15 text-teal-400 disabled:opacity-40">Next step</button>
      </div>
    </div>
  );
}

const STATUS_CLS = { manual: 'bg-line text-gray-300', connected: 'bg-teal-500/15 text-teal-300', pending: 'bg-sky-500/15 text-sky-300', reconnect: 'bg-amber-500/15 text-amber-300', failed: 'bg-rose-500/15 text-rose-300' };

function Extras({ s }) {
  return (
    <>
      {s.cats && (
        <div className="bg-card border border-line rounded-3xl p-4">
          <p className="font-semibold mb-3">Built-in categories</p>
          <div className="flex flex-wrap gap-2">
            {s.cats.map(([e, l, c]) => <span key={l} className="px-3 py-1.5 rounded-xl bg-primary border border-line text-sm font-medium" style={{ borderLeft: `4px solid ${c}` }}>{e} {l}</span>)}
          </div>
        </div>
      )}
      {s.statuses && (
        <div className="bg-card border border-line rounded-3xl p-4">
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
        <div className="bg-card border border-line rounded-3xl p-4 space-y-3">
          <p className="font-semibold">Three ways to get it</p>
          {s.ways.map(([t, d]) => <p key={t} className="text-sm"><b>{t}.</b> <span className="text-gray-400">{d}</span></p>)}
          <a href={guide.apk} className="flex items-center justify-between rounded-xl px-3 py-2.5 bg-teal-500/15 text-teal-400 text-sm font-semibold"><span className="flex items-center gap-2"><Smartphone className="w-4 h-4" />Download the Android app</span><ChevronRight className="w-4 h-4" /></a>
        </div>
      )}
      {s.points && (
        <div className="bg-card border border-line rounded-3xl p-4">
          <p className="font-semibold mb-3">What we promise</p>
          <ul className="space-y-3">
            {s.points.map(([t, d]) => (
              <li key={t} className="flex gap-3">
                <ShieldCheck className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" />
                <p className="text-sm"><b className="font-semibold">{t}.</b> <span className="text-gray-400">{d}</span></p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function Contents() {
  return (
    <div>
      <PageHeader title="Visual guide" subtitle="How Family Budget works, screen by screen" />
      <div className="px-4 pb-10 space-y-4">
        <div className="rounded-3xl p-5 bg-gradient-to-br from-teal-500 to-teal-700 text-white">
          <p className="text-sm text-teal-50/90">Welcome to Family Budget</p>
          <p className="text-2xl font-bold mt-1 leading-tight">{guide.tagline}</p>
          <p className="text-sm text-teal-50 mt-2">Ten short sections with real screens. Tap any number on a screen to see what it does.</p>
          <Link to={`/guide?s=${SECTIONS[0].id}`} className="mt-4 inline-flex items-center gap-1 rounded-full px-4 py-2 bg-white text-teal-700 text-sm font-semibold">Start the tour <ChevronRight className="w-4 h-4" /></Link>
        </div>
        <p className="text-xs font-bold tracking-widest uppercase text-gray-400 pt-2">Contents</p>
        <ol className="space-y-2">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <Link to={`/guide?s=${s.id}`} className="flex items-center gap-3 bg-card border border-line rounded-2xl p-3 active:scale-[.99] transition">
                <span className="w-10 h-10 shrink-0 rounded-xl bg-teal-500/15 text-teal-400 font-bold flex items-center justify-center">{s.num}</span>
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold leading-snug">{s.title}</span>
                  <span className="block text-xs text-gray-400 mt-0.5">{s.kicker} · {count(s)} screens</span>
                </span>
                <ChevronRight className="w-5 h-5 text-gray-500 shrink-0" />
              </Link>
            </li>
          ))}
        </ol>
        <a href="./Family-Budget-Catalog.pdf" target="_blank" rel="noopener" className="flex items-center gap-3 bg-card border border-line rounded-2xl p-3">
          <span className="w-10 h-10 shrink-0 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center"><FileDown className="w-5 h-5" /></span>
          <span className="flex-1"><span className="block font-semibold">Full catalog (PDF)</span><span className="block text-xs text-gray-400">Every section on printable pages</span></span>
          <ChevronRight className="w-5 h-5 text-gray-500" />
        </a>
        <p className="text-xs text-gray-500 text-center pt-2">Screens are from the current version of the app. The household, names and amounts are made-up examples.</p>
      </div>
    </div>
  );
}

function SectionPage({ idx }) {
  const navigate = useNavigate();
  const s = SECTIONS[idx];
  const prev = SECTIONS[idx - 1];
  const next = SECTIONS[idx + 1];
  const go = (x) => navigate(`/guide?s=${x.id}`, { replace: true });
  const toContents = () => navigate('/guide', { replace: true });
  const total = s.screens.length;
  return (
    <div>
      <header className="flex items-center gap-3 px-4 pt-6 pb-3">
        <button onClick={toContents} className="w-10 h-10 rounded-full bg-card border border-line flex items-center justify-center shrink-0" aria-label="Back to contents">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-gray-400">Visual guide · Section {idx + 1} of {SECTIONS.length}</p>
          <p className="font-semibold truncate">{s.kicker}</p>
        </div>
        <button onClick={toContents} className="w-10 h-10 rounded-full bg-card border border-line flex items-center justify-center shrink-0" aria-label="All sections">
          <List className="w-5 h-5" />
        </button>
      </header>
      <div className="px-4">
        <div className="flex gap-1" aria-hidden>
          {SECTIONS.map((x, k) => <span key={x.id} className={`h-1 flex-1 rounded-full ${k <= idx ? 'bg-teal-400' : 'bg-line'}`} />)}
        </div>
      </div>
      <div className="px-4 pt-5 pb-10 space-y-5">
        <div>
          <p className="text-xs font-bold tracking-widest uppercase text-accent">{s.num} · {s.kicker}</p>
          <h1 className="text-2xl font-bold mt-1 leading-tight">{s.title}</h1>
          <p className="text-sm text-gray-400 mt-2 leading-relaxed">{s.lede}</p>
        </div>
        {s.honest && (
          <div className="flex gap-3 rounded-2xl p-4 bg-amber-500/10 border border-amber-500/30">
            <Info className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <p className="text-sm text-gray-300">{s.honest}</p>
          </div>
        )}
        {s.flow && <Flow flow={s.flow} />}
        {s.screens.map((x, k) => <Screen key={x.img + k} s={x} label={`Screen ${k + 1} of ${total}`} />)}
        <Extras s={s} />
        <nav className="grid grid-cols-2 gap-2 pt-2" aria-label="Sections">
          {prev ? (
            <button onClick={() => go(prev)} className="text-left bg-card border border-line rounded-2xl p-3">
              <span className="flex items-center gap-1 text-xs text-gray-400"><ChevronLeft className="w-3.5 h-3.5" />Previous</span>
              <span className="block text-sm font-semibold mt-1 leading-snug">{prev.title}</span>
            </button>
          ) : (
            <button onClick={toContents} className="text-left bg-card border border-line rounded-2xl p-3">
              <span className="flex items-center gap-1 text-xs text-gray-400"><ChevronLeft className="w-3.5 h-3.5" />Back</span>
              <span className="block text-sm font-semibold mt-1">Contents</span>
            </button>
          )}
          {next ? (
            <button onClick={() => go(next)} className="text-right bg-teal-500 text-white rounded-2xl p-3">
              <span className="flex items-center justify-end gap-1 text-xs text-teal-50">Next<ChevronRight className="w-3.5 h-3.5" /></span>
              <span className="block text-sm font-semibold mt-1 leading-snug">{next.title}</span>
            </button>
          ) : (
            <Link to="/" className="text-right bg-teal-500 text-white rounded-2xl p-3">
              <span className="flex items-center justify-end gap-1 text-xs text-teal-50">Done<ChevronRight className="w-3.5 h-3.5" /></span>
              <span className="block text-sm font-semibold mt-1">Go to my budget</span>
            </Link>
          )}
        </nav>
        <p className="text-xs text-gray-500 text-center">Screens are from the current version of the app. Names and amounts are made-up examples.</p>
      </div>
    </div>
  );
}

export default function Guide() {
  const { search } = useLocation();
  const id = new URLSearchParams(search).get('s');
  const idx = SECTIONS.findIndex((s) => s.id === id);
  useEffect(() => { window.scrollTo(0, 0); }, [idx]);
  return idx >= 0 ? <SectionPage key={id} idx={idx} /> : <Contents />;
}
