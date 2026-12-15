"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const SIZES = ["sm", "md", "lg"] as const;
type ChecklistSize = (typeof SIZES)[number];
const STORAGE_KEY = "fof-checklist-size";

const SizeContext = createContext<{
  size: ChecklistSize;
  smaller: () => void;
  larger: () => void;
} | null>(null);

function readSize(): ChecklistSize {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "sm" || saved === "md" || saved === "lg") return saved;
  } catch {
    /* The desk still works if storage is blocked. */
  }
  return "md";
}

export function ChecklistScope({ children }: { children: ReactNode }) {
  const [size, setSize] = useState<ChecklistSize>("md");
  useEffect(() => {
    setSize(readSize());
  }, []);
  const shift = (direction: -1 | 1) => {
    setSize((current) => {
      const next = SIZES[Math.min(SIZES.length - 1, Math.max(0, SIZES.indexOf(current) + direction))] ?? current;
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        /* Keep the choice for this visit. */
      }
      return next;
    });
  };
  return (
    <SizeContext.Provider value={{ size, smaller: () => shift(-1), larger: () => shift(1) }}>
      <div className={`checklist-scope size-${size}`}>{children}</div>
    </SizeContext.Provider>
  );
}

export function ChecklistSizer() {
  const scope = useContext(SizeContext);
  if (!scope) return null;
  const label = scope.size === "sm" ? "Small" : scope.size === "lg" ? "Large" : "Regular";
  return (
    <div className="checklist-size" role="group" aria-label="Checklist size">
      <button type="button" className="btn small" onClick={scope.smaller} disabled={scope.size === "sm"}>
        Smaller
      </button>
      <span>{label}</span>
      <button type="button" className="btn small" onClick={scope.larger} disabled={scope.size === "lg"}>
        Larger
      </button>
    </div>
  );
}
