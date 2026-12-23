import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Probe — Multi-Agent BYOK Research Studio",
  description:
    "Four-stage AI research pipeline (Search, Reader, Writer, Critic) with localStorage BYOK, conversation history, and starter Tavily quota.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#FAF9F6] text-[#1C1917] selection:bg-[#1F4E46]/15 selection:text-[#1F4E46]">
        {children}
      </body>
    </html>
  );
}
