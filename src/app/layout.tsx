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
      <body className="min-h-screen bg-[#F7F7F5] text-[#111111] antialiased">
        {children}
      </body>
    </html>
  );
}
