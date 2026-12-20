import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://main.dy3m6l0h1cobn.amplifyapp.com"),
  title: "FOGLINE — Winter Fog Connection Risk Engine for Indian Railways",
  description:
    "Event-driven winter fog delay engine on AWS Amplify, DynamoDB, EventBridge, Lambda, and SNS for separate-ticket Indian railway journeys.",
  openGraph: {
    type: "website",
    title: "FOGLINE — Winter Fog Connection Risk Engine",
    description:
      "Predict separate-ticket missed rail connections before the junction, select the earliest viable fallback train, and suppress duplicate alerts on AWS.",
    images: [
      {
        url: "/og-preview.png",
        width: 1200,
        height: 630,
        alt: "Fogline Winter Fog Connection Risk Engine",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "FOGLINE — Winter Fog Connection Risk Engine",
    description:
      "Event-driven winter fog connection monitor for Indian Railways on AWS Amplify Gen 2.",
    images: ["/og-preview.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen overflow-x-hidden bg-[#F4F6F9] text-[#0F172A] antialiased">
        {children}
      </body>
    </html>
  );
}
