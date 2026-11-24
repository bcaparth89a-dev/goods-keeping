import { branding } from "@/shared/brand-logo";
import { ArrowNavigation } from "@/shared/arrow-navigation";
import { BusinessControls } from "@/components/business-controls";
import { QueryProvider } from "@/lib/query-provider";
import { LanguageProvider } from "@/components/language-selector";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  applicationName: branding.name,
  icons: { icon: branding.icon, apple: branding.icon },
  title: "Goods Keeping — Business Portal",
  description: "Independent Next.js Business Portal for Goods Keeping",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased bg-slate-50 text-slate-900">
        <LanguageProvider><QueryProvider>{children}<BusinessControls/><ArrowNavigation/></QueryProvider></LanguageProvider>
      </body>
    </html>
  );
}

