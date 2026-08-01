#!/usr/bin/env node
/*
 * One-time (or token-rotation) setup for the Release workflow.
 *
 * Mints a Chrome Web Store *publish* refresh token via an interactive browser
 * consent, then pushes all four release secrets to the GitHub repo with `gh`.
 *
 * Everything here is automated EXCEPT the consent itself: the Web Store publish
 * API is 3-legged USER OAuth, so a human must approve the `chromewebstore`
 * scope in a browser — signed in as an account that has publish rights to the
 * extension. (A GCP service account / gcloud credential can't stand in for it.)
 *
 * Prerequisites:
 *   1. A "Desktop app" OAuth 2.0 client in the Cloud Console
 *      (APIs & Services -> Credentials -> Create credentials -> OAuth client ID
 *      -> Desktop app). Desktop clients allow the loopback redirect this script
 *      uses; a "Web application" client would reject the random port.
 *   2. The extension's ID from its Web Store dashboard listing (a listing must
 *      exist — the first upload is done by hand in the dashboard).
 *   3. `gh` authenticated with repo access (already the case here).
 *
 * Usage (prompts if any are omitted):
 *   CLIENT_ID=… CLIENT_SECRET=… EXTENSION_ID=… node scripts/get-cws-refresh-token.mjs
 */

import http from "node:http";
import https from "node:https";
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const REPO = "nonbreakingspaceltd/shopify-admin-dark";
const SCOPE = "https://www.googleapis.com/auth/chromewebstore";

async function ask(question, preset) {
  if (preset) return preset;
  const rl = createInterface({ input, output });
  const answer = (await rl.question(question)).trim();
  rl.close();
  return answer;
}

function postForm(host, path, form) {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams(form).toString();
    const req = https.request(
      {
        host,
        path,
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, body: data }));
      },
    );
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

const clientId = await ask("OAuth client ID: ", process.env.CLIENT_ID);
const clientSecret = await ask("OAuth client secret: ", process.env.CLIENT_SECRET);
const extensionId = await ask("Extension ID: ", process.env.EXTENSION_ID);
if (!clientId || !clientSecret || !extensionId) {
  console.error("client id, client secret and extension id are all required.");
  process.exit(1);
}

// Loopback listener to catch Google's OAuth redirect (127.0.0.1, random port).
const server = http.createServer();
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const redirectUri = `http://127.0.0.1:${server.address().port}`;

const authUrl =
  "https://accounts.google.com/o/oauth2/v2/auth?" +
  new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPE,
    access_type: "offline", // ask for a refresh token, not just an access token
    prompt: "consent", // force the consent so a refresh token is always issued
  }).toString();

const code = await new Promise((resolve, reject) => {
  server.on("request", (req, res) => {
    const u = new URL(req.url, redirectUri);
    const c = u.searchParams.get("code");
    const e = u.searchParams.get("error");
    if (!c && !e) {
      res.statusCode = 204; // ignore favicon / stray hits
      res.end();
      return;
    }
    res.end(c ? "Chrome Web Store auth complete — you can close this tab." : `Auth failed: ${e}`);
    server.close();
    if (c) resolve(c);
    else reject(new Error(e));
  });
  console.log("\nOpen this URL, signed in as the extension's publisher account:\n\n" + authUrl + "\n");
  try {
    execFileSync("open", [authUrl]); // macOS; harmless no-op elsewhere
  } catch {
    /* user opens it manually */
  }
});

const token = await postForm("oauth2.googleapis.com", "/token", {
  code,
  client_id: clientId,
  client_secret: clientSecret,
  redirect_uri: redirectUri,
  grant_type: "authorization_code",
});
const json = JSON.parse(token.body);
if (!json.refresh_token) {
  console.error("No refresh_token in token response:\n" + token.body);
  process.exit(1);
}

function setSecret(name, value) {
  execFileSync("gh", ["secret", "set", name, "--repo", REPO], { input: value });
  console.log("  set " + name);
}

console.log("\nPushing secrets to " + REPO + ":");
setSecret("CWS_CLIENT_ID", clientId);
setSecret("CWS_CLIENT_SECRET", clientSecret);
setSecret("CWS_REFRESH_TOKEN", json.refresh_token);
setSecret("CWS_EXTENSION_ID", extensionId);
console.log("\nDone — the Release workflow can now publish.");
