import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";

const http = httpRouter();
http.route({
  pathPrefix: "/oncall/",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const path = new URL(req.url);
    const signature = req.headers.get("X-Twilio-Signature");
    if (
      process.env.ONCALL_ENABLED !== "enabled" ||
      !signature ||
      path.search ||
      !/^\/oncall\/(consent|media|wait)\/[0-3]$/.test(path.pathname) ||
      !req.headers
        .get("content-type")
        ?.startsWith("application/x-www-form-urlencoded")
    )
      return new Response(null, { status: 403 });
    const body = await req.text();
    if (body.length > 16384) return new Response(null, { status: 413 });
    const xml: string | null = await ctx.runAction(internal.phone.callback, {
      path: path.pathname.slice("/oncall/".length),
      signature,
      body,
    });
    return xml
      ? new Response(xml, {
          headers: {
            "Content-Type": "text/xml; charset=utf-8",
            "Cache-Control": "no-store",
          },
        })
      : new Response(null, { status: 403 });
  }),
});
export default http;
