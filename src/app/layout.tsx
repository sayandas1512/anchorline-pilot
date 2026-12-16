import type { Metadata, Viewport } from "next";
import { Inter, Libre_Caslon_Display, Syncopate } from "next/font/google";
import { ChatWidget } from "@/components/ChatWidget";
import { MotionRoot } from "@/components/Motion";
import { Nav } from "@/components/Nav";
import { MOTION_SCRIPT } from "@/lib/motionScript";
import "./globals.css";

const serif = Libre_Caslon_Display({ subsets: ["latin"], weight: "400", variable: "--font-serif" });
const caps = Syncopate({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-caps" });
const text = Inter({ subsets: ["latin"], weight: ["300", "400", "500", "600"], variable: "--font-text" });

export const metadata: Metadata = {
  title: "Anchorline Capital · News-Driven Pilot",
  description: "Autonomous, explainable news-driven paper-trading pilot (Alpaca paper account).",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#11161f" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${caps.variable} ${text.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_SCRIPT }} />
      </head>
      <body>
        <header className="top">
          <a className="logo" href="/" aria-label="Anchorline Capital home">
            ANCHORLINE<span className="bar-v" aria-hidden />CAPITAL
          </a>
          <Nav />
          <a className="btn sm paper-cta" href="/audit" title="Alpaca paper account: no real money">
            Paper account <span className="dot" aria-hidden>→</span>
          </a>
        </header>
        <main>{children}</main>
        <footer>
          <div className="in">
            <a className="logo" href="/" aria-label="Anchorline Capital home">
              ANCHORLINE<span className="bar-v" aria-hidden />CAPITAL
            </a>
            <p className="note">
              News-Driven Pilot, 14–18 December 2026. Paper trading only (Alpaca paper account, no real money). A learning
              exercise, not investment advice.
            </p>
          </div>
        </footer>
        <ChatWidget />
        <MotionRoot />
      </body>
    </html>
  );
}
