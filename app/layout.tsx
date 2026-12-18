import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FetchLab — REST API Client in Your Browser",
  description:
    "Test any REST API from your browser: build requests with params, headers, auth and JSON bodies, see status, timing and pretty JSON responses, and copy the request as cURL. Free, no sign-up, 100% client-side.",
  keywords: [
    "rest api client",
    "api tester",
    "http client",
    "fetch api",
    "curl generator",
    "api testing tool",
    "json viewer",
    "postman alternative",
    "rest client online",
    "api request tester",
  ],
  openGraph: {
    title: "FetchLab — REST API Client in Your Browser",
    description:
      "Build a request, hit send, read the response — status, timing, headers and pretty JSON. Free, no sign-up, nothing uploaded.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-100 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
