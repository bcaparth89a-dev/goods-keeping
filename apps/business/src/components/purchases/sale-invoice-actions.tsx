"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, FileText, Printer } from "lucide-react";
import { getBaseUrl } from "@/lib/api-client";
import { useLanguage } from "@/components/language-selector";

export function SaleInvoiceActions({ id, number, href }: { id: string; number?: string | null; href?: string }) {
  const { t } = useLanguage();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function open(format: "print" | "pdf") {
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(getBaseUrl() + "/sales/" + encodeURIComponent(id) + "/" + format, {
        credentials: "include", headers: { "x-portal": "business" }, cache: "no-store",
        signal: AbortSignal.timeout(25000),
      });
      if (!response.ok) throw new Error("Invoice document is unavailable");
      const url = URL.createObjectURL(await response.blob());
      if (format === "pdf") {
        const link = document.createElement("a");
        link.href = url;
        link.download = (number ?? "sale-" + id).replace(/[^a-zA-Z0-9_-]/g, "-") + ".pdf";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        const frame = document.createElement("iframe");
        frame.title = t("printInvoice");
        frame.style.cssText = "position:fixed;width:1px;height:1px;right:0;bottom:0;border:0;opacity:0;pointer-events:none";
        frame.setAttribute("aria-hidden", "true");
        frame.onload = () => {
          const cleanup = () => { frame.remove(); URL.revokeObjectURL(url); };
          frame.contentWindow?.addEventListener("afterprint", cleanup, { once: true });
          frame.contentWindow?.print();
          window.setTimeout(cleanup, 300000);
        };
        frame.src = url;
        document.body.appendChild(frame);
      }
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return <div className="flex flex-wrap items-center gap-2 print:hidden">
    {href && <Link href={href} className="entry-button"><FileText aria-hidden className="size-4" />{t("viewInvoice")}</Link>}
    <button type="button" className="entry-button" disabled={pending} onClick={() => void open("pdf")}>
      <Download aria-hidden className="size-4" />{t("downloadInvoicePdf")}
    </button>
    <button type="button" className="entry-button" disabled={pending} onClick={() => void open("print")}>
      <Printer aria-hidden className="size-4" />{t("printInvoice")}
    </button>
    {failed && <span role="alert" className="text-sm text-red-700">{t("invoiceDocumentError")}</span>}
  </div>;
}
