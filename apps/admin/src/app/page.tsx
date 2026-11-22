import { redirect } from "next/navigation";
import { cookies } from "next/headers";

export default async function AdminPortalRootPage() {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get("gk_admin_session")?.value;

  if (sessionToken) {
    redirect("/admin/dashboard");
  } else {
    redirect("/login");
  }
}
