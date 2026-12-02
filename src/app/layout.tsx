import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nwoke - Your intelligent workspace",
  description: "Write, think, research and run your work with Nwoke AI.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <ClerkProvider
          signInUrl="/sign-in"
          signUpUrl="/sign-up"
          signInFallbackRedirectUrl="/workspace"
          signUpFallbackRedirectUrl="/workspace"
          signInForceRedirectUrl="/workspace"
          signUpForceRedirectUrl="/workspace"
        >
          {children}
        </ClerkProvider>
      </body>
    </html>
  );
}