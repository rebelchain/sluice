import Link from "next/link";
import { DEPLOYMENT, EXPLORER_BASE } from "@/lib/stellar";
import { DOCS_URL, GITHUB_REPO_URL, YOUTUBE_WATCH_URL } from "./links";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Exit desk", href: "/app" },
      { label: "Reserves", href: "/stats" },
      { label: "Live demo", href: "/judge" },
    ],
  },
  {
    title: "Contracts",
    links: [
      { label: "Settlement", href: `${EXPLORER_BASE}/contract/${DEPLOYMENT.contracts.sluiceSettlement}` },
      { label: "Price adapter", href: `${EXPLORER_BASE}/contract/${DEPLOYMENT.contracts.priceAdapter}` },
    ],
  },
  {
    title: "Project",
    links: [
      { label: "GitHub", href: GITHUB_REPO_URL },
      { label: "Video", href: YOUTUBE_WATCH_URL },
      { label: "Docs", href: DOCS_URL },
    ],
  },
];

export function Footer() {
  return (
    <footer className="sl-footer sl-dark">
      <div className="sl-wrap">
        <div className="sl-footer-grid">
          <div className="sl-footer-brand" data-reveal="rise">
            <div className="flex items-center gap-2.5 text-[19px] font-semibold">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/sluice-mark.svg" alt="" width={34} height={34} className="rounded-[9px] outline outline-1 outline-[#51463D]" />
              Sluice
            </div>
            <p className="mt-3 max-w-[300px] text-[15px]" style={{ color: "var(--dark-muted)" }}>
              Runs on Stellar Testnet with test tokens. No real money moves.
            </p>
          </div>
          {COLUMNS.map((column) => (
            <nav key={column.title} data-reveal="rise" aria-label={column.title}>
              <h2 className="mb-2 text-[15px] font-medium" style={{ color: "var(--dark-muted)" }}>
                {column.title}
              </h2>
              <ul>
                {column.links.map((link) => (
                  <li key={link.label}>
                    {link.href.startsWith("/") ? (
                      <Link href={link.href} className="sl-footer-link">
                        {link.label}
                      </Link>
                    ) : (
                      <a href={link.href} target="_blank" rel="noreferrer" className="sl-footer-link">
                        {link.label}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="pb-8 text-[13px]" style={{ color: "var(--dark-muted)" }}>
          Layout inspired by Saro, by Viyako Design.
        </p>
      </div>
    </footer>
  );
}
