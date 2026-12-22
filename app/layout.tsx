import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://fonlock.ispflow.co.ke"),
  title: {
    default: "FonLock | Responsible device-financing management",
    template: "%s | FonLock",
  },
  description:
    "Manage transparent device-financing agreements, verified payments and consent-led device enrolment for your business.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
