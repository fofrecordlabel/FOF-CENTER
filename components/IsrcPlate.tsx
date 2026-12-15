"use client";

import Link from "next/link";
import { useState } from "react";
import { formatIsrc } from "@/lib/format";
import { isrcParts } from "@/lib/isrc-catalog";

export function IsrcDigits({ code }: { code: string }) {
  const parts = isrcParts(code);
  const label = formatIsrc(code);
  if (!parts) return <span className="isrc-code">{label}</span>;
  return (
    <span className="isrc-digits" aria-label={label}>
      {parts.map((part, index) => (
        <span key={`${part}-${index}`}>
          {index ? <i aria-hidden="true">–</i> : null}
          <b>{part}</b>
        </span>
      ))}
    </span>
  );
}

export function IsrcCode({ code, also }: { code: string | null; also?: string | null }) {
  if (!code) return <p className="isrc-missing">ISRC needed</p>;
  const extra = also && also.replace(/[^a-zA-Z0-9]/g, "").toUpperCase() !== code.replace(/[^a-zA-Z0-9]/g, "").toUpperCase() ? also : null;
  return (
    <div className="isrc-lockup">
      <IsrcDigits code={code} />
      <p className="isrc-plain">{formatIsrc(code)}</p>
      {extra ? (
        <p className="isrc-also">
          <span>Also</span>
          <IsrcDigits code={extra} />
        </p>
      ) : null}
    </div>
  );
}

function CopyIsrc({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const label = formatIsrc(code);
  return (
    <button
      type="button"
      className={copied ? "isrc-copy on" : "isrc-copy"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(label);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1400);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

export function IsrcPlate({
  title,
  isrc,
  also,
  href,
  tags,
  alsoTags,
  upc,
  alsoUpc,
  warn,
}: {
  title: string;
  isrc: string | null;
  also?: string | null;
  href?: string;
  tags: string[];
  alsoTags?: string[];
  upc?: string;
  alsoUpc?: string;
  warn?: string;
}) {
  return (
    <article className={isrc ? "isrc-plate" : "isrc-plate open"}>
      <div className="isrc-plate-top">
        {href ? (
          <Link href={href}>
            <h3>{title}</h3>
          </Link>
        ) : (
          <h3>{title}</h3>
        )}
        {isrc ? <CopyIsrc code={isrc} /> : null}
      </div>
      {isrc ? <IsrcDigits code={isrc} /> : <p className="isrc-missing">ISRC needed</p>}
      {isrc ? <p className="isrc-plain">{formatIsrc(isrc)}</p> : null}
      {upc ? <p className="isrc-upc">UPC {upc}</p> : null}
      {tags.length ? (
        <p className="isrc-tags">
          {tags.map((tag) => (
            <span className={tag === "Statement 54948" ? "isrc-tag on" : "isrc-tag"} key={tag}>
              {tag}
            </span>
          ))}
        </p>
      ) : null}
      {also ? (
        <div className="isrc-alt">
          <span>Also issued</span>
          <IsrcDigits code={also} />
          <p className="isrc-plain">{formatIsrc(also)}</p>
          {alsoUpc ? <p className="isrc-upc">UPC {alsoUpc}</p> : null}
          {alsoTags?.length ? (
            <p className="isrc-tags">
              {alsoTags.map((tag) => (
                <span className={tag === "Statement 54948" ? "isrc-tag on" : "isrc-tag"} key={tag}>
                  {tag}
                </span>
              ))}
            </p>
          ) : null}
        </div>
      ) : null}
      {warn ? <p className="isrc-warn">{warn}</p> : null}
    </article>
  );
}
