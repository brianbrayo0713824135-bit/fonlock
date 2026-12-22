import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FonLock | Smart Device Management",
  description:
    "A responsible device-financing management platform for businesses and their customers.",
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
