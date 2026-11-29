import { IconTile } from './icons';
import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, X } from 'lucide-react';

export function Card({ className = '', children, ...rest }) {
  return (
    <div className={`bg-card border border-line rounded-2xl p-4 ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, back = true, right }) {
  const navigate = useNavigate();
  return (
    <header className="flex items-center gap-3 px-4 pt-6 pb-4">
      {back && (
        <button
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
          className="w-10 h-10 rounded-full bg-card border border-line flex items-center justify-center shrink-0"
          aria-label="Back"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      )}
      <div className="flex-1 min-w-0">
        <h1 className="text-xl font-bold truncate">{title}</h1>
        {subtitle && <p className="text-sm text-gray-400 truncate">{subtitle}</p>}
      </div>
      {right}
    </header>
  );
}

export function SectionTitle({ children, action }) {
  return (
    <div className="flex items-center justify-between mb-3">
      <h2 className="text-base font-semibold">{children}</h2>
      {action}
    </div>
  );
}

export function Button({ variant = 'primary', className = '', children, ...rest }) {
  const styles = {
    primary: 'bg-accent hover:bg-accentdark text-white',
    ghost: 'bg-transparent border border-line text-gray-200 hover:bg-line',
    danger: 'bg-rose-500/15 text-rose-400 border border-rose-500/30 hover:bg-rose-500/25',
    soft: 'bg-accent/15 text-accent hover:bg-accent/25',
  };
  return (
    <button
      className={`rounded-xl px-4 py-3 font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed ${styles[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="block text-sm text-gray-400 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-xs text-gray-500 mt-1">{hint}</span>}
    </label>
  );
}

const inputCls =
  'w-full bg-primary border border-line rounded-xl px-3 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-accent';

export function Input(props) {
  return <input {...props} className={`${inputCls} ${props.className || ''}`} />;
}
export function Select({ children, ...props }) {
  return (
    <select {...props} className={`${inputCls} ${props.className || ''}`}>
      {children}
    </select>
  );
}
export function Textarea(props) {
  return <textarea rows={3} {...props} className={`${inputCls} ${props.className || ''}`} />;
}

export function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between py-2"
      aria-pressed={checked}
    >
      <span className="text-sm text-gray-200">{label}</span>
      <span className={`w-11 h-6 rounded-full relative transition ${checked ? 'bg-accent' : 'bg-line'}`}>
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

export function Progress({ value = 0, color }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const c = color || (value >= 1 ? '#f43f5e' : value >= 0.8 ? '#f59e0b' : 'rgb(var(--t-500))');
  return (
    <div className="h-2 rounded-full bg-line overflow-hidden">
      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: c }} />
    </div>
  );
}

export function Empty({ icon: Icon, tint = 'indigo', title, text, action }) {
  return (
    <div className="text-center py-10 px-6">
      {Icon && <div className="flex justify-center mb-4"><IconTile icon={Icon} tint={tint} size={64} /></div>}
      <p className="font-semibold">{title}</p>
      {text && <p className="text-sm text-gray-400 mt-1">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Sheet({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-md bg-card border border-line rounded-t-3xl sm:rounded-3xl p-5 pb-8 max-h-[90vh] overflow-y-auto" style={{ paddingBottom: 'calc(2rem + env(safe-area-inset-bottom))' }}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">{title}</h3>
          <button onClick={onClose} className="w-9 h-9 rounded-full bg-line flex items-center justify-center" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-2 rounded-full text-sm whitespace-nowrap border transition ${
        active ? 'bg-accent border-accent text-white' : 'bg-primary border-line text-gray-300'
      }`}
    >
      {children}
    </button>
  );
}

export function Toast({ text }) {
  if (!text) return null;
  return (
    <div className="fixed top-[calc(1rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[60] bg-accent text-white px-4 py-2 rounded-full shadow-lg text-sm font-semibold">
      {text}
    </div>
  );
}

export function useToast() {
  const [text, setText] = React.useState('');
  const show = React.useCallback((t) => {
    setText(t);
    setTimeout(() => setText(''), 1800);
  }, []);
  return [text, show];
}

// In-page confirmation dialog (browser confirm() is blocked in some embedded viewers).
let confirmSetter = null;
export function confirmDialog(message, { okText = 'Delete', danger = true } = {}) {
  return new Promise((resolve) => {
    if (!confirmSetter) return resolve(window.confirm(message));
    confirmSetter({ message, okText, danger, resolve });
  });
}

export function ConfirmHost() {
  const [req, setReq] = React.useState(null);
  React.useEffect(() => { confirmSetter = setReq; return () => { confirmSetter = null; }; }, []);
  if (!req) return null;
  const done = (v) => { req.resolve(v); setReq(null); };
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center px-6" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/60" onClick={() => done(false)} />
      <div className="relative w-full max-w-sm bg-card border border-line rounded-2xl p-5">
        <p className="font-semibold text-center">{req.message}</p>
        <div className="grid grid-cols-2 gap-3 mt-5">
          <Button variant="ghost" onClick={() => done(false)} autoFocus>Cancel</Button>
          <Button variant={req.danger ? 'danger' : 'primary'} onClick={() => done(true)}>{req.okText}</Button>
        </div>
      </div>
    </div>
  );
}
