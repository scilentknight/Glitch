import { Inter, Orbitron } from "next/font/google";
import { env } from "@/lib/env";
import CommerceShell from "@/components/commerce/CommerceShell";
import { MotionLayer, StoreFooter, StoreHeader } from "@/components/store/Chrome";
import "./globals.css";

const display = Orbitron({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-display",
  preload: true,
  fallback: ["Eurostile", "Bank Gothic", "sans-serif"],
});
const body = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-body",
  preload: true,
  fallback: ["Montserrat", "system-ui", "sans-serif"],
});
const description =
  "Independent streetwear from Kathmandu. Shop technical layers, limited drops and everyday uniforms from GLITCH. You are the anomaly.";

export const metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_APP_URL),
  title: { default: "GLITCH — DEFY THE CODE", template: "%s | GLITCH" },
  description,
  openGraph: {
    type: "website",
    siteName: "GLITCH",
    title: "GLITCH — DEFY THE CODE",
    description,
    images: [
      {
        url: "/editorial/campaign.webp",
        width: 1280,
        height: 720,
        alt: "The GLITCH campaign, Kathmandu",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "GLITCH — DEFY THE CODE",
    description,
    images: ["/editorial/campaign.webp"],
  },
};
export const viewport = {
  themeColor: "#000000",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <StoreHeader />
        <div id="main-content" tabIndex={-1}>
          {children}
        </div>
        <StoreFooter />
        <CommerceShell />
        <MotionLayer />
      </body>
    </html>
  );
}
