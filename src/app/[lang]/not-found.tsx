import type { Metadata } from "next";
import { NoEncontrada } from "@/components/paginas/NoEncontrada";
import { meta404 } from "@/lib/idioma-servidor";

export async function generateMetadata(): Promise<Metadata> {
  return meta404();
}

export default function NotFound() {
  return <NoEncontrada />;
}
