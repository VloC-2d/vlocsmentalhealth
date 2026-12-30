export type EnfoqueRutina =
  | "hipertrofia"
  | "fuerza"
  | "fuerza_potencia"
  | "potencia_reactividad"
  | "tecnica_especifica"
  | "resistencia_fuerza"
  | "movilidad_flexibilidad"
  | "descarga"
  | "hibrido";

export type UnidadMedida =
  | "reps"
  | "cluster"
  | "segundos"
  | "minutos"
  | "botes"
  | "progresivo";

export type ModalidadEjercicio =
  | "normal"
  | "contraste_pape"
  | "cluster"
  | "isometrico"
  | "superserie"
  | "combinado"
  | "practica_tecnica";

// --- ejercicios.json ---
export interface EjercicioCatalogo {
  id: string; // slug único e inmutable
  nombre: string;
  categoria: string;
  equipamiento: string[];
  patron_movimiento: string;
  unilateral_por_defecto: boolean;
  tecnica_base: string;
  imagen_url: string | null; // única imagen global reutilizable
  imagen_alt: string;
}

export interface ArchivoEjerciciosV3 {
  schema_version: "3.0";
  tipo_archivo: "catalogo_ejercicios";
  ejercicios: Record<string, EjercicioCatalogo>;
}

// --- rutinas.json ---
export interface AlternativaRef {
  ejercicio_id: string; // FK -> ejercicios.json (hereda unilateral_por_defecto)
  series: number | null;
  cantidad: string;
  unidad: UnidadMedida;
}

export interface DescansoItem {
  entre_series: string | null;
  intra_cluster: string | null;
  siguiente_orden: string | null;
  transicion: string | null;
}

export interface ItemRutina {
  ejercicio_id: string; // FK -> ejercicios.json
  orden: string;
  grupo: string | null;
  modalidad: ModalidadEjercicio;
  series: number | null;
  cantidad: string;
  unidad: UnidadMedida;
  unilateral: boolean;
  rir: string | null;
  intensidad: string | null;
  notas_sesion: string | null; // solo ajustes propios de esta sesión
  alternativa: AlternativaRef | null;
  descanso: DescansoItem;
}

export interface ItemSimpleRef {
  ejercicio_id: string; // FK -> ejercicios.json
  series: number | null;
  cantidad: string;
  unidad: UnidadMedida;
  unilateral: boolean;
  notas_sesion: string | null;
}

export interface BloqueTiempoEjercicios {
  duracion_min: string;
  ejercicios: ItemSimpleRef[];
}

export interface SesionRutina {
  id: string;
  etiqueta_dia: string;
  prioridad: number; // 1 = más prioritaria si hay menos días
  titulo: string;
  enfoque_sesion: EnfoqueRutina;
  descripcion: string;
  calentamiento_ref: string | null; // clave en calentamientos_reutilizables
  ejercicios: ItemRutina[];
  flexibilidad_cargada: BloqueTiempoEjercicios | null;
}

export interface RutinaV3 {
  id: string;
  titulo: string;
  enfoque_principal: EnfoqueRutina;
  enfoques_secundarios: EnfoqueRutina[];
  enfoque_descripcion: string;
  contexto_deportivo: string;
  slot_reemplazable: string; // agrupa rutinas intercambiables
  es_provisional: boolean;
  disponibilidad: {
    dias_semana: number;
    modo: "rotativo" | "dias_fijos" | "libre";
    secuencia: string[];
    adaptable_a_dias: number[];
    prioridad_si_menos_dias: Record<string, string[]>;
    regla_adaptacion: string;
  };
  usa_tracker_externo_pesos: true;
  tracker_pesos: "Symmetry";
  periodizacion: {
    semanas_totales: number;
    notas_semanas: Record<string, string>;
  } | null;
  notas_generales: string[];
  calentamientos_reutilizables: Record<string, BloqueTiempoEjercicios>;
  sesiones: SesionRutina[];
}

export interface ArchivoRutinasV3 {
  schema_version: "3.0";
  tipo_archivo: "catalogo_rutinas";
  rutinas: Record<string, RutinaV3>;
}