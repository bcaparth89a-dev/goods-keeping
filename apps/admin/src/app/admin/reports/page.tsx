import { AdminReports, type ReportKind } from "@/components/admin-reports";

export default async function Page({searchParams}:{searchParams:Promise<{kind?:string}>}){
  const query=await searchParams;
  const allowed=["registrations","businessActivity","users","partners","system"];
  const initial=allowed.includes(query.kind??"")?query.kind as ReportKind:"registrations";
  return <AdminReports key={initial} initial={initial}/>;
}
