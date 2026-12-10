import type { Metadata } from "next";
import { SessionRefresh } from "@/providers/session-refresh";
import { ThemeProvider } from "@/providers/theme-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "ChordPH",
  description: "ChordPH web application",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider>
          <SessionRefresh />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
