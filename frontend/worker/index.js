// Cloudflare Worker for the portal. Static files (dist/) are served by Workers Static Assets;
// only /api/* reaches this script (run_worker_first in wrangler.jsonc). It forwards those
// requests to the backend so the browser only ever talks to one origin, and session cookies
// stay SameSite=Lax (docs/08-free-tier-hosting.md). Set BACKEND_URL and PROXY_SECRET in the
// Worker's Settings → Variables and Secrets.
// The Android app (android/, package online.isfcu.portal) opens this site full screen only if the
// site names the app's signing key here. The fingerprint is of the key in ISF-app-signing on the
// Chairperson's computer (see android/README.md).
const ASSET_LINKS = [{
  relation: ["delegate_permission/common.handle_all_urls"],
  target: {
    namespace: "android_app",
    package_name: "online.isfcu.portal",
    sha256_cert_fingerprints: ["20:AA:70:C4:EA:35:17:7B:F1:29:72:1B:BA:DF:81:52:F8:4B:0A:28:5A:E7:30:9E:0B:CF:66:E6:60:2D:3D:35"],
  },
}];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/.well-known/assetlinks.json") {
      return Response.json(ASSET_LINKS, { headers: { "cache-control": "public, max-age=3600" } });
    }
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    // Misconfiguration shows up as a readable error instead of a bare 500.
    let target;
    try {
      target = new URL(url.pathname + url.search, env.BACKEND_URL);
    } catch {
      return proxyError("BACKEND_URL is not set (or not a full https:// address) in the Worker's runtime Variables and Secrets.");
    }
    if (!env.PROXY_SECRET) {
      return proxyError("PROXY_SECRET is not set in the Worker's runtime Variables and Secrets.");
    }
    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.set("x-proxy-secret", env.PROXY_SECRET);
    // Overwrite anything the visitor sent: the backend trusts this for login rate limiting.
    headers.set("x-real-client-ip", request.headers.get("cf-connecting-ip") ?? "");

    const hasBody = !["GET", "HEAD"].includes(request.method);
    try {
      return await fetch(target, {
        method: request.method,
        headers,
        body: hasBody ? request.body : undefined,
        redirect: "manual",
      });
    } catch (e) {
      return proxyError(`Could not reach the backend at ${target.origin}: ${e}`, 502);
    }
  },
};

function proxyError(message, status = 500) {
  return Response.json({ error: { code: "PROXY_ERROR", message } }, { status });
}
