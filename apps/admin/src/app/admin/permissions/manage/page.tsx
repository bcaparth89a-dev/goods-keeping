import { TabManager } from "@/components/admin-tab-manager";

export default async function Page({searchParams}:{searchParams:Promise<{business?:string;partner?:string}>}){
  const {business,partner}=await searchParams;
  return <TabManager key={(business??"")+":"+(partner??"")} business={business} partner={partner}/>;
}
