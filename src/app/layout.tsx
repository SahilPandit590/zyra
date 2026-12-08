import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { ToastProvider } from "@/components/ui/toast";
import { buildBaseMetadata } from "@/lib/metadata";
import "./globals.css";

export const metadata: Metadata = buildBaseMetadata();

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#F7F8FA] text-[#17202A] font-sans">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
