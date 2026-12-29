import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = { title: "Budget dashboard", description: "See where your money goes each month." };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav>
          <Link href="/" className="brand">Budget</Link>
          <Link href="/budgets">Budgets</Link>
          <Link href="/import">Import from bank</Link>
        </nav>
        <main>
          {process.env.NEXT_PUBLIC_DEMO && <p className="notice">This is a demo with made-up data. Your changes are only visible to you and are erased after a while. Please don’t enter real bank details.</p>}
          {children}
        </main>
      </body>
    </html>
  );
}
