// Root layout. Loads the livery fonts (Chakra Petch display, Barlow
// body) via next/font and wraps every page in the LiveryProvider so
// the --s1/--s2/--s3 tokens flip with the user's livery setting.

import type { Metadata } from "next";
import { Chakra_Petch, Barlow } from "next/font/google";
import "./globals.css";
import { LiveryProvider } from "@/components/design/LiveryProvider";

const display = Chakra_Petch({
  variable: "--font-display",
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  subsets: ["latin"],
  display: "swap",
});

const body = Barlow({
  variable: "--font-body",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Dream Garage",
  description: "Build a garage of real used-car listings.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${body.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <LiveryProvider>{children}</LiveryProvider>
      </body>
    </html>
  );
}
