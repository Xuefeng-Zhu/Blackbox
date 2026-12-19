import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";

const origin = "https://test.example";
const request = (action: string, cookie = "", args = {}, from = origin) =>
  new NextRequest(origin + "/api/session", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: from,
      Cookie: cookie,
    },
    body: JSON.stringify({ action, ...args }),
  });
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_WORKOS_CLIENT_ID", "client_sample");
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", origin + "/");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
test("the hosted session endpoint checks origin and state before contacting WorkOS", async () => {
  const { POST } = await import("../app/api/session/route");
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  expect(
    (await POST(request("login", "", {}, "https://other.example"))).status,
  ).toBe(403);
  expect(
    (
      await POST(
        request("exchange", "__Host-blackbox-login=one.two", {
          state: "bad",
          code: "test",
        }),
      )
    ).status,
  ).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});
test("PKCE sign-in keeps refresh data in secure session cookies and logout clears them", async () => {
  const { POST } = await import("../app/api/session/route");
  const start = await POST(request("login"));
  const auth = new URL((await start.json()).url);
  expect(auth.searchParams.get("code_challenge_method")).toBe("S256");
  const login = start.cookies.get("__Host-blackbox-login")!;
  const access =
    "test." +
    Buffer.from('{"sid":"test-session"}').toString("base64url") +
    ".test";
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ access_token: access, refresh_token: "sample-refresh" }),
    ),
  );
  const finish = await POST(
    request("exchange", login.name + "=" + login.value, {
      code: "test",
      state: auth.searchParams.get("state"),
    }),
  );
  expect(await finish.json()).toEqual({ accessToken: access });
  const refresh = finish.cookies.get("__Host-blackbox-refresh")!;
  expect(refresh).toMatchObject({
    secure: true,
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    value: "sample-refresh",
  });
  const renew = await POST(
    request("refresh", refresh.name + "=" + refresh.value),
  );
  expect(await renew.json()).toEqual({ accessToken: access });
  const end = await POST(request("logout", "__Host-blackbox-sid=test-session"));
  expect(end.cookies.get(refresh.name)?.maxAge).toBe(0);
  expect(new URL((await end.json()).url).searchParams.get("return_to")).toBe(
    origin + "/",
  );
});
