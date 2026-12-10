import Link from "next/link";
import type { ReactNode } from "react";
import { BIGDEUCE_LOGO, portrait } from "@/lib/brand";
import { initials, money, prettyDate, tone } from "@/lib/format";

export function PageHeader({
  kicker,
  title,
  lede,
  children,
}: {
  kicker: string;
  title: string;
  lede?: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <p className="kicker">{kicker}</p>
        <h1>{title}</h1>
        {lede ? <p className="lede">{lede}</p> : null}
      </div>
      {children ? <div className="actions">{children}</div> : null}
    </header>
  );
}

export function Banner({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="banner">{message}</p>;
}

export function Pill({ tone: toneName, children }: { tone?: string; children: ReactNode }) {
  return <span className={toneName ? `pill ${toneName}` : "pill"}>{children}</span>;
}

export function Mono({ name, image, large }: { name: string; image?: string | null; large?: boolean }) {
  const src = portrait(name, image);
  const logo = src === BIGDEUCE_LOGO;
  return (
    <div className={large ? "mono lg" : "mono"} style={{ background: logo ? "#000000" : tone(name) }} aria-hidden>
      {src ? <img src={src} alt="" className={logo ? "logo-fit" : undefined} /> : initials(name)}
    </div>
  );
}

export function Balance({ cents }: { cents: number }) {
  if (cents < 0) return <span className="good-text">Recouped {money(Math.abs(cents))}</span>;
  if (cents === 0) return <span className="good-text">Recouped</span>;
  return <span className="hot-text">{money(cents)} unrecouped</span>;
}

export function ProgressMeter({ done, total, label = "Daily checklist" }: { done: number; total: number; label?: string }) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="progress">
      <div className="progress-top">
        <strong>{total ? `${done}/${total} completed` : "No tasks yet"}</strong>
        <span className={percent === 100 ? "good-text" : undefined}>{total ? `${percent}%` : "—"}</span>
      </div>
      <div className="progress-track" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <span style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function BudgetBar({ budget, spent }: { budget: number; spent: number }) {
  const pct = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : spent > 0 ? 100 : 0;
  const over = budget > 0 && spent > budget;
  return (
    <div className="bar" title={`${money(spent)} of ${money(budget)}`}>
      <span style={{ width: `${pct}%`, background: over ? "var(--wax)" : "var(--acid)" }} />
    </div>
  );
}

export function ReleaseDates({
  street,
  original,
  compact,
}: {
  street: string | null;
  original: string | null;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "date-pair compact" : "date-pair"} aria-label="Release dates">
      <div className={original ? "date-cell" : "date-cell open"}>
        <span>Original</span>
        <b>{original ? prettyDate(original) : "Add when ready"}</b>
      </div>
      <div className={street ? "date-cell" : "date-cell open"}>
        <span>Street</span>
        <b>{street ? prettyDate(street) : "—"}</b>
      </div>
    </div>
  );
}

export function Field({
  label,
  hint,
  wide,
  children,
}: {
  label: string;
  hint?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={wide ? "field wide" : "field"}>
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

export function ArtistName({ id, name }: { id: string; name: string }) {
  return (
    <Link className="rowlink" href={`/artists/${id}`}>
      {name}
    </Link>
  );
}
