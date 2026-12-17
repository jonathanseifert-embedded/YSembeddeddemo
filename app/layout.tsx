import type { Metadata } from "next";
import { Oswald, Roboto, Source_Code_Pro } from "next/font/google";
import "./globals.css";

const oswald = Oswald({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-heading" });
const roboto = Roboto({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--font-body" });
const code = Source_Code_Pro({ subsets: ["latin"], weight: ["400"], variable: "--font-code" });

export const metadata: Metadata = {
  title: "Yardstik Integration Builder",
  description: "Plan a Yardstik integration (Connect, Embed or Build) and download the process and API calls as a PDF.",
  robots: { index: false, follow: false },
  icons: { icon: "https://app.yardstik.com/favicon.ico" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${oswald.variable} ${roboto.variable} ${code.variable}`}>
      <body>{children}</body>
    </html>
  );
}
