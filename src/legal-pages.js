"use strict";
/**
 * Public HTML pages for OAuth consent / app verification (Google, etc.).
 * Served only from the IdP origin (e.g. https://flexidp.flexavior.com).
 * No authentication required for these routes.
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
  <meta name="description" content="${name} — Flexavior sign-in and identity service. Public information; no login required on this page." />
  <title>${escapeHtml(title)} — ${name}</title>
  <style>
    :root { font-family: system-ui, Segoe UI, sans-serif; line-height: 1.55; color: #1a1a1a; }
    body { max-width: 44rem; margin: 2rem auto; padding: 0 1rem; }
    .brand { display: flex; align-items: center; gap: 1rem; margin-bottom: 1.5rem; }
    h1 { font-size: 1.5rem; margin: 0 0 0.25rem; }
    h2 { font-size: 1.25rem; margin-top: 1.5rem; }
    h3 { font-size: 1.05rem; margin-top: 1.25rem; }
    .muted { color: #555; font-size: 0.95rem; }
    .public-banner { background: #f0f9ff; border: 1px solid #bae6fd; padding: 0.75rem 1rem; border-radius: 6px; margin-bottom: 1.25rem; font-size: 0.95rem; }
    nav { margin: 1.5rem 0; font-size: 0.9rem; }
    nav a { margin-right: 1rem; }
    footer { margin-top: 2rem; font-size: 0.85rem; color: #666; border-top: 1px solid #e5e5e5; padding-top: 1rem; }
    ul { padding-left: 1.25rem; }
    li { margin-bottom: 0.35rem; }
  </style>
</head>
<body>
  <header class="brand">
    ${logoImg}
    <div>
      <h1>${name}</h1>
      <p class="muted">Sign-in and identity for Flexavior applications</p>
    </div>
  </header>
  <nav>
    <a href="/">Home</a>
    <a href="/privacy-policy">Privacy policy</a>
    <a href="/terms-of-service">Terms of service</a>
  </nav>
  <main>${bodyHtml}</main>
  <footer>
    <p><strong>${name}</strong> — operated by Flexavior for workforce and business applications.</p>
    <p>Service URL: <a href="${issuer}">${issuer}</a></p>
    <p>Email: <a href="mailto:${escapeHtml(cfg.brand.supportEmail)}">${escapeHtml(cfg.brand.supportEmail)}</a></p>
    <p>General enquiry: <a href="${escapeHtml(cfg.brand.enquiryUrl)}" rel="noopener noreferrer">General Enquiry (flexavior.com)</a></p>
  </footer>
</body>
</html>`;
}

function homeBody(cfg) {
  const name = escapeHtml(cfg.brand.appName);
  return `
    <p class="public-banner"><strong>Public page.</strong> You do not need to sign in to read this information. Sign-in is only required when you use a Flexavior application that links you here for authentication.</p>
    <h2>Application purpose</h2>
    <p><strong>${name}</strong> is Flexavior’s <strong>identity and sign-in service</strong>. It lets authorized users authenticate to Flexavior software (for example workforce, training, or dashboard applications) using their organization account or supported sign-in providers such as Google.</p>
    <p>This service:</p>
    <ul>
      <li>Verifies identity through OAuth 2.0 / OpenID Connect (e.g. Google sign-in).</li>
      <li>Issues short-lived, signed session tokens for registered Flexavior applications.</li>
      <li>Records security-related events (such as sign-in success or blocked sign-in) to protect accounts.</li>
    </ul>
    <p>${name} is <strong>not</strong> a public social network, advertising product, or generative-AI service. We use Google account data <strong>only</strong> to authenticate users who already have access through their organization or Flexavior service provider.</p>
    <h2>Google user data</h2>
    <p>When you choose “Sign in with Google,” we request limited profile information (typically your name, email address, and profile picture) to identify your account and complete login. We use this data <strong>only</strong> to provide and improve user authentication, in line with the <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener noreferrer">Google API Services User Data Policy</a>, including Limited Use requirements. We do <strong>not</strong> use Google user data for advertising, sale to third parties, creditworthiness, or any purpose unrelated to authentication and account security.</p>
    <p>We do <strong>not</strong> use Google APIs to create, distribute, or facilitate non-consensual intimate imagery (NCII) or other prohibited content.</p>
    <h2>Who operates this service</h2>
    <p>Flexavior operates ${name} at ${escapeHtml(cfg.issuer)}. The marketing website <code>www.flexavior.com</code> is separate; application sign-in for verified OAuth flows is handled on this host.</p>
    <h2>Technical overview (for administrators)</h2>
    <ul>
      <li>Public health check: <code>GET /health</code></li>
      <li>Token verification keys: <code>GET /jwks</code></li>
      <li>OAuth provider callback (server-side only): <code>/oauth/callback/google</code></li>
    </ul>
    <p class="muted">For privacy practices see <a href="/privacy-policy">Privacy policy</a>. For acceptable use see <a href="/terms-of-service">Terms of service</a>.</p>`;
}

function privacyBody(cfg) {
  const updated = escapeHtml(cfg.brand.policyUpdated || "2026-12-15");
  const name = escapeHtml(cfg.brand.appName);
  return `
    <h2>Privacy policy</h2>
    <p class="muted">Last updated: ${updated}</p>
    <p>This Privacy Policy describes how <strong>${name}</strong> (“we”, “Flexavior”) collects, uses, stores, and protects information when you use our identity and sign-in service at ${escapeHtml(cfg.issuer)}.</p>

    <h3>1. Scope</h3>
    <p>This policy applies to ${name} and the authentication flows it provides for Flexavior applications. It does not replace the privacy policies of individual applications you access after sign-in.</p>

    <h3>2. Information we collect</h3>
    <p><strong>From sign-in providers (e.g. Google):</strong> When you use federated sign-in, we receive information the provider shares with us, typically including your email address, display name, profile picture URL, and a provider-specific account identifier. We request only scopes needed for authentication (such as OpenID, email, and profile).</p>
    <p><strong>From your organization (gatekeeper / business systems):</strong> We may receive an internal user identifier and role information when linking your provider account to your organization’s user record. Passwords are verified by the business system; we do not store passwords in ${name}.</p>
    <p><strong>Session and security data:</strong> We create signed session tokens (JWTs) for registered applications. We may store session metadata including IP address, browser or device user-agent string, sign-in timestamp, OAuth provider name, and audit events (e.g. successful login, blocked concurrent login).</p>
    <p><strong>We do not</strong> intentionally collect sensitive categories (such as health or biometric data) through ${name}. We do not collect payment card data on this service.</p>

    <h3>3. How we use information</h3>
    <ul>
      <li>Authenticate you and issue access tokens to applications you are authorized to use.</li>
      <li>Enforce security policies (for example limiting concurrent sessions from different locations).</li>
      <li>Maintain audit logs for security and compliance.</li>
      <li>Respond to support enquiries related to sign-in or this policy.</li>
    </ul>

    <h3>4. Google user data — Limited Use</h3>
    <p>Our use of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements. Google user data is used <strong>only</strong> to provide user-facing authentication and account security features. We do not use Google user data for serving ads, selling to data brokers, determining creditworthiness, or unrelated machine-learning or generative-AI products. We do not use Google APIs for any prohibited purposes, including non-consensual intimate imagery.</p>

    <h3>5. Sharing and disclosure</h3>
    <p>We share identity assertions only with <strong>registered Flexavior service providers</strong> (applications configured to trust ${name}) as needed to complete sign-in—typically a signed token containing your user id, email, name, and role where applicable. We do not sell personal information. We may disclose information if required by law or to protect the security of our users and systems.</p>

    <h3>6. Retention</h3>
    <p>Session tokens and one-time authorization codes are short-lived. Audit and session records are retained for a period consistent with security and organizational policy, then deleted or anonymized where practicable. Your organization may set stricter retention rules for linked accounts.</p>

    <h3>7. Security</h3>
    <p>We use industry-standard practices including TLS for data in transit, signed tokens (RS256), separation of the IdP database from business databases, and access controls on production systems. No system is perfectly secure; report concerns via the contact channels below.</p>

    <h3>8. Your rights and choices</h3>
    <p>Depending on your location, you may have rights to access, correct, or delete personal data. Many requests are fulfilled through your employer or the administrator of the Flexavior application you use. You may also contact us using the details below.</p>

    <h3>9. Children</h3>
    <p>${name} is intended for authorized workforce and business users. It is not directed at children under 13 (or the applicable age in your jurisdiction).</p>

    <h3>10. Changes</h3>
    <p>We may update this policy. The “Last updated” date at the top will change when we do. Continued use after changes constitutes acceptance where permitted by law.</p>

    <h3>11. Contact</h3>
    <p>If you have questions about this Privacy Policy, contact us via the
    <a href="${escapeHtml(cfg.brand.enquiryUrl)}" rel="noopener noreferrer">General Enquiry page</a>
    or email <a href="mailto:${escapeHtml(cfg.brand.supportEmail)}">${escapeHtml(cfg.brand.supportEmail)}</a>.</p>`;
}

function termsBody(cfg) {
  const updated = escapeHtml(cfg.brand.policyUpdated || "2026-12-15");
  const name = escapeHtml(cfg.brand.appName);
  return `
    <h2>Terms of service</h2>
    <p class="muted">Last updated: ${updated}</p>
    <p>Use of <strong>${name}</strong> is limited to authorized users of Flexavior applications registered with this identity service.</p>
    <ul>
      <li>You must use sign-in only on applications operated by or contracted with Flexavior.</li>
      <li>You must not attempt to bypass authentication, copy signing keys, or misuse API credentials.</li>
      <li>Sessions may be limited to one active location per account (organization policy).</li>
      <li>We may suspend access for abuse or security incidents.</li>
      <li>Google user data obtained through this service must be used only as described in our Privacy Policy and Google’s Limited Use requirements.</li>
    </ul>
    <p>Service is provided as-is for authentication; application terms are governed by each service provider.</p>`;
}

function sendPublicHtml(res, html) {
  res.setHeader("Cache-Control", "public, max-age=300");
  res.type("html").send(html);
}

function registerLegalRoutes(app, cfg) {
  const home = () => pageShell(cfg, { title: "Home", bodyHtml: homeBody(cfg) });
  const privacy = () => pageShell(cfg, { title: "Privacy policy", bodyHtml: privacyBody(cfg) });
  const terms = () => pageShell(cfg, { title: "Terms of service", bodyHtml: termsBody(cfg) });

  app.get("/", (req, res) => sendPublicHtml(res, home()));
  app.get("/privacy-policy", (req, res) => sendPublicHtml(res, privacy()));
  app.get("/privacy_policy", (req, res) => sendPublicHtml(res, privacy()));
  app.get("/terms-of-service", (req, res) => sendPublicHtml(res, terms()));
  app.get("/terms_of_service", (req, res) => sendPublicHtml(res, terms()));
}

module.exports = { registerLegalRoutes, pageShell };