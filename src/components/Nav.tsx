"use client";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Overview" },
  { href: "/karthik", label: "Investment head" },
  { href: "/family/07", label: "Family" },
  { href: "/owner", label: "Owner" },
  { href: "/audit", label: "Rule checks" },
];

export function Nav() {
  const path = usePathname();
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h.split("/").slice(0, 2).join("/")));
  return (
    <nav className="pill" aria-label="Dashboard views">
      {LINKS.map((l) => (
        <a key={l.href} href={l.href} className={active(l.href) ? "on" : ""} aria-current={active(l.href) ? "page" : undefined}>
          {l.label}
        </a>
      ))}
    </nav>
  );
}
