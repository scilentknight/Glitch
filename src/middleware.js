import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { currentUser } from "@/lib/auth";

/** @param {import('next/server').NextRequest} request @returns {Promise<Response>} */
export async function middleware(request) {
  const { pathname, search } = request.nextUrl;
  const origin = new URL(env.NEXT_PUBLIC_APP_URL).origin;
  const isMutation = !["GET", "HEAD", "OPTIONS"].includes(request.method);
  // Gateway returns are GET handlers which independently verify the provider.
  if (isMutation) {
    const sender = request.headers.get("origin");
    const site = request.headers.get("sec-fetch-site");
    // Same-origin browser mutations have an Origin header. Non-browser callers
    // without Origin can use bearer authentication, but not ambient cookies.
    if ((sender && sender !== origin) || site === "cross-site" ||
      (!sender && (request.headers.has("cookie") || site) && site !== "same-origin")) {
      return denied("Cross-origin changes are not allowed.", 403);
    }
  }
  const adminPage = pathname === "/admin" || pathname.startsWith("/admin/");
  if (adminPage || /^\/api\/v1\/admin(?:\/|$)/.test(pathname)) {
    const user = await currentUser(request);
    if (!user && adminPage) {
      const location = new URL("/", origin);
      location.searchParams.set("auth", "login");
      location.searchParams.set("next", pathname + search);
      return NextResponse.redirect(location);
    }
    if (user?.role !== "ADMIN") return denied(user ? "Administrator access required." : "Please sign in.", user ? 403 : 401);
  }
  return NextResponse.next();
}

function denied(message, status) {
  return NextResponse.json({ message, errors: {}, summary: [message] },
    { status, headers: { "Cache-Control": "private, no-store" } });
}

export const config = { matcher: ["/api/v1/:path*", "/admin/:path*"], runtime: "nodejs" };
