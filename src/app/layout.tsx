import type { Metadata, Viewport } from "next";
import { DM_Sans, Inter } from "next/font/google";
import { ChatWidget } from "@/components/ChatWidget";
import { Nav } from "@/components/Nav";
import "./globals.css";

const display = DM_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-display" });
const text = Inter({ subsets: ["latin"], variable: "--font-text" });

export const metadata: Metadata = {
  title: "Anchorline Capital · News-Driven Pilot",
  description: "Autonomous, explainable news-driven paper-trading pilot (Alpaca paper account).",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#d7dde0" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <body>
        <div className="grain" aria-hidden />
        <header className="top">
          <a className="logo" href="/" aria-label="Anchorline Capital home">
            <span className="slash">/</span>anchorline
          </a>
          <Nav />
          <a className="btn white sm paper-cta" href="/audit" title="Alpaca paper account: no real money">
            Paper account <span className="dot" aria-hidden>›</span>
          </a>
        </header>
        <main>{children}</main>
        <footer>
          <span>Anchorline Capital · News-Driven Pilot, 14–18 December 2026</span>
          <span>Paper trading only (Alpaca paper account, no real money). A learning exercise, not investment advice.</span>
        </footer>
        <ChatWidget />
      </body>
    </html>
  );
}
