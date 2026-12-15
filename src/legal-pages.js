"use strict";
/**
 * Public HTML pages for OAuth consent / app verification (Google, etc.).
 * Served only from the IdP origin (e.g. https://flexidp.flexavior.com).
 */

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function pageShell(cfg, { title, bodyHtml }) {
  const name = escapeHtml(cfg.brand.appName);
  const issuer = escapeHtml(cfg.issuer);
  const logo = cfg.brand.logoUrl ? escapeHtml(cfg.brand.logoUrl) : "";
  const logoImg = logo
    ? `<img src="${logo}" alt="${name} logo" width="64" height="64" style="border-radius:8px" />`
    : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} — ${name}</title>
  <style>
    :root { font-family: system-ui, Segoe UI, sans-serif; line-height: 1.5; color: #1a1a1a; }
    body { max-width: 42rem; margin: 2rem auto; padding: 0 1rem; }
    .brand { display: flex; align-items: center; gap: 1rem; margin-bottom: 1.5rem; }
    h1 { font-size: 1.5rem; margin: 0 0 0.25rem; }
    .muted { color: #555; font-size: 0.95rem; }
    nav { margin: 1.5rem 0; font-size: 0.9rem; }
    nav a { margin-right: 1rem; }
    footer { margin-top: 2rem; font-size: 0.85rem; color: #666; }
  </style>
</head>
<body>
  <header class="brand">
    ${logoImg}
    <div>
      <h1>${name}</h1>
      <p class="muted">Flexavior identity provider (OAuth 2.0 / OpenID Connect)</p>
    </div>
  </header>
  <nav>
    <a href="/">Home</a>
    <a href="/privacy-policy">Privacy policy</a>
    <a href="/terms-of-service">Terms of service</a>
  </nav>
  <main>${bodyHtml}</main>
  <footer>
    <p>Service URL: <a href="${issuer}">${issuer}</a></p>
    <p>Email: <a href="mailto:${escapeHtml(cfg.brand.supportEmail)}">${escapeHtml(cfg.brand.supportEmail)}</a></p>
    <p>General enquiry: <a href="${escapeHtml(cfg.brand.enquiryUrl)}" rel="noopener noreferrer">flexavior.com general enquiry</a></p>
  </footer>
</body>
</html>`;
}

function homeBody(cfg) {
  return `
    <h2>Sign-in for Flexavior applications</h2>
    <p>${escapeHtml(cfg.brand.appName)} is the <strong>authorization server</strong> for Flexavior service providers.
    It is <em>not</em> the static marketing site on S3 (<code>www.flexavior.com</code>).</p>
    <ul>
      <li>Google and Facebook sign-in callbacks: <code>/oauth/callback/&lt;provider&gt;</code> on this host only.</li>
      <li>API: <code>GET /health</code>, <code>GET /jwks</code>, <code>POST /oauth/token</code> (confidential clients).</li>
      <li>Service providers verify <strong>RS256 JWTs</strong> using <code>/jwks</code> (<code>iss</code>, <code>aud</code>, <code>exp</code>).</li>
    </ul>
    <p class="muted">Static pages without a server cannot receive OAuth redirects or issue sessions. Use this IdP for verified OAuth apps.</p>`;
}

function privacyBody(cfg) {
  const updated = escapeHtml(cfg.brand.policyUpdated || "2026-12-15");
  return `
    <h2>Privacy policy</h2>
    <p class="muted">Last updated: ${updated}</p>
    <p>${escapeHtml(cfg.brand.appName)} ("we", Flexavior) operates the identity service at ${escapeHtml(cfg.issuer)}.</p>
    <h3>What we process</h3>
    <ul>
      <li><strong>Sign-in:</strong> email, name, and profile picture from Google/Facebook when you choose SSO; password verification is delegated to your organization's gatekeeper (we do not store passwords).</li>
      <li><strong>Session:</strong> signed JWTs for registered applications; session metadata (IP, user agent, timestamps) in our IdP database for security and single-location policy.</li>
      <li><strong>Audit:</strong> login allow/deny events without storing credentials.</li>
    </ul>
    <h3>What we do not do</h3>
    <ul>
      <li>We do not sell personal data.</li>
      <li>We do not use Google data for advertising.</li>
      <li>We do not host the public marketing website; application login flows use this IdP host only.</li>
    </ul>
    <h3>Questions about this policy</h3>
    <p>If you have questions about this Privacy Policy, contact us via the
    <a href="${escapeHtml(cfg.brand.enquiryUrl)}" rel="noopener noreferrer">General Enquiry page</a>
    or email <a href="mailto:${escapeHtml(cfg.brand.supportEmail)}">${escapeHtml(cfg.brand.supportEmail)}</a>.</p>
    <h3>Retention & rights</h3>
    <p>Retention follows your organization's policies and applicable law. Use the enquiry channels above for access or deletion requests routed through your service provider administrator.</p>`;
}

function termsBody(cfg) {
  const updated = escapeHtml(cfg.brand.policyUpdated || "2026-12-15");
  return `
    <h2>Terms of service</h2>
    <p class="muted">Last updated: ${updated}</p>
    <p>Use of ${escapeHtml(cfg.brand.appName)} is limited to authorized users of Flexavior applications registered with this IdP.</p>
    <ul>
      <li>You must use SSO only on applications operated by or contracted with Flexavior.</li>
      <li>You must not attempt to bypass authentication, copy signing keys, or misuse API credentials.</li>
      <li>Sessions may be limited to one active location per account (organization policy).</li>
      <li>We may suspend access for abuse or security incidents.</li>
    </ul>
    <p>Service is provided as-is for authentication; application terms are governed by each service provider.</p>`;
}

function registerLegalRoutes(app, cfg) {
  app.get("/", (req, res) => {
    res.type("html").send(pageShell(cfg, { title: "Home", bodyHtml: homeBody(cfg) }));
  });
  app.get("/privacy-policy", (req, res) => {
    res.type("html").send(pageShell(cfg, { title: "Privacy policy", bodyHtml: privacyBody(cfg) }));
  });
  app.get("/terms-of-service", (req, res) => {
    res.type("html").send(pageShell(cfg, { title: "Terms of service", bodyHtml: termsBody(cfg) }));
  });
}

module.exports = { registerLegalRoutes, pageShell };