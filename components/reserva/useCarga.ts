"use client";

import { useEffect, useEffectEvent, useState } from "react";

export type Carga<T> = { estado: "cargando" } | { estado: "error"; mensaje: string } | { estado: "listo"; datos: T };

/**
 * Carga datos asociados a una «clave» (los parámetros de la consulta).
 * Mientras el resultado guardado no corresponda a la clave actual se considera «cargando»,
 * sin poner estado de forma síncrona dentro del efecto. Con clave null no se consulta nada.
 */
export function useCarga<T>(clave: string | null, cargar: () => Promise<T>, alListo?: (datos: T) => void): Carga<T> | null {
  const [resultado, setResultado] = useState<{ clave: string; carga: Carga<T> } | null>(null);
  const ejecutar = useEffectEvent(cargar);
  const notificar = useEffectEvent((datos: T) => alListo?.(datos));

  useEffect(() => {
    if (clave === null) return;
    let vigente = true;
    ejecutar()
      .then((datos) => {
        if (!vigente) return;
        setResultado({ clave, carga: { estado: "listo", datos } });
        notificar(datos);
      })
      .catch((e: unknown) => {
        if (vigente) setResultado({ clave, carga: { estado: "error", mensaje: e instanceof Error ? e.message : "Error" } });
      });
    return () => {
      vigente = false;
    };
  }, [clave]);

  if (clave === null) return null;
  if (!resultado || resultado.clave !== clave) return { estado: "cargando" };
  return resultado.carga;
}
