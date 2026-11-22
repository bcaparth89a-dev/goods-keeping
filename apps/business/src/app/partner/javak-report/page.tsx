import { Suspense } from "react";
import { FinanceReports } from "@/components/finance";

export default function Page() {
  return <Suspense><FinanceReports owner={false} initial="finOutReport"/></Suspense>;
}
