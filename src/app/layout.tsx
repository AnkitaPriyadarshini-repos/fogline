import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FOGLINE — Winter Fog Delay Engine for Indian Railways",
  description:
    "Event-driven railway connection risk console powered by AWS Amplify, DynamoDB, EventBridge, Lambda, and SNS.",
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
