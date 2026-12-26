//@@ QuimArts · Opciones: inicio de sesión, cuenta y ajustes
//@@ (archivo 20-opciones.js: se carga en orden, comparte el ámbito global con los demás)
// ── OPCIONES (abajo en el menú): inicio de sesión; con sesión aparecen mi cuenta y, si sos Administrador, el resto ──
window.abrirOpciones = function() {
  cerrarDrawer()
  const generales = isSuperUser() || modoAbierto()
  abrirModal(`
    <button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">⚙️ Opciones</div>

    ${cuentaCardHtml()}

    ${appCardHtml()}

    ${generales ? `
    <div class="card" style="margin-bottom:14px">
      <div class="card-header"><span class="card-title">🧾 Numeración de comprobantes</span></div>
      <div style="padding:14px 16px">
        <div style="font-size:13px;color:var(--muted);margin-bottom:12px">Formato tipo fiscal: punto de venta - número. Ej: 0001-00035</div>
        <div class="form-group"><label class="form-label">Punto de venta</label>
          <input class="form-input" id="opt-punto-venta" maxlength="4" placeholder="0001" value="${getPuntoVenta()}"></div>
        <button class="btn btn-primary" onclick="guardarPuntoVenta()">Guardar</button>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><span class="card-title">🔑 Contraseña de Fórmulas</span></div>
      <div style="padding:14px 16px">
        <div style="font-size:13px;color:var(--muted);margin-bottom:14px">Contraseña compartida que piden las Fórmulas a los Operadores. El Administrador entra directo.</div>
        <div class="form-group"><label class="form-label">Actual</label>
          <input class="form-input" id="cp-adm-actual" type="password" placeholder="Contraseña actual de Fórmulas">
          ${credGuardada() ? `<button class="btn btn-ghost btn-sm" style="margin-top:6px" onclick="authParaCambiarPass('adm')">👆 Verificar con huella</button>` : ''}
        </div>
        <div class="grid-2">
          <div class="form-group" style="margin-bottom:0"><label class="form-label">Nueva</label>
            <input class="form-input" id="cp-adm-nueva" type="password" placeholder="Nueva"></div>
          <div class="form-group" style="margin-bottom:0"><label class="form-label">Confirmar</label>
            <input class="form-input" id="cp-adm-conf" type="password" placeholder="Repetir"></div>
        </div>
        <button class="btn btn-primary" style="margin-top:12px" onclick="guardarPassAdmin()">Guardar contraseña</button>
      </div>
    </div>` : ''}
  `)
}

window.iniciarRegistroHuella = async function() {
  const u = usuarioActual(); if (!u) return
  pedirAuth({
    titulo: '🔐 Registrar huella',
    descripcion: 'Confirmá tu contraseña para registrar tu huella en este dispositivo.',
    conMotivo: false,
    onSuccess: async () => {
      toast('info', 'Seguí las instrucciones de tu dispositivo...')
      const ok = await registrarHuella(u)
      if (ok) { toast('success', '👆 Huella registrada en este dispositivo ✅'); abrirOpciones() }
      else toast('error', 'No se pudo registrar la huella. Asegurate de tener biometría habilitada.')
    }
  })
}

window.eliminarHuella = function() {
  const id = idUsuarioActual()
  if (id) { const m = waMapa(); delete m[id]; waGuardar(m) }
  toast('warn', 'Huella eliminada de este dispositivo')
  abrirOpciones()
}

// Verificar con huella para completar el campo "actual" de la contraseña de Fórmulas
window.authParaCambiarPass = async function() {
  toast('info', 'Esperando biometría...')
  const ok = await verificarHuella()
  if (!ok) { toast('error', 'Biometría no verificada'); return }
  const campo = document.getElementById('cp-adm-actual')
  if (campo) { campo.value = '__biometria_ok__'; campo.disabled = true; campo.style.opacity = '.5' }
  toast('success', '✅ Identidad verificada con biometría')
}

window.guardarPuntoVenta = async function() {
  const pv = document.getElementById('opt-punto-venta')?.value?.trim()
  if (!pv || !/^\d{1,4}$/.test(pv)) { toast('error', 'Ingresá un número de 1 a 4 dígitos'); return }
  await savePuntoVenta(pv.padStart(4,'0'))
  toast('success', 'Punto de venta actualizado ✅')
  renderVentas && renderVentas()
}

window.guardarPassAdmin = async function() {
  if (!isSuperUser() && !modoAbierto()) { toast('error', 'Requiere Administrador'); return }
  const actual = document.getElementById('cp-adm-actual')?.value
  const p = getPasses()
  if (actual !== '__biometria_ok__' && actual !== p.admin) { toast('error', 'Contraseña actual incorrecta'); return }
  const nueva = document.getElementById('cp-adm-nueva')?.value
  const conf  = document.getElementById('cp-adm-conf')?.value
  if (!nueva) { toast('warn', 'Ingresá la nueva contraseña'); return }
  if (nueva !== conf) { toast('error', 'Las contraseñas no coinciden'); return }
  await savePasses({ admin: nueva, superuser: p.superuser })
  sessionStorage.removeItem('formulasUnlocked')
  toast('success', 'Contraseña de Fórmulas actualizada ✅')
  cerrarModal()
}

