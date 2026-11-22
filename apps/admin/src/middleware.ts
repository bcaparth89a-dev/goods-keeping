import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const adminCookie = request.cookies.get("gk_admin_session")?.value;

  // 1. Root path handling: Login is mandatory for unauthenticated visits
  if (pathname === "/") {
    if (adminCookie) {
      return NextResponse.redirect(new URL("/admin/dashboard", request.url));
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

    // If an active admin cookie exists and user didn't explicitly log out or expire, forward to dashboard
    if (adminCookie && !isLoggedOut && !isExpired) {
      return NextResponse.redirect(new URL("/admin/dashboard", request.url));
    }

    const response = NextResponse.next();
    if (isLoggedOut || isExpired) {
      response.cookies.delete("gk_admin_session");
      response.cookies.set("gk_admin_session", "", { path: "/", maxAge: 0 });
    }
    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Expires", "0");
    return response;
  }

  // 3. Protected admin routes: /admin, /admin/*
  if (pathname.startsWith("/admin")) {
    if (!adminCookie) {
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

  // 4. Default: Attach anti-cache headers to prevent browser back-button caching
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

