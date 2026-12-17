export const AREAS_MUNICIPALES = [
  'Secretaría de Gobierno',
  'Secretaría de Acción Social',
  'Secretaría de Obras Públicas',
  'Dirección de Deportes',
  'Dirección de Educación',
  'Dirección de Cultura',
  'Dirección de Tránsito',
] as const

export type AreaMunicipal = (typeof AREAS_MUNICIPALES)[number]

export interface PerfilAcceso {
  rol: 'INTENDENTE' | 'AREA'
  area?: AreaMunicipal
  etiqueta: string
}

const CLAVES_POR_PERFIL: Record<string, PerfilAcceso> = {
  intendente26: { rol: 'INTENDENTE', etiqueta: 'Intendente (Todas las Áreas)' },
  gobierno26: { rol: 'AREA', area: 'Secretaría de Gobierno', etiqueta: 'Secretaría de Gobierno' },
  social26: { rol: 'AREA', area: 'Secretaría de Acción Social', etiqueta: 'Secretaría de Acción Social' },
  obras26: { rol: 'AREA', area: 'Secretaría de Obras Públicas', etiqueta: 'Secretaría de Obras Públicas' },
  deportes26: { rol: 'AREA', area: 'Dirección de Deportes', etiqueta: 'Dirección de Deportes' },
  educacion26: { rol: 'AREA', area: 'Dirección de Educación', etiqueta: 'Dirección de Educación' },
  cultura26: { rol: 'AREA', area: 'Dirección de Cultura', etiqueta: 'Dirección de Cultura' },
  transito26: { rol: 'AREA', area: 'Dirección de Tránsito', etiqueta: 'Dirección de Tránsito' },
}

export function validarClaveAcceso(clave: string): PerfilAcceso | null {
  return CLAVES_POR_PERFIL[clave.trim()] || null
}