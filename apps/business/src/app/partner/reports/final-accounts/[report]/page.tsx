import { notFound } from "next/navigation";
import { FinalAccounts } from "@/components/final-accounts";
import { finalReports } from "@/lib/final-accounts";

export default async function Page({params,searchParams}:{params:Promise<{report:string}>;searchParams:Promise<{from?:string|string[];to?:string|string[]}>}){
  const {report}=await params;
  const match=finalReports.find(([id])=>id===report);
  if(!match)notFound();
  const {from,to}=await searchParams;
  const date=/^\d{4}-\d{2}-\d{2}$/;
  const initial=typeof from==="string"&&typeof to==="string"&&date.test(from)&&date.test(to)&&Number.isFinite(Date.parse(from))&&Number.isFinite(Date.parse(to))&&from<=to?{from,to}:undefined;
  return <FinalAccounts key={report+":"+(initial?.from??"")+":"+(initial?.to??"")} owner={false} id={match[0]} initial={initial}/>;
}
