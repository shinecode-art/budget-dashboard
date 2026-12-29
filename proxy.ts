import { NextResponse, type NextRequest } from "next/server";

const allowed = (process.env.ALLOWED_HOSTS ?? "127.0.0.1,localhost").split(",").map((h) => h.trim());

/** There is no login, so only answer to the addresses this app is meant to have.
 *  Otherwise a website could point its own name at this computer and read the page. */
export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  if (!allowed.includes("*") && !allowed.includes(host)) return new NextResponse("Unknown address", { status: 400 });
  let response = NextResponse.next();
  if (process.env.NEXT_PUBLIC_DEMO && !/^[\w-]{36}$/.test(request.cookies.get("demo")?.value ?? "")) {
    // Every visitor gets an own database. The id goes into this request too, so the first page already uses it.
    const id = crypto.randomUUID();
    request.cookies.set("demo", id);
    response = NextResponse.next({ request: { headers: request.headers } });
    response.cookies.set("demo", id, { httpOnly: true, sameSite: "lax", secure: request.headers.get("x-forwarded-proto") === "https" });
  }
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
