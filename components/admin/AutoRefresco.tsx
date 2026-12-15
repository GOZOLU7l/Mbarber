"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Revalida la vista al recuperar el foco y cada cierto tiempo (consultas moderadas). */
export function AutoRefresco({ segundos = 45 }: { segundos?: number }) {
  const router = useRouter();
  useEffect(() => {
    const refrescar = () => document.visibilityState === "visible" && router.refresh();
    window.addEventListener("focus", refrescar);
    document.addEventListener("visibilitychange", refrescar);
    const t = setInterval(refrescar, segundos * 1000);
    return () => {
      window.removeEventListener("focus", refrescar);
      document.removeEventListener("visibilitychange", refrescar);
      clearInterval(t);
    };
  }, [router, segundos]);
  return null;
}
