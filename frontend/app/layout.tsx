import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ELVARIS ARBITRAGE TERMINAL | Elvaris Capital",
  description:
    "Locally hosted cryptocurrency P2P & spot arbitrage intelligence terminal for INR/USDT.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased min-h-screen">{children}</body>
    </html>
  );
}
