// Tipos compartidos entre servidor y cliente. Los ids bigint viajan como texto.

export interface SedeCat {
  id: string;
  nombre: string;
  direccion: string;
  zona: string;
  telefono: string | null;
  mapaUrl: string | null;
}

export interface OfertaCat {
  servicioId: string;
  nombre: string;
  descripcion: string | null;
  imagenUrl: string | null;
  precio: string;
  duracion: number;
}

export interface BarberoCat {
  id: string;
  sedeId: string;
  nombre: string;
  especialidad: string | null;
  fotoUrl: string | null;
  ofertas: OfertaCat[];
}

export interface Catalogo {
  sedes: SedeCat[];
  barberos: BarberoCat[];
}

export type EstadoDia = "disponible" | "completo" | "sin_atencion";

export interface DiaDisponible {
  fecha: string; // YYYY-MM-DD en la zona de la sede
  estado: EstadoDia;
  libres: number;
}

export interface Hueco {
  inicio: string; // ISO
  fin: string;
  libre: boolean;
  horarioId: string | null;
  barberoId: string | null;
  barberoNombre: string | null;
  precio: string | null;
  duracion: number | null;
}

export type EstadoCita = "agendada" | "confirmada" | "cancelada" | "atendida" | "no_asistio";

export interface CitaResumen {
  id: string;
  estado: EstadoCita;
  version: number;
  inicio: string;
  fin: string;
  precio: string;
  duracion: number;
  barbero: { id: string; nombre: string; fotoUrl: string | null };
  servicio: { id: string; nombre: string };
  sede: { id: string; nombre: string; direccion: string; zona: string };
  cliente: { nombre: string };
}

export type EstadoMensajeria = "enviado" | "pendiente" | "fallido" | "desactivado" | "simulado";

export interface EstadoSesion {
  valida: boolean;
  alcance: "reserva" | "gestion" | null;
  motivo?: "sin_sesion" | "vencida" | "usada";
  cliente?: { nombre: string };
  venceEn?: string;
  cita?: CitaResumen | null;
  mensajeria?: EstadoMensajeria | null;
  volverUrl?: string | null;
}
