'use client'

import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import * as XLSX from 'xlsx'
import jsPDF from 'jspdf'
import { AREAS_MUNICIPALES } from '@/lib/areas'

interface PerfilAcceso {
  id: string
  rol: 'INTENDENTE' | 'AREA'
  area?: string | null
  etiqueta: string
}

function formatearPesos(valor: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(valor || 0)
}

export default function HistorialPage() {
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

  // Estados de búsqueda
  const [busqueda, setBusqueda] = useState('')
  const [filtroAreaIntendente, setFiltroAreaIntendente] = useState<string>('TODAS')
  const [resultados, setResultados] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)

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
        setPerfil(data as PerfilAcceso)
        setPassInput('')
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

  async function handleSearch(e?: React.FormEvent) {
    if (e) e.preventDefault()
    if (!busqueda.trim() || !perfil) return

    setLoading(true)
    setSearched(true)
    setResultados([])

    try {
      const termino = `%${busqueda.trim()}%`

      const { data: dataPersonas, error: errPersona } = await supabase
        .from('personas')
        .select('*')
        .or(`dni.ilike.${termino},nombre.ilike.${termino},apellido.ilike.${termino}`)

      if (errPersona) throw errPersona

      if (dataPersonas && dataPersonas.length > 0) {
        const personasConEntregas = await Promise.all(
          dataPersonas.map(async (persona) => {
            let query = supabase
              .from('entregas')
              .select('fecha, tipo_ayuda, descripcion, operador, area, monto')
              .eq('dni_persona', persona.dni)
              .order('id', { ascending: false })

            // Si no es Intendente, restringir estrictamente a su área
            if (perfil.rol === 'AREA' && perfil.area) {
              query = query.eq('area', perfil.area)
            } else if (perfil.rol === 'INTENDENTE' && filtroAreaIntendente !== 'TODAS') {
              query = query.eq('area', filtroAreaIntendente)
            }

            const { data: dataEntregas, error: errEntregas } = await query

            if (errEntregas) throw errEntregas

            return {
              ...persona,
              entregas: dataEntregas || []
            }
          })
        )

        setResultados(personasConEntregas)
      }
    } catch (err: any) {
      alert("Error al consultar la base de datos: " + err.message)
    } finally {
      setLoading(false)
    }
  }

  const exportarExcel = () => {
    const filasExcel: any[] = []

    resultados.forEach((persona) => {
      if (persona.entregas && persona.entregas.length > 0) {
        persona.entregas.forEach((entrega: any) => {
          filasExcel.push({
            'DNI': persona.dni,
            'Apellido': persona.apellido,
            'Nombre': persona.nombre,
            'Domicilio': persona.direccion || 'S/D',
            'Área': entrega.area || 'Secretaría de Gobierno',
            'Fecha y Hora': entrega.fecha || 'S/F',
            'Tipo de Ayuda': entrega.tipo_ayuda,
            'Monto_ARS': Number(entrega.monto) || 0,
            'Descripción': entrega.descripcion || 'Sin detalle',
            'Operador': entrega.operador || 'Sistema'
          })
        })
      }
    })

    if (filasExcel.length === 0) {
      alert('No hay entregas visibles para exportar en esta área.')
      return
    }

    const hoja = XLSX.utils.json_to_sheet(filasExcel)
    const libro = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(libro, hoja, 'Historial_Entregas')
    XLSX.writeFile(libro, `Historial_Loreto_${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  const descargarPDF = (entrega: any, persona: any) => {
    const doc = new jsPDF()

    doc.setFontSize(16)
    doc.text("MUNICIPALIDAD DE LORETO", 105, 20, { align: "center" })
    doc.setFontSize(12)
    doc.text(entrega.area || "Municipalidad de Loreto", 105, 28, { align: "center" })
    doc.text("COMPROBANTE DE ENTREGA", 105, 36, { align: "center" })
    doc.line(20, 42, 190, 42)

    doc.setFontSize(10)
    doc.text(`Fecha / Hora: ${entrega.fecha || 'S/F'}`, 20, 52)
    doc.text(`Área Emisora: ${entrega.area || 'Secretaría de Gobierno'}`, 20, 60)
    doc.text(`Beneficiario: ${persona.apellido}, ${persona.nombre}`, 20, 68)
    doc.text(`DNI: ${persona.dni}`, 20, 76)
    doc.text(`Domicilio: ${persona.direccion || 'S/D'}`, 20, 84)

    doc.line(20, 90, 190, 90)
    doc.text(`Tipo de Ayuda: ${entrega.tipo_ayuda}`, 20, 100)
    doc.text(`Importe / Monto: ${formatearPesos(Number(entrega.monto) || 0)}`, 20, 108)
    doc.text(`Descripción / Detalle: ${entrega.descripcion || 'Sin detalle'}`, 20, 116)
    doc.text(`Operador Registrante: ${entrega.operador || 'Sistema'}`, 20, 124)

    doc.line(20, 156, 80, 156)
    doc.text("Firma del Beneficiario", 30, 162)

    doc.line(130, 156, 190, 156)
    doc.text("Firma Responsable", 145, 162)

    doc.save(`Recibo_${persona.dni}_${entrega.tipo_ayuda.replace(/\s+/g, '_')}.pdf`)
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold text-white flex items-center gap-2">
        <span>🔍</span> Consulta de Historial por Área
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
            <div className="flex flex-wrap justify-between items-center gap-2 bg-emerald-950/50 border border-emerald-800/80 text-emerald-300 px-4 py-2.5 rounded-lg text-sm">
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
                {resultados.length > 0 && (
                  <button
                    onClick={exportarExcel}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium px-3 py-1 rounded text-xs transition-all flex items-center gap-1"
                  >
                    📊 Exportar a Excel
                  </button>
                )}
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

            <form onSubmit={handleSearch} className="flex flex-col md:flex-row gap-3">
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por DNI, Nombre o Apellido..."
                className="flex-1 bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-blue-500 text-sm"
              />

              {perfil.rol === 'INTENDENTE' && (
                <select
                  value={filtroAreaIntendente}
                  onChange={(e) => setFiltroAreaIntendente(e.target.value)}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                >
                  <option value="TODAS">Todas las áreas</option>
                  {AREAS_MUNICIPALES.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="submit"
                disabled={loading}
                className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-6 py-2.5 rounded-lg text-sm transition-all disabled:opacity-50"
              >
                {loading ? 'Buscando...' : 'Buscar Historial'}
              </button>
            </form>

            {searched && !loading && (
              <div className="space-y-6">
                {resultados.length > 0 ? (
                  resultados.map((persona) => (
                    <div key={persona.id || persona.dni} className="space-y-4">
                      <div className="bg-slate-800/80 border border-slate-700 p-4 rounded-lg text-slate-200 text-sm">
                        <p>
                          <strong className="text-white">Beneficiario:</strong> {persona.apellido}, {persona.nombre} |{' '}
                          <strong className="text-white">DNI:</strong> {persona.dni} |{' '}
                          <strong className="text-white">Domicilio:</strong> {persona.direccion || 'S/D'}
                        </p>
                      </div>

                      {persona.entregas.length > 0 ? (
                        <div className="border border-slate-800 rounded-lg overflow-hidden">
                          <table className="w-full text-left text-sm text-slate-300">
                            <thead className="bg-slate-800 text-slate-200 font-semibold border-b border-slate-700">
                              <tr>
                                <th className="p-3">Fecha y Hora</th>
                                <th className="p-3">Área</th>
                                <th className="p-3">Tipo de Ayuda</th>
                                <th className="p-3 text-right">Monto</th>
                                <th className="p-3">Descripción</th>
                                <th className="p-3">Operador</th>
                                <th className="p-3 text-center">Acciones</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800">
                              {persona.entregas.map((item: any, idx: number) => (
                                <tr key={idx} className="hover:bg-slate-800/50">
                                  <td className="p-3 whitespace-nowrap">{item.fecha || 'S/F'}</td>
                                  <td className="p-3 text-xs text-blue-300 font-medium">
                                    {item.area || 'Secretaría de Gobierno'}
                                  </td>
                                  <td className="p-3 font-medium text-slate-100">{item.tipo_ayuda}</td>
                                  <td className="p-3 text-right font-mono text-amber-300 whitespace-nowrap">
                                    {Number(item.monto) > 0 ? formatearPesos(Number(item.monto)) : '-'}
                                  </td>
                                  <td className="p-3">{item.descripcion || 'Sin detalle'}</td>
                                  <td className="p-3 text-slate-400">{item.operador}</td>
                                  <td className="p-3 text-center">
                                    <button
                                      onClick={() => descargarPDF(item, persona)}
                                      className="bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs px-2.5 py-1 rounded transition-all"
                                      title="Descargar Comprobante PDF"
                                    >
                                      📄 PDF
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="p-4 bg-amber-950/40 border border-amber-800/60 text-amber-300 rounded-lg text-sm">
                          Este beneficiario no registra entregas dentro de {perfil.rol === 'AREA' ? perfil.area : 'el filtro seleccionado'}.
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="p-4 bg-red-950/40 border border-red-800/60 text-red-300 rounded-lg text-sm">
                    No se encontró ningún beneficiario que coincida con la búsqueda.
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}