import { Suspense } from "react";
import { FinanceReports } from "@/components/finance";

export default function Page() {
  return <Suspense><FinanceReports owner={true} initial="finOutReport"/></Suspense>;
}
