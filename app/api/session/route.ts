import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const workos = "https://api.workos.com/user_management";
const clientId = process.env.NEXT_PUBLIC_WORKOS_CLIENT_ID;
const redirect = process.env.NEXT_PUBLIC_WORKOS_REDIRECT_URI;
const loginCookie = "__Host-blackbox-login";
const refreshCookie = "__Host-blackbox-refresh";
const sidCookie = "__Host-blackbox-sid";
const options = {
  secure: true,
  httpOnly: true,
  sameSite: "lax",
  path: "/",
} as const;

function reply(body: Record<string, string>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

// WorkOS public-client PKCE flow. Only the short-lived access token goes to Convex React.
export async function POST(req: NextRequest) {
  if (
    !clientId ||
    !redirect ||
    !redirect.startsWith("https://") ||
    req.headers.get("origin") !== new URL(redirect).origin ||
    req.nextUrl.origin !== new URL(redirect).origin ||
    req.headers.get("content-type") !== "application/json"
  ) {
    return reply({}, 403);
  }
  const body = await req.json().catch(() => null);
  if (body?.action === "login") {
    const verifier = randomBytes(48).toString("base64url");
    const state = randomBytes(32).toString("base64url");
    const query = new URLSearchParams({
      response_type: "code",
      provider: "authkit",
      client_id: clientId,
      redirect_uri: redirect,
      state,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    const res = reply({ url: workos + "/authorize?" + query });
    res.cookies.set(loginCookie, state + "." + verifier, {
      ...options,
      maxAge: 600,
    });
    return res;
  }
  if (body?.action === "logout") {
    const sid = req.cookies.get(sidCookie)?.value;
    const url = sid
      ? workos +
        "/sessions/logout?" +
        new URLSearchParams({ session_id: sid, return_to: redirect })
      : redirect;
    const res = reply({ url });
    for (const key of [loginCookie, refreshCookie, sidCookie])
      res.cookies.set(key, "", { ...options, maxAge: 0 });
    return res;
  }
  let grant;
  if (body?.action === "exchange") {
    const [state, verifier] = (req.cookies.get(loginCookie)?.value ?? "").split(
      ".",
    );
    if (
      !state ||
      !verifier ||
      body.state !== state ||
      typeof body.code !== "string" ||
      !body.code
    )
      return reply({}, 400);
    grant = {
      grant_type: "authorization_code",
      code: body.code,
      code_verifier: verifier,
    };
  } else if (body?.action === "refresh") {
    const refresh = req.cookies.get(refreshCookie)?.value;
    if (!refresh) return reply({});
    grant = { grant_type: "refresh_token", refresh_token: refresh };
  } else return reply({}, 400);

  const upstream = await fetch(workos + "/authenticate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: clientId, ...grant }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!upstream.ok) return reply({}, upstream.status >= 500 ? 502 : 401);
  const { access_token, refresh_token } = await upstream.json();
  if (!access_token || !refresh_token) return reply({}, 502);
  // Read the session id only for WorkOS logout. Convex verifies the JWT and enforces roles.
  const { sid } = JSON.parse(
    Buffer.from(access_token.split(".")[1], "base64url").toString(),
  );
  if (!sid) return reply({}, 502);
  const res = reply({ accessToken: access_token });
  res.cookies.set(refreshCookie, refresh_token, options);
  res.cookies.set(sidCookie, sid, options);
  if (body.action === "exchange")
    res.cookies.set(loginCookie, "", { ...options, maxAge: 0 });
  return res;
}
