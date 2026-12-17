import Dexie, { Table } from 'dexie'
import { supabase } from '@/lib/supabase'

export interface EntregaOffline {
  id?: number
  uuid: string
  persona: {
    dni: string
    nombre: string
    apellido: string
    direccion: string
  }
  entrega: {
    fecha: string
    tipo_ayuda: string
    descripcion: string
    operador: string
    area: string
    monto: number
  }
  synced: number
}

class BaseDeDatosLocal extends Dexie {
  entregasPendientes!: Table<EntregaOffline>

  constructor() {
    super('DesarrolloSocialOffline')
    this.version(1).stores({
      entregasPendientes: '++id, uuid, synced'
    })
  }
}

export const dbLocal = new BaseDeDatosLocal()

let isSyncing = false

export async function guardarEntregaOffline(persona: any, entrega: any) {
  return await dbLocal.entregasPendientes.add({
    uuid: crypto.randomUUID(),
    persona,
    entrega,
    synced: 0
  })
}

export async function sincronizarDatosPendientes() {
  if (!navigator.onLine || isSyncing) return

  isSyncing = true

  try {
    const pendientes = await dbLocal.entregasPendientes.where('synced').equals(0).toArray()

    if (pendientes.length === 0) {
      isSyncing = false
      return
    }

    for (const item of pendientes) {
      try {
        const { error: errPersona } = await supabase
          .from('personas')
          .upsert({
            dni: item.persona.dni,
            nombre: item.persona.nombre,
            apellido: item.persona.apellido,
            direccion: item.persona.direccion
          }, { onConflict: 'dni' })

        if (errPersona) throw errPersona

        const { error: errEntrega } = await supabase
          .from('entregas')
          .upsert({
            uuid: item.uuid || crypto.randomUUID(),
            dni_persona: item.persona.dni,
            fecha: item.entrega.fecha,
            tipo_ayuda: item.entrega.tipo_ayuda,
            descripcion: item.entrega.descripcion,
            operador: item.entrega.operador,
            area: item.entrega.area || 'Secretaría de Gobierno',
            monto: Number(item.entrega.monto) || 0
          }, { onConflict: 'uuid' })

        if (errEntrega) throw errEntrega

        if (item.id) {
          await dbLocal.entregasPendientes.delete(item.id)
        }
      } catch (err) {
        console.error('Error al sincronizar registro offline:', err)
      }
    }
  } finally {
    isSyncing = false
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    sincronizarDatosPendientes()
  })
}