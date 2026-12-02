import type { Metadata } from "next";
import { Fraunces, IBM_Plex_Sans, IBM_Plex_Sans_Arabic } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";

const plex = IBM_Plex_Sans({
  variable: "--font-plex",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const arabic = IBM_Plex_Sans_Arabic({
  variable: "--font-arabic",
  subsets: ["arabic"],
  weight: ["400", "500", "600"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  weight: ["500", "600"],
});

export const metadata: Metadata = {
  title: "PLU",
  description: "PLU is a configurable CRM. Powered by Scortech.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const dir = jar.get("plu_dir")?.value === "rtl" ? "rtl" : "ltr";
  return (
    <html lang={dir === "rtl" ? "ar" : "en"} dir={dir} className={`${plex.variable} ${arabic.variable} ${fraunces.variable}`}>
      <body>{children}</body>
    </html>
  );
}
