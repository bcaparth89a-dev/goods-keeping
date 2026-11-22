import { redirect } from "next/navigation";
import { cookies } from "next/headers";

export default async function BusinessPortalRootPage() {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get("gk_business_session")?.value;

  if (sessionToken) {
    redirect("/owner/dashboard");
  } else {
    redirect("/login");
  }
}
