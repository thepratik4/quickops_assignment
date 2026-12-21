import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "QuickOps Queue",
  description: "Operational request triage and deterministic agent assignment",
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
