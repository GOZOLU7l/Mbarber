import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { MARCA } from "@/lib/config/marca";
import "./globals.css";

const titular = localFont({
  src: [
    { path: "../assets/fonts/barlow-condensed-latin-800-italic.woff2", weight: "800", style: "italic" },
    { path: "../assets/fonts/barlow-condensed-latin-700-italic.woff2", weight: "700", style: "italic" },
    { path: "../assets/fonts/barlow-condensed-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--fuente-titular",
  display: "swap",
});

const texto = localFont({
  src: [
    { path: "../assets/fonts/inter-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../assets/fonts/inter-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "../assets/fonts/inter-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--fuente-texto",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: `${MARCA.nombre} · Barbería`, template: `%s · ${MARCA.nombre}` },
  description: MARCA.descripcion,
  applicationName: MARCA.nombre,
};

export const viewport: Viewport = {
  themeColor: MARCA.colores.noche,
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-PE" className={`${titular.variable} ${texto.variable}`}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
