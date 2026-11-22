import { Suspense } from "react";
import { FinanceEntry } from "@/components/finance";

export default function Page() {
  return <Suspense><FinanceEntry owner={false} direction="TRANSFER"/></Suspense>;
}
