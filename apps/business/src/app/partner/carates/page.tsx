import { Suspense } from "react";
import { CarateLedger } from "@/components/carate-ledger";

export default function Page() {
  return <Suspense><CarateLedger owner={false}/></Suspense>;
}
