import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./globals.css";

export const metadata: Metadata = {
  title: "PLU",
  description: "PLU is a configurable CRM. Powered by ScorTech.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const dir = jar.get("plu_dir")?.value === "rtl" ? "rtl" : "ltr";
  return (
    <html lang={dir === "rtl" ? "ar" : "en"} dir={dir}>
      <body>{children}</body>
    </html>
  );
}
