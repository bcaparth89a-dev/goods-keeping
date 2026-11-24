import { BusinessDashboard } from "@/components/analytics/business-dashboard";

export default function Page() {
  return <BusinessDashboard owner={true} initialReport="purchases" />;
}
