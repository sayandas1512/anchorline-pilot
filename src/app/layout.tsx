import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Anchorline Capital · News-Driven Pilot",
  description: "Autonomous, explainable news-driven paper-trading pilot (Alpaca paper account).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <div className="in">
            <a className="logo" href="/">
              Anchorline <span>Capital</span>
            </a>
            <nav>
              <a href="/karthik">Investment head</a>
              <a href="/family/07">Family view</a>
              <a href="/owner">Owner summary</a>
              <a href="/audit">Rule checks</a>
            </nav>
            <span className="paper">PAPER TRADING</span>
          </div>
        </header>
        <main>{children}</main>
        <footer>Paper trading only (Alpaca paper account, no real money). A learning exercise, not investment advice.</footer>
      </body>
    </html>
  );
}
