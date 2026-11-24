import { BusinessDashboard } from "@/components/analytics/business-dashboard";

export default function Page() {
  return <BusinessDashboard owner={false} initialReport="purchases" />;
}
