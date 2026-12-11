"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/ops", "Command"],
  ["/ops/inbox", "Email"],
  ["/ops/music", "Music"],
  ["/ops/sites", "Websites"],
  ["/ops/finance", "Finance"],
  ["/ops/opportunities", "Opportunities"],
  ["/ops/approvals", "Approvals"],
  ["/ops/activity", "Activity"],
];

export function OpsNav() {
  const path = usePathname();
  return (
    <nav className="ops-nav" aria-label="Operations">
      {LINKS.map(([href, label]) => {
        const active = href === "/ops" ? path === "/ops" : path === href || path.startsWith(`${href}/`);
        return (
          <Link key={href} href={href} className={active ? "active" : undefined}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
