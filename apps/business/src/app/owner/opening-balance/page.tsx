import { Suspense } from "react";
import { FinanceEntry } from "@/components/finance";
export default function Page() { return <Suspense><FinanceEntry owner={true} direction="OPENING" /></Suspense>; }
