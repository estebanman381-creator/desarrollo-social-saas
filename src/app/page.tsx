'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import jsPDF from 'jspdf'
import { guardarEntregaOffline, sincronizarDatosPendientes } from '@/lib/offlineDb'
import { AREAS_MUNICIPALES, AreaMunicipal } from '@/lib/areas'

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

export default function CargarAyudaPage() {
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

  // Formulario
  const [area, setArea] = useState<AreaMunicipal>('Secretaría de Acción Social')
  const [operador, setOperador] = useState('')
  const [dni, setDni] = useState('')
  const [nombre, setNombre] = useState('')
  const [apellido, setApellido] = useState('')
  const [direccion, setDireccion] = useState('')
  const [tipoAyuda, setTipoAyuda] = useState('Materiales de Construcción')
  const [monto, setMonto] = useState('')
  const [descripcion, setDescripcion] = useState('')

  // Estados de proceso y conexión
  const [loading, setLoading] = useState(false)
  const [successMsg, setSuccessMsg] = useState('')
  const [lastEntry, setLastEntry] = useState<any>(null)
  const [isOnline, setIsOnline] = useState(true)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsOnline(navigator.onLine)

      const triggerAutoSync = () => {
        const onlineStatus = navigator.onLine
        setIsOnline(onlineStatus)
        if (onlineStatus) {
          sincronizarDatosPendientes()
        }
      }

      triggerAutoSync()

      const handleOnline = () => triggerAutoSync()
      const handleOffline = () => setIsOnline(false)
      const handleFocus = () => triggerAutoSync()
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          triggerAutoSync()
        }
      }

      window.addEventListener('online', handleOnline)
      window.addEventListener('offline', handleOffline)
      window.addEventListener('focus', handleFocus)
      document.addEventListener('visibilitychange', handleVisibilityChange)

      const intervalId = setInterval(() => {
        if (navigator.onLine) {
          sincronizarDatosPendientes()
        }
      }, 15000)

      return () => {
        window.removeEventListener('online', handleOnline)
        window.removeEventListener('offline', handleOffline)
        window.removeEventListener('focus', handleFocus)
        document.removeEventListener('visibilitychange', handleVisibilityChange)
        clearInterval(intervalId)
      }
    }
  }, [])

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
        const acceso = data as PerfilAcceso
        setPerfil(acceso)
        // Si ingresa un área específica, fijar esa área en el formulario
        if (acceso.rol === 'AREA' && acceso.area) {
          setArea(acceso.area as AreaMunicipal)
        }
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

  function generarPDF(datos: any) {
    const doc = new jsPDF()

    doc.setFontSize(16)
    doc.text("MUNICIPALIDAD DE LORETO", 105, 20, { align: "center" })

    doc.setFontSize(12)
    doc.text(datos.area || "Municipalidad de Loreto", 105, 28, { align: "center" })
    doc.text("COMPROBANTE DE ENTREGA DE ASISTENCIA", 105, 36, { align: "center" })

    doc.setFontSize(11)
    doc.text(`Fecha y Hora: ${datos.fecha}`, 20, 50)
    doc.text(`Área Emisora: ${datos.area}`, 20, 58)
    doc.text(`Operador Responsable: ${datos.operador}`, 20, 66)
    doc.text(`Beneficiario: ${datos.apellido}, ${datos.nombre}`, 20, 74)
    doc.text(`DNI: ${datos.dni}`, 20, 82)
    doc.text(`Domicilio: ${datos.direccion || 'S/D'}`, 20, 90)

    doc.setFont("helvetica", "bold")
    doc.text(`Tipo de Ayuda: ${datos.tipoAyuda}`, 20, 103)
    doc.text(`Importe / Monto: ${formatearPesos(datos.monto)}`, 20, 111)

    doc.setFont("helvetica", "normal")
    const splitDesc = doc.splitTextToSize(`Detalle/Descripción: ${datos.descripcion || 'Sin detalle'}`, 170)
    doc.text(splitDesc, 20, 120)

    doc.text("______________________________", 105, 160, { align: "center" })
    doc.text("Firma del Beneficiario", 105, 168, { align: "center" })

    doc.save(`comprobante_${datos.dni}_${Date.now()}.pdf`)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (loading || !perfil) return
    if (!dni.trim() || !nombre.trim() || !apellido.trim() || !operador.trim()) {
      alert("Por favor completa los campos obligatorios: Operador, DNI, Nombre y Apellido.")
      return
    }

    setLoading(true)
    setSuccessMsg('')

    const fechaActual = new Date().toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })
    const montoLimpio = monto.trim().replace(/\./g, '').replace(',', '.')
    const montoNumerico = montoLimpio ? Number(montoLimpio) : 0

    const areaEfectiva = (perfil.rol === 'AREA' && perfil.area ? perfil.area : area) as AreaMunicipal

    const personaDatos = {
      dni: dni.trim(),
      nombre: nombre.trim(),
      apellido: apellido.trim(),
      direccion: direccion.trim()
    }

    const entregaDatos = {
      fecha: fechaActual,
      tipo_ayuda: tipoAyuda,
      descripcion: descripcion.trim(),
      operador: operador.trim(),
      area: areaEfectiva,
      monto: isNaN(montoNumerico) ? 0 : montoNumerico
    }

    const registroGuardado = {
      area: areaEfectiva,
      operador,
      dni,
      nombre,
      apellido,
      direccion,
      tipoAyuda,
      descripcion,
      monto: entregaDatos.monto,
      fecha: fechaActual
    }

    if (typeof window !== 'undefined' && !navigator.onLine) {
      try {
        await guardarEntregaOffline(personaDatos, entregaDatos)
        setLastEntry(registroGuardado)
        setSuccessMsg(`⚠️ Modo Offline: Registro guardado localmente (${areaEfectiva}) para el DNI ${dni}. Se sincronizará al volver la red.`)
        limpiarCampos()
      } catch (err: any) {
        alert("Error al guardar localmente: " + err.message)
      } finally {
        setLoading(false)
      }
      return
    }

    try {
      const { error: errPersona } = await supabase
        .from('personas')
        .upsert(personaDatos, { onConflict: 'dni' })

      if (errPersona) throw errPersona

      const { error: errEntrega } = await supabase
        .from('entregas')
        .insert([{
          dni_persona: dni.trim(),
          ...entregaDatos
        }])

      if (errEntrega) throw errEntrega

      setLastEntry(registroGuardado)
      setSuccessMsg(`¡Registro guardado correctamente en ${areaEfectiva} para el DNI ${dni}!`)
      limpiarCampos()

    } catch (err: any) {
      console.warn("Error enviando a Supabase, guardando copia en offline:", err.message)
      try {
        await guardarEntregaOffline(personaDatos, entregaDatos)
        setLastEntry(registroGuardado)
        setSuccessMsg(`⚠️ Registro respaldado en el dispositivo (${areaEfectiva}) para el DNI ${dni}. Se subirá automáticamente cuando la red esté estable.`)
        limpiarCampos()
      } catch (dexieErr: any) {
        alert("Error al respaldar en el dispositivo: " + dexieErr.message)
      }
    } finally {
      setLoading(false)
    }
  }

  function limpiarCampos() {
    setDni('')
    setNombre('')
    setApellido('')
    setDireccion('')
    setMonto('')
    setDescripcion('')
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <span>📋</span> Sistema de Gestión Municipal - Loreto
        </h1>
        <span className={`text-xs px-3 py-1 rounded-full font-semibold border ${
          isOnline
            ? 'bg-emerald-950/80 border-emerald-600 text-emerald-400'
            : 'bg-amber-950/80 border-amber-600 text-amber-400'
        }`}>
          {isOnline ? '🟢 Online' : '🟠 Modo Offline'}
        </span>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl">
        <h2 className="text-lg font-semibold text-white mb-4">✍️ Registro de Beneficiario y Entrega</h2>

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
                {!isOnline && (
                  <span className="text-xs text-amber-300 font-medium">
                    Modo Offline activo
                  </span>
                )}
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

            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-300 mb-1">
                    Área Municipal que entrega *
                  </label>
                  <select
                    value={perfil.rol === 'AREA' && perfil.area ? perfil.area : area}
                    onChange={(e) => setArea(e.target.value as AreaMunicipal)}
                    disabled={perfil.rol === 'AREA'}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-blue-500 disabled:opacity-75 disabled:cursor-not-allowed"
                  >
                    {AREAS_MUNICIPALES.map((itemArea) => (
                      <option key={itemArea} value={itemArea}>
                        {itemArea}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-300 mb-1">
                    Nombre/Legajo del Operador Responsable *
                  </label>
                  <input
                    type="text"
                    required
                    value={operador}
                    onChange={(e) => setOperador(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <hr className="border-slate-800" />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-300 mb-1">DNI *</label>
                  <input
                    type="text"
                    required
                    value={dni}
                    onChange={(e) => setDni(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-300 mb-1">Apellido *</label>
                  <input
                    type="text"
                    required
                    value={apellido}
                    onChange={(e) => setApellido(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-300 mb-1">Nombre *</label>
                  <input
                    type="text"
                    required
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-300 mb-1">Dirección</label>
                  <input
                    type="text"
                    value={direccion}
                    onChange={(e) => setDireccion(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-300 mb-1">Tipo de Ayuda</label>
                  <select
                    value={tipoAyuda}
                    onChange={(e) => setTipoAyuda(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="Materiales de Construcción">Materiales de Construcción</option>
                    <option value="Módulo Alimentario">Módulo Alimentario</option>
                    <option value="Subsidio Económico">Subsidio Económico</option>
                    <option value="Medicamentos">Medicamentos</option>
                    <option value="Asistencia Directa">Asistencia Directa</option>
                    <option value="Trámites">Trámites</option>
                    <option value="Pago de Servicios">Pago de Servicios</option>
                    <option value="Compra y Suministro">Compra y Suministro</option>
                    <option value="Otros">Otros</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-300 mb-1">
                    Importe / Monto ($)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={monto}
                    onChange={(e) => setMonto(e.target.value)}
                    placeholder="Ej: 25000 (opcional)"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-300 mb-1">Descripción / Detalle</label>
                <input
                  type="text"
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Ej: 10 chapas de zinc, receta de farmacia, etc."
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 rounded-lg text-sm transition-all disabled:opacity-50"
              >
                {loading ? 'Guardando...' : (isOnline ? 'Guardar Registro' : 'Guardar Registro (Modo Offline)')}
              </button>
            </form>

            {successMsg && (
              <div className="mt-6 p-4 bg-emerald-950/80 border border-emerald-800 rounded-lg text-emerald-300 text-sm space-y-3">
                <p>{successMsg}</p>
                {lastEntry && (
                  <button
                    onClick={() => generarPDF(lastEntry)}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all"
                  >
                    <span>📄</span> Descargar Comprobante PDF
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}