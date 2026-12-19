// Load only the dedicated local settings, without echoing keys or passing them in argv.
import {
  readFileSync,
  writeFileSync,
  existsSync,
  copyFileSync,
  constants,
  lstatSync,
} from "node:fs";
import { parseEnv } from "node:util";
import { spawnSync } from "node:child_process";

function stop(message) {
  console.error(message);
  process.exit(1);
}
const file = ".env.blackbox.local";
if (!existsSync(file))
  stop("Create .env.blackbox.local from .env.blackbox.example and chmod 600.");
const stat = lstatSync(file);
if (!stat.isFile() || stat.mode & 0o077)
  stop("Expected a private regular file (chmod 600 .env.blackbox.local).");
const values = parseEnv(readFileSync(file, "utf8"));
const groups = {
  WorkOS: ["WORKOS_CLIENT_ID", "WORKOS_ORG_ID"],
  Sentry: ["SENTRY_AUTH_TOKEN", "SENTRY_ORG", "SENTRY_PROJECT"],
  AssemblyAI: ["ASSEMBLYAI_API_KEY"],
  OpenAI: ["OPENAI_API_KEY"],
};
const pairs = [];
for (const [name, keys] of Object.entries(groups)) {
  const missing = keys.filter((k) => !values[k]?.trim());
  console.log(
    name,
    missing.length
      ? "missing " + missing.join(", ")
      : "provided (not validated)",
  );
  if (!missing.length)
    for (const key of keys) pairs.push([key, values[key].trim()]);
}
if (values.OPENAI_MODEL && values.OPENAI_API_KEY)
  pairs.push(["OPENAI_MODEL", values.OPENAI_MODEL]);
if (values.SENTRY_ISSUE_ID && !/^\d+$/.test(values.SENTRY_ISSUE_ID))
  stop("Use a numeric SENTRY_ISSUE_ID.");
if (
  values.WORKOS_CLIENT_ID &&
  !/^client_[A-Za-z0-9_-]+$/.test(values.WORKOS_CLIENT_ID)
)
  stop("Invalid WORKOS_CLIENT_ID.");
if (values.WORKOS_ORG_ID && !/^org_[A-Za-z0-9_-]+$/.test(values.WORKOS_ORG_ID))
  stop("Invalid WORKOS_ORG_ID.");
console.log(
  "Test inputs missing:",
  ["SENTRY_ISSUE_ID", "ENTIRE_REPO"]
    .filter((k) => !values[k])
    .join(", ") || "none",
);
if (process.argv.includes("--check") || !pairs.length) process.exit(0);
const cfg = parseEnv(readFileSync(".env.local", "utf8"));
if (
  !/^(?:anonymous:)?anonymous-[a-zA-Z\d_-]+$/.test(
    cfg.CONVEX_DEPLOYMENT ?? "",
  ) ||
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(cfg.NEXT_PUBLIC_CONVEX_URL ?? "") ||
  cfg.CONVEX_DEPLOY_KEY ||
  cfg.CONVEX_SELF_HOSTED_URL ||
  cfg.CONVEX_SELF_HOSTED_ADMIN_KEY ||
  Object.keys(process.env).some((key) =>
    [
      "CONVEX_DEPLOYMENT",
      "CONVEX_DEPLOY_KEY",
      "CONVEX_SELF_HOSTED_URL",
      "CONVEX_SELF_HOSTED_ADMIN_KEY",
    ].includes(key),
  )
)
  stop(
    "This helper requires the existing anonymous loopback backend with no deployment overrides.",
  );
const auth = "convex/auth.config.ts",
  template = "config/auth.config.ts.example";
const pub = ".env.development.local";
const marker = "# Blackbox local AuthKit client\n";
const configureWorkOS = pairs.some(([k]) => k === "WORKOS_CLIENT_ID");
if (configureWorkOS) {
  if (existsSync(pub) && !readFileSync(pub, "utf8").startsWith(marker))
    stop(
      "Keep your existing frontend configuration. Configure WorkOS manually per README.",
    );
  if (
    existsSync(auth) &&
    readFileSync(auth, "utf8") !== readFileSync(template, "utf8")
  )
    stop(
      "Existing WorkOS configuration differs. Configure manually per README.",
    );
}
if (pairs.some(([, v]) => !/^[-A-Za-z0-9._~+=\/]+$/.test(v)))
  stop(
    "Unexpected character in credentials. Check for pasted quotes or whitespace.",
  );
const result = spawnSync("node_modules/.bin/convex", ["env", "set"], {
  input: pairs.map(([k, v]) => k + "=" + v).join("\n") + "\n",
  stdio: ["pipe", "ignore", "ignore"],
  env: { ...process.env, CONVEX_DEPLOYMENT: cfg.CONVEX_DEPLOYMENT },
});
if (result.status !== 0)
  stop(
    "Local configuration failed. Check for existing values and the running local backend. No values were printed.",
  );
if (configureWorkOS) {
  if (!existsSync(auth)) copyFileSync(template, auth, constants.COPYFILE_EXCL);
  writeFileSync(
    pub,
    marker +
      "NEXT_PUBLIC_WORKOS_CLIENT_ID=" +
      values.WORKOS_CLIENT_ID +
      "\nNEXT_PUBLIC_WORKOS_REDIRECT_URI=http://127.0.0.1:3000/\n",
    { mode: 0o600 },
  );
}
console.log(
  "Configured complete groups on local Convex. Reload the app after Next.js restarts.",
);
