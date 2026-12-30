'use client'

import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import * as XLSX from 'xlsx'
import { AREAS_MUNICIPALES } from '@/lib/areas'

interface PerfilAcceso {
  id: string
  rol: 'INTENDENTE' | 'AREA'
  area?: string | null
  etiqueta: string
}

interface Entrega {
  id?: string | number
  dni_persona?: string
  tipo_ayuda?: string
  fecha?: string
  descripcion?: string
  operador?: string
  area?: string
  monto?: number
}

interface Persona {
  dni?: string
  nombre?: string
  apellido?: string
  nombre_completo?: string
  direccion?: string
}

const MESES = [
  { value: '1', label: 'Enero' },
  { value: '2', label: 'Febrero' },
  { value: '3', label: 'Marzo' },
  { value: '4', label: 'Abril' },
  { value: '5', label: 'Mayo' },
  { value: '6', label: 'Junio' },
  { value: '7', label: 'Julio' },
  { value: '8', label: 'Agosto' },
  { value: '9', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' },
]

function formatearPesos(valor: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(valor || 0)
}

function extraerMesYAnio(fechaStr?: string): { mes: number; anio: number } | null {
  if (!fechaStr) return null
  const limpia = fechaStr.trim()

  const matchLatam = limpia.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (matchLatam) {
    return {
      mes: parseInt(matchLatam[2], 10),
      anio: parseInt(matchLatam[3], 10),
    }
  }

  const matchIso = limpia.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (matchIso) {
    return {
      anio: parseInt(matchIso[1], 10),
      mes: parseInt(matchIso[2], 10),
    }
  }

  const parsed = new Date(limpia)
  if (!isNaN(parsed.getTime())) {
    return {
      mes: parsed.getMonth() + 1,
      anio: parsed.getFullYear(),
    }
  }

  return null
}

function formatearSoloDia(fechaStr?: string): string {
  if (!fechaStr) return '-'
  return fechaStr.split(',')[0].trim()
}

export default function DashboardPage() {
  // Estados de login
  const [areaLogin, setAreaLogin] = useState<string>('INTENDENTE')
  const [passInput, setPassInput] = useState('')
  const [perfil, setPerfil] = useState<PerfilAcceso | null>(null)
  const [errorPass, setErrorPass] = useState('')
  const [verificando, setVerificando] = useState(false)

  // Estados de cambio de contraseña
  const [mostrarModalClave, setMostrarModalClave] = useState(false)
  const [claveActual, setClaveActual] = useState('')
  const [claveNueva, setClaveNueva] = useState('')
  const [claveConfirmar, setClaveConfirmar] = useState('')
  const [msgClave, setMsgClave] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [guardandoClave, setGuardandoClave] = useState(false)

  // Estados de datos
  const [entregas, setEntregas] = useState<Entrega[]>([])
  const [mapaPersonas, setMapaPersonas] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [exportando, setExportando] = useState(false)

  const [anioSeleccionado, setAnioSeleccionado] = useState<string>('TODOS')
  const [mesSeleccionado, setMesSeleccionado] = useState<string>('TODOS')
  const [areaIntendenteSeleccionada, setAreaIntendenteSeleccionada] = useState<string>('TODAS')

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    if (!passInput.trim()) return
    setVerificando(true)
    setErrorPass('')

    try {
      const { data, error } = await supabase.rpc('validar_acceso_area', {
        p_id: areaLogin,
        p_clave: passInput.trim(),
      })

      if (error) throw error

      if (data) {
        const perfilAcceso = data as PerfilAcceso
        setPerfil(perfilAcceso)
        setPassInput('')
        fetchMetrics(perfilAcceso)
      } else {
        setErrorPass('Contraseña incorrecta para el área seleccionada.')
      }
    } catch (err: any) {
      setErrorPass('Error de conexión al validar la clave: ' + err.message)
    } finally {
      setVerificando(false)
    }
  }

  async function handleCambiarClave(e: React.FormEvent) {
    e.preventDefault()
    if (!perfil) return
    setMsgClave(null)

    if (claveNueva.trim().length < 4) {
      setMsgClave({ tipo: 'error', texto: 'La nueva contraseña debe tener al menos 4 caracteres.' })
      return
    }

    if (claveNueva !== claveConfirmar) {
      setMsgClave({ tipo: 'error', texto: 'Las contraseñas nuevas no coinciden.' })
      return
    }

    setGuardandoClave(true)

    try {
      const { data, error } = await supabase.rpc('cambiar_clave_area', {
        p_id: perfil.id,
        p_clave_actual: claveActual.trim(),
        p_clave_nueva: claveNueva.trim(),
      })

      if (error) throw error

      if (data === true) {
        setMsgClave({ tipo: 'ok', texto: '¡Contraseña actualizada correctamente! Usá la nueva en tu próximo ingreso.' })
        setClaveActual('')
        setClaveNueva('')
        setClaveConfirmar('')
      } else {
        setMsgClave({ tipo: 'error', texto: 'La contraseña actual es incorrecta.' })
      }
    } catch (err: any) {
      setMsgClave({ tipo: 'error', texto: 'Error al actualizar: ' + err.message })
    } finally {
      setGuardandoClave(false)
    }
  }

  async function fetchMetrics(perfilActivo: PerfilAcceso | null = perfil) {
    if (!perfilActivo) return
    setLoading(true)

    let queryEntregas = supabase
      .from('entregas')
      .select('*')
      .order('id', { ascending: false })

    if (perfilActivo.rol === 'AREA' && perfilActivo.area) {
      queryEntregas = queryEntregas.eq('area', perfilActivo.area)
    }

    const [resEntregas, resPersonas] = await Promise.all([
      queryEntregas,
      supabase.from('personas').select('*'),
    ])

    if (!resEntregas.error && resEntregas.data) {
      setEntregas(resEntregas.data as Entrega[])
    }

    if (!resPersonas.error && resPersonas.data) {
      const mapa: Record<string, string> = {}
      ;(resPersonas.data as Persona[]).forEach((p) => {
        if (!p.dni) return
        const nombreArmado =
          p.nombre_completo ||
          [p.apellido, p.nombre].filter(Boolean).join(', ') ||
          ''
        if (nombreArmado) {
          mapa[String(p.dni).trim()] = nombreArmado
        }
      })
      setMapaPersonas(mapa)
    }

    setLoading(false)
  }

  const exportarBackupCompleto = async () => {
    if (!perfil || exportando) return
    setExportando(true)

    try {
      const [resEntregas, resPersonas] = await Promise.all([
        supabase.from('entregas').select('*').order('id', { ascending: true }),
        supabase.from('personas').select('*').order('apellido', { ascending: true }),
      ])

      if (resEntregas.error) throw resEntregas.error
      if (resPersonas.error) throw resPersonas.error

      const listaEntregas = resEntregas.data || []
      const listaPersonas = resPersonas.data || []

      const mapaDir: Record<string, string> = {}
      const mapaNombres: Record<string, string> = {}

      listaPersonas.forEach((p: any) => {
        if (!p.dni) return
        const dniLimpio = String(p.dni).trim()
        mapaDir[dniLimpio] = p.direccion || 'S/D'
        mapaNombres[dniLimpio] =
          p.nombre_completo || [p.apellido, p.nombre].filter(Boolean).join(', ') || 'Sin nombre'
      })

      const entregasPermitidas =
        perfil.rol === 'AREA' && perfil.area
          ? listaEntregas.filter((e: any) => e.area === perfil.area)
          : listaEntregas

      const hojaEntregas = entregasPermitidas.map((e: any) => {
        const dni = String(e.dni_persona || '').trim()
        return {
          ID: e.id,
          Fecha_Hora: e.fecha || '',
          Area: e.area || 'Secretaría de Gobierno',
          DNI: dni,
          Beneficiario: mapaNombres[dni] || 'Sin nombre registrado',
          Domicilio: mapaDir[dni] || 'S/D',
          Tipo_Ayuda: e.tipo_ayuda || '',
          Monto_ARS: Number(e.monto) || 0,
          Descripcion: e.descripcion || '',
          Operador: e.operador || '',
        }
      })

      const hojaPersonas = listaPersonas.map((p: any) => ({
        DNI: p.dni,
        Apellido: p.apellido,
        Nombre: p.nombre,
        Domicilio: p.direccion || 'S/D',
      }))

      const libro = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(hojaEntregas), 'Entregas')

      if (perfil.rol === 'INTENDENTE') {
        XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(hojaPersonas), 'Beneficiarios')
      }

      const fechaHoy = new Date().toISOString().slice(0, 10)
      const sufijo =
        perfil.rol === 'INTENDENTE'
          ? 'COMPLETO'
          : (perfil.area || 'Area').replace(/\s+/g, '_')

      XLSX.writeFile(libro, `Backup_Loreto_${sufijo}_${fechaHoy}.xlsx`)
    } catch (err: any) {
      alert('Error al generar el respaldo Excel: ' + err.message)
    } finally {
      setExportando(false)
    }
  }

  const aniosSet = new Set<number>([2026])
  entregas.forEach((e) => {
    const parsed = extraerMesYAnio(e.fecha)
    if (parsed) {
      aniosSet.add(parsed.anio)
    }
  })
  const aniosDisponibles = Array.from(aniosSet).sort((a, b) => b - a)

  const entregasFiltradas = entregas.filter((entrega) => {
    if (
      perfil?.rol === 'INTENDENTE' &&
      areaIntendenteSeleccionada !== 'TODAS' &&
      (entrega.area || 'Secretaría de Gobierno') !== areaIntendenteSeleccionada
    ) {
      return false
    }

    if (anioSeleccionado === 'TODOS' && mesSeleccionado === 'TODOS') {
      return true
    }

    const parsed = extraerMesYAnio(entrega.fecha)
    if (!parsed) return false

    const coincideAnio =
      anioSeleccionado === 'TODOS' || parsed.anio === parseInt(anioSeleccionado, 10)
    const coincideMes =
      mesSeleccionado === 'TODOS' || parsed.mes === parseInt(mesSeleccionado, 10)

    return coincideAnio && coincideMes
  })

  const totalAyudas = entregasFiltradas.length
  const totalInvertido = entregasFiltradas.reduce(
    (acc, item) => acc + (Number(item.monto) || 0),
    0
  )
  const beneficiariosUnicos = new Set(entregasFiltradas.map((e) => e.dni_persona)).size
  const tiposDistintos = new Set(entregasFiltradas.map((e) => e.tipo_ayuda)).size

  const desgloseTipo: Record<string, { cantidad: number; monto: number }> = {}
  entregasFiltradas.forEach((curr) => {
    const tipo = curr.tipo_ayuda || 'Otros'
    if (!desgloseTipo[tipo]) {
      desgloseTipo[tipo] = { cantidad: 0, monto: 0 }
    }
    desgloseTipo[tipo].cantidad += 1
    desgloseTipo[tipo].monto += Number(curr.monto) || 0
  })

  const desgloseOrdenado = Object.entries(desgloseTipo).sort(
    (a, b) => b[1].cantidad - a[1].cantidad
  )

  const nombreMes = MESES.find((m) => m.value === mesSeleccionado)?.label
  const etiquetaPeriodo =
    anioSeleccionado === 'TODOS' && mesSeleccionado === 'TODOS'
      ? 'Total Histórico Acumulado'
      : `${mesSeleccionado !== 'TODOS' ? nombreMes : 'Todo el año'} ${
          anioSeleccionado !== 'TODOS' ? anioSeleccionado : '(Todos los años)'
        }`

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold text-white flex items-center gap-2">
        <span>📊</span> Panel de Métricas de Asistencia
      </h1>

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl space-y-6">
        {!perfil ? (
          <form onSubmit={handleLogin} className="space-y-4 max-w-md">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">
                Seleccione su Área o Cargo:
              </label>
              <select
                value={areaLogin}
                onChange={(e) => setAreaLogin(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-blue-500"
              >
                <option value="INTENDENTE">Intendente (Todas las Áreas)</option>
                {AREAS_MUNICIPALES.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">
                Contraseña:
              </label>
              <input
                type="password"
                value={passInput}
                onChange={(e) => setPassInput(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-blue-500"
                placeholder="Contraseña..."
              />
            </div>
            {errorPass && <p className="text-red-400 text-sm">{errorPass}</p>}
            <button
              type="submit"
              disabled={verificando}
              className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-medium px-5 py-2 rounded-lg text-sm transition-all"
            >
              {verificando ? 'Verificando...' : 'Ingresar'}
            </button>
          </form>
        ) : (
          <div className="space-y-6">
            <div className="bg-emerald-950/50 border border-emerald-800/80 text-emerald-300 px-4 py-2.5 rounded-lg text-sm flex flex-wrap justify-between items-center gap-2">
              <span>
                Acceso concedido: <strong>{perfil.etiqueta}</strong>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMsgClave(null)
                    setClaveActual('')
                    setClaveNueva('')
                    setClaveConfirmar('')
                    setMostrarModalClave(true)
                  }}
                  className="text-xs bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-medium px-3 py-1 rounded-md transition-all"
                >
                  🔑 Cambiar contraseña
                </button>
                <button
                  type="button"
                  onClick={exportarBackupCompleto}
                  disabled={exportando}
                  className="text-xs bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium px-3 py-1 rounded-md transition-all"
                >
                  {exportando ? '⏳ Generando...' : '📥 Descargar Backup Excel'}
                </button>
                <button
                  type="button"
                  onClick={() => fetchMetrics(perfil)}
                  className="text-xs bg-emerald-900/60 hover:bg-emerald-800/80 border border-emerald-700 px-3 py-1 rounded-md text-emerald-200 transition-all"
                >
                  🔄 Actualizar datos
                </button>
              </div>
            </div>

            {mostrarModalClave && (
              <div className="bg-slate-800/90 border border-slate-700 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-white">
                    🔑 Cambiar contraseña de {perfil.etiqueta}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setMostrarModalClave(false)}
                    className="text-slate-400 hover:text-white text-sm"
                  >
                    ✕ Cerrar
                  </button>
                </div>

                <form onSubmit={handleCambiarClave} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Contraseña actual *
                    </label>
                    <input
                      type="password"
                      required
                      value={claveActual}
                      onChange={(e) => setClaveActual(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Nueva contraseña *
                    </label>
                    <input
                      type="password"
                      required
                      value={claveNueva}
                      onChange={(e) => setClaveNueva(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Repetir nueva contraseña *
                    </label>
                    <input
                      type="password"
                      required
                      value={claveConfirmar}
                      onChange={(e) => setClaveConfirmar(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      {msgClave && (
                        <p className={`text-sm ${msgClave.tipo === 'ok' ? 'text-emerald-400' : 'text-red-400'}`}>
                          {msgClave.texto}
                        </p>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={guardandoClave}
                      className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg transition-all"
                    >
                      {guardandoClave ? 'Guardando...' : 'Guardar nueva contraseña'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {loading ? (
              <div className="text-slate-400 text-center py-8">Cargando estadísticas...</div>
            ) : entregas.length === 0 ? (
              <div className="text-slate-400 text-center py-8">
                Aún no hay registros de entregas para {perfil.etiqueta}.
              </div>
            ) : (
              <div className="space-y-6">
                <div className="bg-slate-800/40 border border-slate-800 p-4 rounded-xl flex flex-col md:flex-row md:items-end justify-between gap-4">
                  <div className={`grid grid-cols-1 ${perfil.rol === 'INTENDENTE' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-4 flex-1`}>
                    {perfil.rol === 'INTENDENTE' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">
                          Área Municipal
                        </label>
                        <select
                          value={areaIntendenteSeleccionada}
                          onChange={(e) => setAreaIntendenteSeleccionada(e.target.value)}
                          className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                        >
                          <option value="TODAS">Todas las áreas</option>
                          {AREAS_MUNICIPALES.map((a) => (
                            <option key={a} value={a}>
                              {a}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">
                        Año de Gestión
                      </label>
                      <select
                        value={anioSeleccionado}
                        onChange={(e) => setAnioSeleccionado(e.target.value)}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                      >
                        <option value="TODOS">Todos los años (Total)</option>
                        {aniosDisponibles.map((anio) => (
                          <option key={anio} value={String(anio)}>
                            {anio}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-400 uppercase mb-1">
                        Mes
                      </label>
                      <select
                        value={mesSeleccionado}
                        onChange={(e) => setMesSeleccionado(e.target.value)}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
                      >
                        <option value="TODOS">Todos los meses</option>
                        {MESES.map((mes) => (
                          <option key={mes.value} value={mes.value}>
                            {mes.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-3">
                    <span className="text-xs font-medium text-blue-300 bg-blue-950/60 border border-blue-800/60 px-3 py-1.5 rounded-lg">
                      Viendo: <strong>{etiquetaPeriodo}</strong>
                    </span>

                    {(anioSeleccionado !== 'TODOS' || mesSeleccionado !== 'TODOS' || areaIntendenteSeleccionada !== 'TODAS') && (
                      <button
                        type="button"
                        onClick={() => {
                          setAnioSeleccionado('TODOS')
                          setMesSeleccionado('TODOS')
                          setAreaIntendenteSeleccionada('TODAS')
                        }}
                        className="text-xs text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 rounded-lg transition-all"
                      >
                        Ver Total
                      </button>
                    )}
                  </div>
                </div>

                {totalAyudas === 0 ? (
                  <div className="bg-slate-800/30 border border-slate-800 rounded-xl p-8 text-center text-slate-400 text-sm">
                    No se registraron entregas para el filtro seleccionado (<strong>{etiquetaPeriodo}</strong>).
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="bg-slate-800/60 border border-slate-700 p-5 rounded-xl">
                        <p className="text-xs text-slate-400 font-semibold uppercase">Total Invertido</p>
                        <p className="text-2xl font-bold text-amber-400 mt-1">{formatearPesos(totalInvertido)}</p>
                      </div>
                      <div className="bg-slate-800/60 border border-slate-700 p-5 rounded-xl">
                        <p className="text-xs text-slate-400 font-semibold uppercase">Total Ayudas</p>
                        <p className="text-3xl font-bold text-blue-400 mt-1">{totalAyudas}</p>
                      </div>
                      <div className="bg-slate-800/60 border border-slate-700 p-5 rounded-xl">
                        <p className="text-xs text-slate-400 font-semibold uppercase">Beneficiarios Únicos</p>
                        <p className="text-3xl font-bold text-emerald-400 mt-1">{beneficiariosUnicos}</p>
                      </div>
                      <div className="bg-slate-800/60 border border-slate-700 p-5 rounded-xl">
                        <p className="text-xs text-slate-400 font-semibold uppercase">Tipos Distintos</p>
                        <p className="text-3xl font-bold text-purple-400 mt-1">{tiposDistintos}</p>
                      </div>
                    </div>

                    <hr className="border-slate-800" />

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                      <div className="lg:col-span-5">
                        <h3 className="text-lg font-semibold text-white mb-3">
                          Desglose por Tipo de Ayuda
                        </h3>
                        <div className="border border-slate-800 rounded-lg overflow-hidden">
                          <table className="w-full text-left text-sm text-slate-300">
                            <thead className="bg-slate-800 text-slate-200 font-semibold border-b border-slate-700">
                              <tr>
                                <th className="p-3">Tipo</th>
                                <th className="p-3 text-right">Cant.</th>
                                <th className="p-3 text-right">Invertido</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800">
                              {desgloseOrdenado.map(([tipo, data]) => (
                                <tr key={tipo} className="hover:bg-slate-800/50">
                                  <td className="p-3 font-medium text-slate-200">{tipo}</td>
                                  <td className="p-3 text-right font-mono font-bold text-blue-400">{data.cantidad}</td>
                                  <td className="p-3 text-right font-mono text-amber-300 whitespace-nowrap">
                                    {formatearPesos(data.monto)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="lg:col-span-7">
                        <div className="flex items-center justify-between mb-3">
                          <h3 className="text-lg font-semibold text-white">
                            Entregas del Período ({entregasFiltradas.length})
                          </h3>
                          <span className="text-xs text-slate-400">
                            Detalle en Historial (DNI)
                          </span>
                        </div>
                        <div className="border border-slate-800 rounded-lg overflow-hidden max-h-96 overflow-y-auto">
                          <table className="w-full text-left text-sm text-slate-300">
                            <thead className="bg-slate-800 text-slate-200 font-semibold border-b border-slate-700 sticky top-0">
                              <tr>
                                <th className="p-3">Día</th>
                                <th className="p-3">Beneficiario</th>
                                <th className="p-3">Tipo de Ayuda</th>
                                <th className="p-3 text-right">Monto</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800">
                              {entregasFiltradas.map((entrega, idx) => {
                                const dniLimpio = String(entrega.dni_persona || '').trim()
                                const nombreBeneficiario = mapaPersonas[dniLimpio]

                                return (
                                  <tr key={entrega.id ?? idx} className="hover:bg-slate-800/50">
                                    <td className="p-3 font-mono text-xs text-slate-300 whitespace-nowrap">
                                      {formatearSoloDia(entrega.fecha)}
                                    </td>
                                    <td className="p-3">
                                      {nombreBeneficiario ? (
                                        <>
                                          <div className="font-medium text-slate-200">
                                            {nombreBeneficiario}
                                          </div>
                                          <div className="text-xs text-slate-400 font-mono">
                                            DNI: {dniLimpio}
                                            {perfil.rol === 'INTENDENTE' && (
                                              <span className="text-blue-400"> · {entrega.area || 'Secretaría de Gobierno'}</span>
                                            )}
                                          </div>
                                        </>
                                      ) : (
                                        <div className="font-mono text-slate-200">
                                          DNI: {dniLimpio || '-'}
                                        </div>
                                      )}
                                    </td>
                                    <td className="p-3 text-slate-200">
                                      {entrega.tipo_ayuda || '-'}
                                    </td>
                                    <td className="p-3 text-right font-mono text-amber-300 whitespace-nowrap">
                                      {Number(entrega.monto) > 0 ? formatearPesos(Number(entrega.monto)) : '-'}
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}