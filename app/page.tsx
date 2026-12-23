import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "FonLock | Responsible device financing",
  description:
    "Manage phone financing agreements, customers, repayments and consent-led Android device enrolment.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "FonLock",
    title: "FonLock | Responsible device financing",
    description:
      "Transparent financing operations and consent-led device management for businesses.",
    locale: "en_KE",
  },
};

const features = [
  ["Customer agreements", "Create clear financing terms, schedules and acceptance records."],
  ["Repayment operations", "Track balances, instalments, payments and customer receipts."],
  ["Device enrolment", "Connect eligible devices through supported, consent-led procedures."],
  ["Business controls", "Manage staff access, customers, inventory and tenant-scoped records."],
];

const faqs = [
  ["What is FonLock?", "FonLock is a device-financing operations platform for businesses and their customers."],
  ["Does installation make a device Device Owner?", "No. Ordinary app installation does not grant Device Owner privileges. Special provisioning requires supported hardware, procedures and appropriate authorization."],
  ["When is a payment confirmed?", "Only after the server validates a reconciled provider confirmation. An STK prompt or request is not proof of payment."],
  ["Is a customer APK available now?", "Yes. The latest owner-signed Android APK (0.1.7) is available directly from the download section below, with checksum and installation details on the release page."],
];

export default function Home() {
  return (
    <main className="public-site">
      <header className="topbar">
        <a className="brand" href="/" aria-label="FonLock home">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>FonLock</span>
        </a>
        <nav className="nav-actions" aria-label="Primary">
          <a className="nav-login" href="#features">Features</a>
          <a className="nav-login" href="#how-it-works">How it works</a>
          <a className="nav-login" href="/login">Sign in</a>
          <a className="button-primary button-small" href="/register">Register business</a>
        </nav>
      </header>

      <section className="hero public-hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="status-dot" /> RESPONSIBLE DEVICE FINANCING</p>
          <h1>Run phone financing with <span>clarity and control.</span></h1>
          <p className="hero-description">
            FonLock connects financing agreements, customers, repayments and consent-led
            Android device enrolment in one business workspace.
          </p>
          <div className="hero-actions">
            <a className="button-primary" href="/register">Register your business</a>
            <a className="text-link" href="#how-it-works">See how it works <span aria-hidden="true">→</span></a>
          </div>
        </div>
        <div className="hero-art public-hero-art" aria-label="FonLock platform overview">
          <div className="hero-dashboard-card">
            <p>Agreement overview</p>
            <strong>Transparent from start to settlement</strong>
            <div className="hero-dashboard-meter"><span /></div>
            <small>Financing • repayments • enrolment • support</small>
          </div>
        </div>
      </section>

      <section className="public-section" id="features">
        <div className="section-heading">
          <p className="eyebrow">ONE CONNECTED WORKSPACE</p>
          <h2>Built for businesses, staff and customers.</h2>
        </div>
        <div className="principle-grid public-feature-grid">
          {features.map(([title, description]) => (
            <article className="principle" key={title}>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="public-section public-process" id="how-it-works">
        <div className="section-heading">
          <p className="eyebrow">HOW IT WORKS</p>
          <h2>A clear journey from agreement to settlement.</h2>
        </div>
        <ol className="process-list">
          <li><strong>1. Configure</strong><span>Create customers, inventory records and financing terms.</span></li>
          <li><strong>2. Agree</strong><span>Share terms and record customer acceptance and consent.</span></li>
          <li><strong>3. Activate</strong><span>Use an expiring activation code for eligible supported devices.</span></li>
          <li><strong>4. Repay</strong><span>Track reconciled payments, balances and receipts.</span></li>
        </ol>
      </section>

      <section className="public-section public-benefits">
        <div>
          <p className="eyebrow">FOR FINANCING BUSINESSES</p>
          <h2>Operational control without compromising transparency.</h2>
        </div>
        <ul>
          <li>Tenant-scoped customer, agreement, payment and device records</li>
          <li>Backend-enforced staff permissions and audit activity</li>
          <li>Schedule and balance calculations based on stored agreement terms</li>
          <li>Customer disclosures, acceptance records and printable receipts</li>
        </ul>
      </section>

      <section className="public-section apk-section" id="android-app">
        <div>
          <p className="eyebrow">ANDROID APPLICATION</p>
          <h2>FonLock Mobile</h2>
          <p>Package <code>com.fonlock.mobile</code> • Version <strong>0.1.7 (8)</strong></p>
        </div>
        <div className="apk-status" role="status">
          <strong>Latest signed Android release: 0.1.7 (8)</strong>
          <p><strong>SHA-256:</strong> <code>61670EB89A1C3F0076C8EEBDA959BCCC573D93BC9BEC61086350900B93F2628E</code></p>
          <p>Download the verified customer APK directly, or open the release page for checksum and installation instructions.</p>
          <div className="apk-actions">
            <a className="button-primary" href="https://github.com/brianbrayo0713824135-bit/fonlock/releases/latest/download/app-release.apk">Download APK</a>
            <a className="button-secondary" href="https://github.com/brianbrayo0713824135-bit/fonlock/releases/tag/v0.1.7-fonlock-8">Release details</a>
          </div>
        </div>
      </section>

      <section className="public-section" id="release-requirements">
        <div className="section-heading">
          <p className="eyebrow">ANDROID RELEASE STATUS</p>
          <h2>Exact release requirements.</h2>
        </div>
        <div className="release-grid">
          <div><strong>Release signing</strong><p>Owner-provided protected keystore and credentials.</p></div>
          <div><strong>Stable hosting</strong><p>A permanent release URL outside expiring CI artifacts.</p></div>
          <div><strong>Verification</strong><p>Package, version, minimum SDK and signature verification.</p></div>
          <div><strong>Installation evidence</strong><p>ADB/emulator or physical-device installation results, if available.</p></div>
        </div>
      </section>

      <section className="public-section faq-section" id="faq">
        <div className="section-heading">
          <p className="eyebrow">FAQ</p>
          <h2>Common questions.</h2>
        </div>
        <div className="faq-list">
          {faqs.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="public-section support-section" id="support">
        <div>
          <p className="eyebrow">SUPPORT</p>
          <h2>Need help with FonLock?</h2>
        </div>
        <a className="button-primary" href="mailto:support@fonlock.ispflow.co.ke">Contact support</a>
      </section>

      <footer className="footer">
        <a className="brand footer-brand" href="/">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>FonLock</span>
        </a>
        <p>Responsible device financing for businesses in Kenya.</p>
      </footer>
    </main>
  );
}
