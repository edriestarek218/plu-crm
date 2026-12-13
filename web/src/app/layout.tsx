import type { Metadata } from "next";
import { Fraunces, IBM_Plex_Sans, IBM_Plex_Sans_Arabic } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";

const display = Fraunces({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-fraunces-loaded", display: "swap" });
const body = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-loaded", display: "swap" });
const arabic = IBM_Plex_Sans_Arabic({ subsets: ["arabic"], weight: ["400", "500", "600"], variable: "--font-arabic-loaded", display: "swap" });

export const metadata: Metadata = {
  title: "PLU",
  description: "PLU is a configurable CRM. Powered by ScorTech.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const dir = jar.get("plu_dir")?.value === "rtl" ? "rtl" : "ltr";
  return (
    <html lang={dir === "rtl" ? "ar" : "en"} dir={dir} className={`${display.variable} ${body.variable} ${arabic.variable}`}>
      <body>{children}</body>
    </html>
  );
}
