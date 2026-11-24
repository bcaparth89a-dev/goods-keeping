import { MaintenanceAdmin } from "@/components/maintenance-admin";

export default async function Page({searchParams}:{searchParams:Promise<{business?:string}>}){
  const {business}=await searchParams;
  return <MaintenanceAdmin key={business??"all"} business={business}/>;
}
