import { ArrowNavigation } from "@help/arrow-navigation";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Goods Keeping — Admin Portal",
  description: "Independent Next.js Admin Portal for Goods Keeping",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased bg-slate-50 text-slate-900">
        {children}
        <ArrowNavigation/>
      </body>
    </html>
  );
}
