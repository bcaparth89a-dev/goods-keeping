import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const businessCookie = request.cookies.get("gk_business_session")?.value;

  // 1. Root path handling: Login is mandatory for unauthenticated visits
  if (pathname === "/") {
    if (businessCookie) {
      return NextResponse.redirect(new URL("/owner/dashboard", request.url));
    }
    const loginUrl = new URL("/login", request.url);
    const redirectResponse = NextResponse.redirect(loginUrl, 307);
    redirectResponse.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
    redirectResponse.headers.set("Pragma", "no-cache");
    redirectResponse.headers.set("Expires", "0");
    redirectResponse.headers.set("Surrogate-Control", "no-store");
    return redirectResponse;
  }

  // 2. Login page handling
  if (pathname === "/login") {
    const isLoggedOut = request.nextUrl.searchParams.get("loggedOut") === "true";
    const isExpired =
      request.nextUrl.searchParams.get("reason") === "session_expired" ||
      request.nextUrl.searchParams.get("expired") === "true";

    // If an active cookie exists and user didn't explicitly log out or expire, forward to dashboard
    if (businessCookie && !isLoggedOut && !isExpired) {
      return NextResponse.redirect(new URL("/owner/dashboard", request.url));
    }

    const response = NextResponse.next();
    if (isLoggedOut || isExpired) {
      response.cookies.delete("gk_business_session");
      response.cookies.set("gk_business_session", "", { path: "/", maxAge: 0 });
    }
    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Expires", "0");
    return response;
  }

  // 3. Public error pages
  if (pathname === "/unauthorized" || pathname === "/account-disabled") {
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Expires", "0");
    return response;
  }

  // 4. Protected routes: /owner, /partner, /activities and their sub-paths
  if (
    pathname.startsWith("/owner") ||
    pathname.startsWith("/partner") ||
    pathname.startsWith("/activities")
  ) {
    if (!businessCookie) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("from", pathname);
      const redirectResponse = NextResponse.redirect(loginUrl, 307);
      redirectResponse.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
      redirectResponse.headers.set("Pragma", "no-cache");
      redirectResponse.headers.set("Expires", "0");
      redirectResponse.headers.set("Surrogate-Control", "no-store");
      return redirectResponse;
    }
  }

  // 5. Default: Attach anti-cache headers to prevent browser back-button caching
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  response.headers.set("Surrogate-Control", "no-store");
  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - static assets (.svg, .png, .jpg, .jpeg, .gif, .webp)
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

