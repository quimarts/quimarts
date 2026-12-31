//@@ QuimArts · Seguridad: huella (WebAuthn) y confirmación con contraseña
//@@ (archivo 17-seguridad.js: se carga en orden, comparte el ámbito global con los demás)
// ── WEBAUTHN / HUELLA (una huella por cuenta, vinculada a este dispositivo) ──
const WA_KEY = 'qa_webauthn_cred'

function webAuthnDisponible() {
  return !!window.PublicKeyCredential && (location.protocol === 'https:' || location.hostname === 'localhost')
}
// { [idUsuario]: { rawId, id } }  (el formato viejo de una sola huella se ignora: hay que registrarla de nuevo dentro de la cuenta)
function waMapa() {
  try { const m = JSON.parse(localStorage.getItem(WA_KEY) || '{}'); return (m && typeof m === 'object' && !m.rawId) ? m : {} } catch(e) { return {} }
}
function waGuardar(m) { try { localStorage.setItem(WA_KEY, JSON.stringify(m)) } catch(e) {} }
function idUsuarioActual() { const u = usuarioActual(); return u ? u.id : null }
function credGuardada(uid) { uid = uid || idUsuarioActual(); return !!(uid && waMapa()[uid]) }
function huellaLoginDisponible() { if (!webAuthnDisponible()) return false; const m = waMapa(); return usrLocal().some(u => m[u.id]) }

async function registrarHuella(u) {
  if (!webAuthnDisponible()) { toast('warn', 'Tu navegador no soporta biometría'); return false }
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32))
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'QuimArts', id: location.hostname },
        user: { id: new TextEncoder().encode(u.id), name: u.usuario, displayName: nomUsr(u) },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
        timeout: 60000
      }
    })
    if (!cred) return false
    const m = waMapa(); m[u.id] = { rawId: b64(cred.rawId), id: cred.id }; waGuardar(m)
    return true
  } catch(e) {
    if (e.name !== 'NotAllowedError') console.error('WebAuthn register:', e)
    return false
  }
}

// Pide la huella y devuelve el id de la cuenta a la que pertenece (o null)
async function pedirHuella(ids) {
  if (!webAuthnDisponible()) return null
  const m = waMapa(); const lista = ids.filter(id => m[id])
  if (!lista.length) return null
  try {
    const a = await navigator.credentials.get({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: lista.map(id => ({ type: 'public-key', id: unb64(m[id].rawId) })),
      userVerification: 'required', timeout: 60000
    } })
    if (!a) return null
    const raw = b64(a.rawId)
    return lista.find(id => m[id].rawId === raw) || null
  } catch(e) { return null }
}
async function verificarHuella(uid) {
  uid = uid || idUsuarioActual(); if (!uid) return false
  return (await pedirHuella([uid])) === uid
}

// ── CONFIRMACIÓN: contraseña PROPIA o huella de la cuenta iniciada. onSuccess(motivo) se llama si pasa ──
window.pedirAuth = function({ titulo, descripcion, conMotivo = false, etiquetaMotivo = 'Motivo', sugerencias = [], onSuccess }) {
  const u = usuarioActual()
  if (!u && !modoAbierto()) { toast('warn', 'Iniciá sesión para hacer esto'); abrirOpciones(); return }
  const tieneHuella = !!u && credGuardada(u.id) && webAuthnDisponible()
  const chips = sugerencias.length > 0
  window._motivoSel = ''
  abrirModal(`
    <button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">${titulo}</div>
    <div style="font-size:13px;color:var(--muted);margin-bottom:16px">${descripcion || ''}</div>
    ${conMotivo ? `<div class="form-group"><label class="form-label">${etiquetaMotivo} <span style="color:var(--danger)">*</span></label>
      ${chips ? `<div id="auth-chips" style="display:flex;flex-wrap:wrap;gap:6px">${sugerencias.concat(['Otros']).map(t => `<button type="button" class="btn btn-ghost btn-sm" style="width:auto" onclick="authElegirMotivo(this)">${t}</button>`).join('')}</div>` : ''}
      <input class="form-input" id="auth-motivo" placeholder="Escribí el motivo..." maxlength="200" style="${chips ? 'display:none;margin-top:8px' : ''}">
      </div>` : ''}
    ${tieneHuella ? `
      <button class="btn btn-primary" style="margin-bottom:10px" onclick="authConHuella()">👆 Usar huella / Face ID</button>
      <div style="text-align:center;font-size:12px;color:var(--muted);margin-bottom:10px">— o —</div>` : ''}
    <div class="form-group"><label class="form-label">${u ? 'Tu contraseña (' + escHtml(nomUsr(u)) + ')' : 'Contraseña de administrador'}</label>
      <input class="form-input" id="auth-pass" type="password" placeholder="Contraseña" onkeydown="if(event.key==='Enter')authConPass()"></div>
    <div class="btn-row">
      <button class="btn btn-ghost" style="flex:1" onclick="cerrarModal()">Cancelar</button>
      <button class="btn btn-danger" style="flex:1" onclick="authConPass()">Confirmar</button>
    </div>
  `)
  window._pendingAuth = { onSuccess, conMotivo }
  setTimeout(() => document.getElementById(conMotivo && !chips ? 'auth-motivo' : 'auth-pass')?.focus(), 100)
}

// Botones rápidos de motivo: elige uno, o "Otros" para escribirlo a mano
window.authElegirMotivo = function(b) {
  document.querySelectorAll('#auth-chips button').forEach(x => { x.style.borderColor = ''; x.style.color = '' })
  b.style.borderColor = 'var(--accent)'; b.style.color = 'var(--accent)'
  const inp = document.getElementById('auth-motivo'); if (!inp) return
  if (b.textContent.trim() === 'Otros') { window._motivoSel = ''; inp.style.display = ''; inp.value = ''; inp.focus() }
  else { window._motivoSel = b.textContent.trim(); inp.style.display = 'none'; inp.value = '' }
}
function motivoAuth() {
  const inp = document.getElementById('auth-motivo'); if (!inp) return ''
  return inp.style.display === 'none' ? (window._motivoSel || '') : inp.value.trim()
}

window.authConPass = async function() {
  const pass = document.getElementById('auth-pass')?.value
  if (!pass) { toast('error', 'Ingresá la contraseña'); return }
  const motivo = motivoAuth()
  if (window._pendingAuth?.conMotivo && !motivo) { toast('error', 'El motivo es obligatorio'); return }
  const u = usuarioActual()
  const ok = u ? await verificarClave(pass, u.clave_hash) : (modoAbierto() && pass === getPasses().admin)
  if (!ok) { toast('error', 'Contraseña incorrecta'); return }
  const fn = window._pendingAuth?.onSuccess
  cerrarModal()
  if (fn) setTimeout(() => fn(motivo || ''), 150)
}

window.authConHuella = async function() {
  const motivo = motivoAuth()
  if (window._pendingAuth?.conMotivo && !motivo) { toast('error', 'El motivo es obligatorio antes de usar la huella'); return }
  toast('info', 'Esperando biometría...')
  const ok = await verificarHuella()
  if (!ok) { toast('error', 'Biometría no verificada'); return }
  const fn = window._pendingAuth?.onSuccess
  cerrarModal()
  if (fn) setTimeout(() => fn(motivo || 'Verificado con biometría'), 150)
}

// El Administrador (Administrador) no necesita confirmar ni dar motivo. El motivo se guarda tal cual, sin nombre de operador:
// el operador queda en su propia columna ("operador" / "anulada_por").
window.pedirConfirmacionSegura = function({ titulo, descripcion, onConfirm, conMotivo = true, etiquetaMotivo = 'Motivo', sugerencias = [] }) {
  if (isSuperUser()) { onConfirm && setTimeout(() => onConfirm('Administrador'), 50); return }
  pedirAuth({ titulo, descripcion, conMotivo, etiquetaMotivo, sugerencias, onSuccess: onConfirm })
}

