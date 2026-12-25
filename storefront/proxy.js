import { NextResponse } from "next/server";

// Fixed upstreams keep the browser on one origin, including HttpOnly session cookies.
export function proxy(request) {
  const { pathname, search } = request.nextUrl;
  const upstream = pathname.startsWith("/api/")
    ? process.env.API_ORIGIN || "http://127.0.0.1:5088"
    : process.env.DASHBOARD_ORIGIN || "http://127.0.0.1:5173";
  const target = new URL(upstream);
  target.pathname = ["/account", "/account/"].includes(pathname)
    ? "/account/index.html"
    : pathname;
  target.search = search;
  return NextResponse.rewrite(target);
}
export const config = { matcher: ["/api/:path*", "/account/:path*"] };
