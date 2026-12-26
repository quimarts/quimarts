//@@ QuimArts · Núcleo: cliente Supabase, caché, utilidades, navegación, contraseñas y numeración de ventas
//@@ (archivo 01-nucleo.js: se carga en orden, comparte el ámbito global con los demás)
const SUPA_URL='https://uqpsmzesmwnaubisuwlx.supabase.co'
const SUPA_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVxcHNtemVzbXduYXViaXN1d2x4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA5OTk1NzQsImV4cCI6MjA5NjU3NTU3NH0.3DtDxAfknBX9TDvgcu2IxFWyf1Se5RF0vZDuuHaJeZg'
// Si la librería de Supabase no pudo cargarse (sin señal y nunca guardada), igual se abre la app con los datos locales
function clienteSinLibreria(){
  const err={data:null,error:{message:'TypeError: Failed to fetch (librería no disponible)'},status:0}
  const mk=()=>new Proxy({then:(a,b)=>Promise.resolve(err).then(a,b)},{get:(o,k)=>k in o?o[k]:(()=>mk())})
  return {from:()=>mk(),channel:()=>({on(){return this},subscribe(){return this}}),removeChannel(){},rpc:()=>Promise.resolve(err),auth:{},storage:{}}
}
const sbReal=(typeof supabase!=='undefined')?supabase.createClient(SUPA_URL,SUPA_KEY):clienteSinLibreria()
const _capaOffline=crearCapaOffline(sbReal,SUPA_URL,SUPA_KEY)
const sb=_capaOffline.cliente          // todo el código usa "sb": con señal va directo a Supabase, sin señal usa la copia local
const QAOffline=_capaOffline.api

// ── CACHE LOCAL ───────────────────────────────────────────
const cache = {}
const CACHE_TTL = 60000 // 1 minuto
function cacheGet(key) {
  const c = cache[key]
  if (!c) return null
  if (Date.now() - c.ts > CACHE_TTL) { delete cache[key]; return null }
  return c.data
}
function cacheSet(key, data) { cache[key] = { data, ts: Date.now() } }
function cacheInvalidate(...keys) { keys.forEach(k => { if(k) delete cache[k]; else Object.keys(cache).forEach(k2=>delete cache[k2]) }) }

function queueFlush(){return QAOffline.sincronizar()}

// ── SKELETON ──────────────────────────────────────────────
function skeleton(n=4) {
  return '<div class="card">' + Array(n).fill(0).map(()=>
    '<div class="list-item" style="cursor:default">' +
    '<div class="list-item-left">' +
    '<div style="height:14px;width:140px;background:var(--border);border-radius:4px;margin-bottom:6px"></div>' +
    '<div style="height:11px;width:90px;background:var(--border);border-radius:4px;opacity:.6"></div>' +
    '</div>' +
    '<div style="height:22px;width:50px;background:var(--border);border-radius:4px"></div>' +
    '</div>'
  ).join('') + '</div>'
}

function v(id){return document.getElementById(id)?.value?.trim()||''}
function n(id){return parseFloat(document.getElementById(id)?.value)||0}
function esIlimitado(i){return !i.volumen_compra&&!i.stock&&!i.ppu}
function estadoInsumo(s,min){if(!min||min<=0)return['green','Normal',100];if(s<=0)return['danger','Sin stock',0];if(s<=min)return['danger','Bajo',Math.round((s/min)*100)];if(s<=min*2)return['warn','Medio',Math.round((s/min)*100)];return['green','Normal',Math.round((s/min)*100)]}
const titulos={dashboard:'Dashboard',insumos:'Insumos',formulas:'Formulas',ventas:'Ventas',compras:'Compras',proveedores:'Proveedores',inventario:'Inventario',clientes:'Clientes',reportes:'Reportes',mas:'Menu'}
let _paginaActual='dashboard'
window.toggleAlertas=function(){
  const body=document.getElementById('alertas-body')
  const chev=document.getElementById('alerta-chevron')
  if(!body)return
  const open=body.style.display==='none'
  body.style.display=open?'block':'none'
  if(chev)chev.style.transform=open?'rotate(180deg)':''
  if(open)localStorage.setItem('alertas_open','1')
  else localStorage.removeItem('alertas_open')
}
window.omitirAlertas=function(e){
  e.stopPropagation()
  document.getElementById('alertas-body').style.display='none'
  const chev=document.getElementById('alerta-chevron')
  if(chev)chev.style.transform=''
  localStorage.removeItem('alertas_open')
  // Guardar los IDs actuales de alertas para saber si aparecen nuevas
  const badge=document.querySelector('.card-header .badge-danger')
  if(badge)badge.style.display='none'
  localStorage.setItem('alertas_omitidas','indefinido')
  toast('info','Alertas marcadas como leídas')
}
function irA(p){_paginaActual=p;document.querySelectorAll('.drawer-item').forEach(b=>b.classList.toggle('active',b.dataset.page===p));document.getElementById('page-title').textContent=titulos[p]||p;cerrarDrawer();renderPagina(p)}
window.navegar=function(p){
  if(!paginaPermitida(p)){cerrarDrawer();if(esInvitado()){toast('warn','Iniciá sesión para entrar a esta sección');abrirOpciones()}else denegarPermiso();return}
  irA(p)
}
window.abrirDrawer=function(){document.getElementById('drawer-overlay').classList.add('open')}
window.cerrarDrawer=function(e){if(!e||e.target===document.getElementById('drawer-overlay'))document.getElementById('drawer-overlay').classList.remove('open')}
// ── CONTRASEÑAS Y SÚPER USUARIO ──────────────────────────
let _passCache = { admin: 'tefaltapila', superuser: 'tefaltapila' }
let _puntoVenta = '0001'

async function loadPasses() {
  try {
    const { data } = await sb.from('configuracion').select('clave,valor').in('clave', ['pass_admin','pass_superuser','punto_venta'])
    if (data?.length) {
      const map = Object.fromEntries(data.map(r => [r.clave, r.valor]))
      _passCache = {
        admin:     map.pass_admin     || 'tefaltapila',
        superuser: map.pass_superuser || 'tefaltapila'
      }
      if (map.punto_venta) _puntoVenta = map.punto_venta
    }
  } catch(e) { /* sin conexión: usa defaults */ }
}

function getPasses() { return _passCache }
function getPuntoVenta() { return _puntoVenta }
async function savePuntoVenta(pv) {
  _puntoVenta = pv
  try { await sb.from('configuracion').upsert({ clave: 'punto_venta', valor: pv, updated_at: new Date().toISOString() }, { onConflict: 'clave' }) }
  catch(e) { toast('warn', 'Punto de venta guardado localmente — sin conexión') }
}
// Formato fiscal: 0001-00035
// Una venta anulada conserva su número con la marca fija "A" (0001-00045A), sin importar cuántas veces se anule ese número.
// El número queda libre para la próxima venta.
const MARCA_ANULADA='A'
function fmtVenta(numero, anulada) { return getPuntoVenta() + '-' + String(numero).padStart(5,'0') + (anulada ? MARCA_ANULADA : '') }
function fmtVentaRow(vt) { return fmtVenta(vt.numero, vt.estado_pago === 'anulada') + (String(vt.id||'').startsWith('tmp-') ? '*' : '') }   // * = cargada sin conexión: el número definitivo se confirma al sincronizar

async function savePasses(p) {
  _passCache = p
  try {
    await Promise.all([
      sb.from('configuracion').upsert({ clave: 'pass_admin',     valor: p.admin,     updated_at: new Date().toISOString() }, { onConflict: 'clave' }),
      sb.from('configuracion').upsert({ clave: 'pass_superuser', valor: p.superuser, updated_at: new Date().toISOString() }, { onConflict: 'clave' })
    ])
  } catch(e) { toast('warn', 'Contraseña guardada localmente — sin conexión') }
}

Object.defineProperty(window,'ADMIN_PASS',{get:()=>getPasses().admin})

window.navegarFormulas=function(){
  if(sessionStorage.getItem('formulasUnlocked')==='1'){navegar('formulas');return}
  if(isSuperUser()){navegar('formulas');return}
  cerrarDrawer()
  const tieneHuella = credGuardada() && webAuthnDisponible()
  abrirModal(`
    <button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">🔒 Fórmulas protegidas</div>
    ${tieneHuella ? `
      <button class="btn btn-primary" style="margin-bottom:10px" onclick="desbloquearFormulasHuella()">
        👆 Usar huella / Face ID
      </button>
      <div style="text-align:center;font-size:12px;color:var(--muted);margin-bottom:10px">— o con contraseña —</div>` : ''}
    <div class="form-group"><label class="form-label">Contraseña</label>
      <input class="form-input" id="formulas-pass" type="password" placeholder="Ingresá la contraseña"
        onkeydown="if(event.key==='Enter')validarPassFormulas()"></div>
    <button class="btn btn-primary" onclick="validarPassFormulas()">Ingresar</button>
  `)
  setTimeout(()=>document.getElementById('formulas-pass')?.focus(),100)
}
window.validarPassFormulas=function(){
  const val=document.getElementById('formulas-pass').value
  if(val===getPasses().admin){
    sessionStorage.setItem('formulasUnlocked','1')
    cerrarModal(); navegar('formulas')
  }else{
    toast('error','Contraseña incorrecta')
  }
}
window.desbloquearFormulasHuella=async function(){
  toast('info','Esperando biometría...')
  const ok=await verificarHuella()
  if(!ok){toast('error','Biometría no verificada');return}
  sessionStorage.setItem('formulasUnlocked','1')
  cerrarModal(); navegar('formulas')
}
async function renderPagina(p){if(!paginaPermitida(p)){irA('insumos');return}document.getElementById('content').innerHTML=skeleton(3);const map={dashboard:renderDashboard,insumos:renderInsumos,formulas:renderFormulas,ventas:renderVentas,compras:renderCompras,proveedores:renderProveedores,inventario:renderInventario,clientes:renderClientes,reportes:renderReportes,mas:renderMas};if(map[p])await map[p]();else document.getElementById('content').innerHTML='<div class="loading">Proximamente</div>'}

