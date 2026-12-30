'use client'

import { useState } from 'react'

export default function BotonActualizar() {
  const [actualizando, setActualizando] = useState(false)

  const handleActualizar = async () => {
    setActualizando(true)
    try {
      // 1. Si hay cachés de la PWA guardadas, las borra para bajar lo último
      if ('caches' in window) {
        const nombresCaches = await caches.keys()
        await Promise.all(nombresCaches.map((nombre) => caches.delete(nombre)))
      }

      // 2. Fuerza al Service Worker a buscar la nueva versión en el servidor
      if ('serviceWorker' in navigator) {
        const registros = await navigator.serviceWorker.getRegistrations()
        await Promise.all(registros.map((reg) => reg.update()))
      }
    } catch (e) {
      // Si falla algo de caché, igual recarga la página
    } finally {
      window.location.reload()
    }
  }

  return (
    <div className="px-4 my-4">
      <button
        type="button"
        onClick={handleActualizar}
        disabled={actualizando}
        className="w-full flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 active:scale-[0.98] disabled:opacity-60 border border-slate-700 text-slate-200 hover:text-white text-sm font-medium px-4 py-2.5 rounded-lg transition-all shadow-sm"
        title="Buscar y cargar la última versión del sistema"
      >
        <span className={actualizando ? 'animate-spin' : ''}>🔄</span>
        {actualizando ? 'Actualizando...' : 'Actualizar sistema'}
      </button>
    </div>
  )
}