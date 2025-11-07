import type { Metadata } from "next";
import { Nunito } from "next/font/google";
import "@/styles/globals.css";


const nunito = Nunito({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Eloide ERP",
  description: "A nova geração de gestão empresarial",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${nunito.variable} antialiased font-sans dark`}
      >
        {children}
      </body>
    </html>
  );
}
