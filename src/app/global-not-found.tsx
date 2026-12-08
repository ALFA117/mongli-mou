import type { Metadata } from "next";
import "./globals.css";
import { RaizHtml, VIEWPORT } from "@/components/layout/RaizHtml";
import { SITE } from "@/lib/site";
import NoEncontrada from "./(es)/not-found";

/* 404 de las URL que no coinciden con ninguna ruta. Con dos layouts raíz ((es) y en/) no hay un layout
   común donde montar not-found.tsx, así que Next usa este archivo (experimental.globalNotFound). */
export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: "Página no encontrada · Mongli.mou",
  robots: { index: false, follow: true },
};

export const viewport = VIEWPORT;

export default function GlobalNotFound() {
  return (
    <RaizHtml lang="es-MX">
      <NoEncontrada />
    </RaizHtml>
  );
}
