import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Responsible device-financing management",
  description:
    "FonLock helps businesses manage device-financing agreements, verified payments and consent-led device enrolment.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "FonLock",
    title: "FonLock | Responsible device-financing management",
    description:
      "Manage transparent device-financing agreements, verified payments and consent-led device enrolment.",
    locale: "en_KE",
  },
  twitter: {
    card: "summary",
    title: "FonLock | Responsible device-financing management",
    description:
      "Manage transparent device-financing agreements and verified payments.",
  },
};

const principles = [
  {
    number: "01",
    title: "Clear agreements",
    description:
      "Keep customer, device and financing records connected to the agreement they belong to.",
  },
  {
    number: "02",
    title: "Verified payments",
    description:
      "Reconcile payment events on the server before changing a balance or device-management policy.",
  },
  {
    number: "03",
    title: "Consent-led enrolment",
    description:
      "Manage only devices enrolled through supported Android procedures and an informed agreement.",
  },
];

export default function Home() {
  return (
    <main>
      <header className="topbar">
        <a className="brand" href="/" aria-label="FonLock home">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>FonLock</span>
        </a>
        <span className="topbar-note">Smart Device Management</span>
        <nav className="nav-actions" aria-label="Account">
          <a className="nav-login" href="/login">Sign in</a>
          <a className="button-primary button-small" href="/register">Register business</a>
        </nav>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="status-dot" /> DEVICE FINANCE, MADE CLEAR</p>
          <h1>Better device finance starts with <span>trust.</span></h1>
          <p className="hero-description">
            A platform foundation for businesses to manage customer agreements,
            device enrolment and verified instalment payments responsibly.
          </p>
          <a className="text-link" href="#principles">
            Explore our approach <span aria-hidden="true">→</span>
          </a>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="device">
            <div className="device-camera" />
            <div className="device-screen">
              <div className="screen-lock">F</div>
              <div className="screen-line screen-line-wide" />
              <div className="screen-line" />
              <div className="screen-progress"><span /></div>
              <div className="screen-caption">Your device. Your agreement.</div>
            </div>
          </div>
          <div className="floating-card">
            <span className="card-icon" aria-hidden="true">✓</span>
            <span><strong>Consent first</strong><small>Supported enrolment only</small></span>
          </div>
        </div>
      </section>

      <section className="principles" id="principles">
        <div className="section-heading">
          <p className="eyebrow">BUILT ON THE RIGHT FOUNDATIONS</p>
          <h2>Management with responsibility at its core.</h2>
        </div>
        <div className="principle-grid">
          {principles.map((principle) => (
            <article className="principle" key={principle.number}>
              <span className="principle-number">{principle.number}</span>
              <h3>{principle.title}</h3>
              <p>{principle.description}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="footer">
        <a className="brand footer-brand" href="/">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>FonLock</span>
        </a>
        <p>Designed for transparent device financing in Kenya.</p>
      </footer>
    </main>
  );
}
