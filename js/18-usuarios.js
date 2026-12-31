//@@ QuimArts · Usuarios, rangos, sesión, operador y administración de cuentas
//@@ (archivo 18-usuarios.js: se carga en orden, comparte el ámbito global con los demás)
// ── USUARIOS Y RANGOS ─────────────────────────────────────
// Rangos: 'admin' (Administrador = Administrador) y 'operador' (edita y carga, pone motivos).
// Estados: 'pendiente' (cuenta nueva, la aprueba el Administrador), 'activo', 'desactivado'.
// Las cuentas se guardan en el dispositivo (localStorage) y en la nube (tabla "usuarios" de Supabase).
// Las contraseñas NUNCA se guardan en texto: solo un hash PBKDF2-SHA256 con sal propia.
const USR_KEY='qa_usuarios', SES_KEY='qa_sesion', ULT_KEY='qa_ultimo_usuario'
const SES_HORAS = 8   // la sesión dura 8 h desde la última actividad (se renueva sola) y sobrevive a cerrar/volver atrás en la app
const PBKDF2_ITER=100000
const USR_REGEX=/^[A-Za-z0-9._-]{3,20}$/
const CLAVE_MIN=6
let _loginFallos=0, _loginBloqueoHasta=0

function b64(buf){let s='';new Uint8Array(buf).forEach(b=>s+=String.fromCharCode(b));return btoa(s)}
function unb64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
async function hashClave(clave,saltB64,iter){
  if(!(window.crypto&&crypto.subtle))throw new Error('Este navegador no permite cifrar contraseñas (hace falta abrir la app con https).')
  const it=iter||PBKDF2_ITER
  const salt=saltB64?unb64(saltB64):crypto.getRandomValues(new Uint8Array(16))
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(clave),'PBKDF2',false,['deriveBits'])
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:it,hash:'SHA-256'},key,256)
  return 'pbkdf2$'+it+'$'+b64(salt)+'$'+b64(bits)
}
async function verificarClave(clave,almacenado){
  try{
    const [alg,iter,salt]=String(almacenado||'').split('$')
    if(alg!=='pbkdf2'||!iter||!salt)return false
    const h=await hashClave(clave,salt,Number(iter))
    if(h.length!==almacenado.length)return false
    let d=0;for(let i=0;i<h.length;i++)d|=h.charCodeAt(i)^almacenado.charCodeAt(i)
    return d===0
  }catch(e){return false}
}
function uuid(){return (crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16)}))}
function rawVal(id){return document.getElementById(id)?.value||''}

function usrLocal(){try{return JSON.parse(localStorage.getItem(USR_KEY)||'[]')}catch(e){return []}}
function usrGuardarLocal(l){try{localStorage.setItem(USR_KEY,JSON.stringify(l))}catch(e){}}
function usrBuscar(nombre){const k=String(nombre||'').toLowerCase();return usrLocal().find(u=>u.usuario.toLowerCase()===k)}
function estadoUsr(u){return u.estado==='pendiente'?'pendiente':(u.estado==='desactivado'||u.activo===false)?'desactivado':'activo'}
function patchEstado(est){return {estado:est,activo:est==='activo'}}
// Mientras no exista ninguna cuenta (ni en la nube ni acá) la app queda abierta, para no dejarte afuera
function modoAbierto(){return usrLocal().length===0}

// ── Sesión: guardada en el dispositivo con vencimiento (se renueva con el uso) ──
function sesionLeer(){
  try{const s=JSON.parse(localStorage.getItem(SES_KEY)||'null');return s&&s.id&&s.exp>Date.now()?s:null}catch(e){return null}
}
function sesionGuardar(id){try{localStorage.setItem(SES_KEY,JSON.stringify({id,exp:Date.now()+SES_HORAS*3600*1000}))}catch(e){}}
function sesionBorrar(){try{localStorage.removeItem(SES_KEY)}catch(e){}}
function usuarioActual(){
  const s=sesionLeer()
  if(!s){return null}
  const u=usrLocal().find(x=>x.id===s.id)
  if(!u||estadoUsr(u)!=='activo'){sesionBorrar();return null}
  if(s.exp-Date.now()<(SES_HORAS*3600*1000-300000))sesionGuardar(s.id)   // renueva si pasaron más de 5 min
  return u
}
function isSuperUser(){const u=usuarioActual();return !!u&&u.rol==='admin'}
function setSuperUser(){}   // el Administrador ahora es simplemente la cuenta Administrador con sesión iniciada
function esInvitado(){return !usuarioActual()&&!modoAbierto()}
function paginaPermitida(p){if(esInvitado())return p==='dashboard'||p==='insumos'||p==='inventario';const k=permisoDePagina(p);return !k||puede(k)}
// El usuario es solo para el login: en pantalla y comprobantes va el nombre y apellido
function nomUsr(u){return u?(u.nombre||u.usuario):null}
function nombreOp(op){return nomUsr(usrBuscar(op))||op}   // registros viejos guardaron el usuario
function opNombre(){return nomUsr(usuarioActual())}
const MAIL_REGEX=/^[^\s@]+@[^\s@]+\.[^\s@]+$/
function datosValidos(nombre,email){
  if(nombre.length<3){toast('error','Ingresá nombre y apellido');return false}
  if(!MAIL_REGEX.test(email)){toast('error','Ingresá un mail válido');return false}
  return true
}
function camposDatos(p,u){
  return `<div class="form-group"><label class="form-label">Nombre y apellido</label><input class="form-input" id="${p}-nom" autocomplete="off" autocapitalize="words" maxlength="60" value="${escHtml(u&&u.nombre)}"></div>
    <div class="form-group"><label class="form-label">Mail</label><input class="form-input" id="${p}-mail" type="email" autocomplete="off" autocapitalize="off" value="${escHtml(u&&u.email)}"></div>`
}

// ── Operador: queda registrado quién cargó/anuló cada cosa (si la columna todavía no existe en Supabase, se guarda igual sin ella) ──
const _sinCol={}
async function insConOp(tabla,fila,devolver){
  const op=opNombre()
  const conOp=!!op&&!_sinCol[tabla+'.operador']
  const f=conOp?{...fila,operador:op}:fila
  const ejec=x=>{let q=sb.from(tabla).insert(x);if(devolver)q=q.select().single();return q}
  let r=await ejec(f)
  if(r.error&&conOp&&/operador/.test(r.error.message||'')){_sinCol[tabla+'.operador']=true;r=await ejec(fila)}
  return r
}
function auditar(fila){return insConOp('auditoria',fila)}
async function anularConOp(tabla,id,patch){
  const op=opNombre()
  const conOp=!!op&&!_sinCol[tabla+'.anulada_por']
  let r=await sb.from(tabla).update(conOp?{...patch,anulada_por:op}:patch).eq('id',id)
  if(r.error&&conOp&&/anulada_por/.test(r.error.message||'')){_sinCol[tabla+'.anulada_por']=true;r=await sb.from(tabla).update(patch).eq('id',id)}
  return r
}
function escHtml(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

// Nube ⇄ dispositivo. Sube lo que se creó/cambió sin conexión y baja la lista actual. Devuelve false si la nube no responde.
async function usrSincronizar(){
  let nube
  try{
    const r=await sb.from('usuarios').select('*')
    if(r.error)throw r.error
    nube=(r.data||[]).filter(x=>USR_REGEX.test(String(x.usuario||''))&&/^[0-9a-f-]{36}$/i.test(String(x.id||'')))
  }catch(e){return false}
  const norm=x=>({id:x.id,usuario:x.usuario,nombre:x.nombre||'',email:x.email||'',clave_hash:x.clave_hash,rol:x.rol==='admin'?'admin':'operador',activo:x.activo!==false,estado:x.estado||(x.activo===false?'desactivado':'activo'),permisos:(x.permisos&&typeof x.permisos==='object')?x.permisos:{},updated_at:x.updated_at})
  const pendientes=usrLocal().filter(u=>u.pendiente)
  for(const u of pendientes){
    const fila={id:u.id,usuario:u.usuario,nombre:u.nombre||null,email:u.email||null,clave_hash:u.clave_hash,rol:u.rol,activo:u.activo!==false,estado:estadoUsr(u),permisos:u.permisos||{},updated_at:u.updated_at}
    let r=await sb.from('usuarios').upsert(fila,{onConflict:'id'})
    if(r.error&&/estado/.test(r.error.message||'')){const {estado,...resto}=fila;r=await sb.from('usuarios').upsert(resto,{onConflict:'id'})}
    if(!r.error){
      u.pendiente=false
      const i=nube.findIndex(x=>x.id===u.id)
      if(i>=0)nube[i]={...nube[i],...u};else nube.push(u)
    }
  }
  const ids=new Set(nube.map(x=>x.id))
  const sinSubir=pendientes.filter(u=>u.pendiente&&!ids.has(u.id))
  usrGuardarLocal([...nube.map(norm),...sinSubir])
  try{actualizarDrawer();verificarPaginaActual()}catch(e){}
  return true
}

// Cambia una cuenta en el dispositivo y en la nube (si la nube falla queda pendiente y se sube más tarde)
async function usrActualizar(id,patch){
  const lista=usrLocal()
  const u=lista.find(x=>x.id===id);if(!u)return {ok:false,msg:'No se encontró el usuario'}
  Object.assign(u,patch,{updated_at:new Date().toISOString()})
  let r=await sb.from('usuarios').update({...patch,updated_at:u.updated_at}).eq('id',id)
  if(r.error&&/estado/.test(r.error.message||'')&&'estado' in patch){const {estado,...resto}=patch;r=await sb.from('usuarios').update({...resto,updated_at:u.updated_at}).eq('id',id)}
  const error=r.error
  if(error){
    if(error.code==='23505')return {ok:false,msg:'Ese nombre de usuario ya existe'}
    u.pendiente=true
  }
  usrGuardarLocal(lista)
  return {ok:true,soloLocal:!!error}
}

function iniciarSesionCon(reg){
  sesionGuardar(reg.id)
  try{localStorage.setItem(ULT_KEY,reg.usuario)}catch(e){}
  toast('success','Sesión iniciada: '+escHtml(nomUsr(reg))+(reg.rol==='admin'?' · Administrador 🦸':' · Operador'))
  refrescarPagina()
  abrirOpciones()
  if(reg.rol==='admin')avisarPendientes()
}

window.iniciarSesion=async function(){
  const ahora=Date.now()
  if(ahora<_loginBloqueoHasta){toast('warn','Demasiados intentos. Esperá '+Math.ceil((_loginBloqueoHasta-ahora)/1000)+' s');return}
  const nombre=v('lg-user'),clave=rawVal('lg-pass')
  if(!nombre||!clave){toast('warn','Ingresá usuario y contraseña');return}
  await usrSincronizar()   // trae cambios de otros dispositivos; si no hay conexión usa lo guardado acá
  const reg=usrBuscar(nombre)
  const ok=reg&&await verificarClave(clave,reg.clave_hash)
  if(!ok){
    _loginFallos++
    if(_loginFallos>=5){_loginBloqueoHasta=Date.now()+30000;_loginFallos=0;toast('error','Demasiados intentos. Esperá 30 s')}
    else toast('error','Usuario o contraseña incorrectos')
    return
  }
  _loginFallos=0
  const est=estadoUsr(reg)
  if(est==='pendiente'){toast('warn','Tu cuenta todavía está pendiente: el Administrador tiene que aprobarla');return}
  if(est!=='activo'){toast('error','Esta cuenta está desactivada. Hablá con el Administrador');return}
  iniciarSesionCon(reg)
}

window.loginConHuella=async function(){
  if(!huellaLoginDisponible()){toast('warn','No hay huellas registradas en este dispositivo');return}
  toast('info','Esperando biometría...')
  const id=await pedirHuella(usrLocal().map(u=>u.id))
  if(!id){toast('error','Biometría no verificada');return}
  await usrSincronizar()
  const reg=usrLocal().find(u=>u.id===id)
  if(!reg){toast('error','La cuenta ya no existe');return}
  const est=estadoUsr(reg)
  if(est==='pendiente'){toast('warn','Tu cuenta todavía está pendiente: el Administrador tiene que aprobarla');return}
  if(est!=='activo'){toast('error','Esta cuenta está desactivada. Hablá con el Administrador');return}
  iniciarSesionCon(reg)
}

window.cerrarSesion=function(){
  sesionBorrar()
  try{sessionStorage.removeItem('formulasUnlocked')}catch(e){}
  toast('info','Sesión cerrada')
  refrescarPagina()
  abrirOpciones()
}

window.crearUsuario=async function(){
  const nombre=v('nu-user'),p1=rawVal('nu-pass'),p2=rawVal('nu-conf'),nom=v('nu-nom'),email=v('nu-mail')
  if(!datosValidos(nom,email))return
  if(!USR_REGEX.test(nombre)){toast('error','El usuario debe tener de 3 a 20 caracteres: letras, números, punto, guion o guion bajo');return}
  if(p1.length<CLAVE_MIN){toast('error','La contraseña debe tener al menos '+CLAVE_MIN+' caracteres');return}
  if(p1!==p2){toast('error','Las contraseñas no coinciden');return}
  const nubeOk=await usrSincronizar()
  if(usrBuscar(nombre)){toast('error','Ese usuario ya existe');return}
  let hash;try{hash=await hashClave(p1)}catch(e){toast('error',e.message);return}
  // Solo si la nube respondió y no hay ningún Administrador activo, la primera cuenta nace Administrador (así nadie queda afuera)
  const primero=nubeOk&&!usrLocal().some(u=>u.rol==='admin'&&estadoUsr(u)==='activo')
  const est=primero?'activo':'pendiente'
  const reg={id:uuid(),usuario:nombre,nombre:nom,email,clave_hash:hash,rol:primero?'admin':'operador',...patchEstado(est),updated_at:new Date().toISOString()}
  const fila={id:reg.id,usuario:reg.usuario,nombre:nom,email,clave_hash:reg.clave_hash,rol:reg.rol,activo:reg.activo,estado:reg.estado,updated_at:reg.updated_at}
  let r=await sb.from('usuarios').insert(fila)
  if(r.error&&/estado/.test(r.error.message||'')){const {estado,...resto}=fila;r=await sb.from('usuarios').insert(resto)}
  if(r.error){
    if(r.error.code==='23505'){toast('error','Ese usuario ya existe');return}
    reg.pendiente=true
    toast('warn','Cuenta guardada solo en este dispositivo (sin conexión con la nube). Se sube sola más tarde.')
  }
  usrGuardarLocal([...usrLocal(),reg])
  if(primero){iniciarSesionCon(reg);return}
  toast('success','Cuenta creada ✅ Queda pendiente: el Administrador tiene que aprobarla para que puedas ingresar.')
  abrirOpciones()
}

window.cambiarMiUsuario=async function(){
  const u=usuarioActual();if(!u)return
  const nuevo=v('cu-new'),clave=rawVal('cu-pass'),nom=v('cu-nom'),email=v('cu-mail')
  if(!datosValidos(nom,email))return
  if(!USR_REGEX.test(nuevo)){toast('error','El usuario debe tener de 3 a 20 caracteres: letras, números, punto, guion o guion bajo');return}
  if(!(await verificarClave(clave,u.clave_hash))){toast('error','Contraseña actual incorrecta');return}
  const otro=usrBuscar(nuevo);if(otro&&otro.id!==u.id){toast('error','Ese usuario ya existe');return}
  const r=await usrActualizar(u.id,{usuario:nuevo,nombre:nom,email})
  if(!r.ok){toast('error',r.msg);return}
  try{localStorage.setItem(ULT_KEY,nuevo)}catch(e){}
  toast('success','Datos guardados ✅');actualizarDrawer();abrirOpciones()
}

window.cambiarMiClave=async function(){
  const u=usuarioActual();if(!u)return
  const act=rawVal('cc-act'),n1=rawVal('cc-new'),n2=rawVal('cc-conf')
  if(!(await verificarClave(act,u.clave_hash))){toast('error','Contraseña actual incorrecta');return}
  if(n1.length<CLAVE_MIN){toast('error','La nueva contraseña debe tener al menos '+CLAVE_MIN+' caracteres');return}
  if(n1!==n2){toast('error','Las contraseñas no coinciden');return}
  let hash;try{hash=await hashClave(n1)}catch(e){toast('error',e.message);return}
  const r=await usrActualizar(u.id,{clave_hash:hash})
  if(!r.ok){toast('error',r.msg);return}
  toast('success','Contraseña actualizada ✅');abrirOpciones()
}

// ── Pantallas según la sesión ──
function actualizarDrawer(){
  document.querySelectorAll('.drawer-item[data-page]').forEach(b=>{
    const bloq=!paginaPermitida(b.dataset.page)
    b.classList.toggle('bloqueado',bloq)
    const ic=b.querySelector('.nav-icon');if(ic&&b.dataset.page==='formulas')ic.textContent='🔒'
  })
  const l=document.getElementById('opc-label'),u=usuarioActual()
  if(l)l.textContent=u?'Opciones · '+nomUsr(u):'Opciones · Iniciar sesión'
}
function refrescarPagina(){actualizarDrawer();try{renderPagina(_paginaActual)}catch(e){}}
function verificarPaginaActual(){if(!paginaPermitida(_paginaActual))irA('insumos')}
function pendientesUsr(){return isSuperUser()?usrLocal().filter(u=>estadoUsr(u)==='pendiente'):[]}
function avisarPendientes(){
  const p=pendientesUsr()
  if(p.length)toast('info','👤 '+(p.length===1?'Hay 1 cuenta nueva esperando tu aprobación':'Hay '+p.length+' cuentas nuevas esperando tu aprobación')+' · mirá Inicio')
}
// Notificación en Inicio para el Administrador
function pendientesHtml(){
  const p=pendientesUsr();if(!p.length)return ''
  return `<div class="card" style="margin-bottom:14px;border-color:var(--warn)">
    <div class="card-header"><span class="card-title">👤 Cuentas esperando aprobación</span><span class="badge badge-warn">${p.length}</span></div>
    ${p.map(u=>`<div class="list-item" style="cursor:default;flex-wrap:wrap;gap:8px">
      <div class="list-item-left"><div class="list-item-title">${escHtml(nomUsr(u))}</div><div class="list-item-sub">${escHtml(u.usuario)} · ${escHtml(u.email)} · Cuenta nueva · quedaría como Operador</div></div>
      <div style="display:flex;gap:6px"><button class="btn btn-primary btn-sm" style="width:auto" onclick="usuarioAprobar('${u.id}',false)">Aprobar</button>
      <button class="btn btn-danger btn-sm" style="width:auto" onclick="usuarioEliminar('${u.id}',false)">Eliminar</button></div></div>`).join('')}
  </div>`
}

// ── Tarjeta de cuenta (arriba en Opciones) ──
function cuentaCardHtml(){
  const u=usuarioActual()
  const lbl='font-size:12px;color:var(--label);font-weight:600;text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px'
  const sep='<div style="height:1px;background:var(--border);margin:18px 0 14px"></div>'
  if(!u){
    const ult=(()=>{try{return localStorage.getItem(ULT_KEY)||''}catch(e){return ''}})()
    const abierto=modoAbierto()
    return `<div class="card" style="margin-bottom:14px">
      <div class="card-header"><span class="card-title">👤 Iniciar sesión</span></div>
      <div style="padding:14px 16px">
        <div style="font-size:13px;color:var(--muted);margin-bottom:14px">${abierto?'Todavía no hay cuentas creadas: creá la primera abajo (será el Administrador).':'Sin iniciar sesión solo podés consultar Insumos e Inventario. Ingresá para trabajar.'}</div>
        ${huellaLoginDisponible()?`<button class="btn btn-primary" style="margin-bottom:10px" onclick="loginConHuella()">👆 Ingresar con huella / Face ID</button><div style="text-align:center;font-size:12px;color:var(--muted);margin-bottom:10px">— o con usuario y contraseña —</div>`:''}
        <div class="form-group"><label class="form-label">Usuario</label><input class="form-input" id="lg-user" autocomplete="username" autocapitalize="off" value="${ult}"></div>
        <div class="form-group"><label class="form-label">Contraseña</label><input class="form-input" id="lg-pass" type="password" autocomplete="current-password" onkeydown="if(event.key==='Enter')iniciarSesion()"></div>
        <button class="btn btn-primary" onclick="iniciarSesion()">Ingresar</button>
        ${sep}
        <div style="${lbl}">➕ Crear cuenta</div>
        ${camposDatos('nu')}
        <div class="form-group"><label class="form-label">Usuario (para ingresar)</label><input class="form-input" id="nu-user" autocomplete="off" autocapitalize="off" placeholder="3 a 20 caracteres, sin espacios"></div>
        <div class="grid-2">
          <div class="form-group" style="margin-bottom:0"><label class="form-label">Contraseña</label><input class="form-input" id="nu-pass" type="password" autocomplete="new-password" placeholder="Mínimo ${CLAVE_MIN}"></div>
          <div class="form-group" style="margin-bottom:0"><label class="form-label">Repetir</label><input class="form-input" id="nu-conf" type="password" autocomplete="new-password" onkeydown="if(event.key==='Enter')crearUsuario()"></div>
        </div>
        <button class="btn btn-ghost" style="margin-top:12px" onclick="crearUsuario()">Crear cuenta</button>
        <div style="font-size:12px;color:var(--muted);margin-top:8px">${abierto?'La primera cuenta queda como Administrador.':'Cualquiera puede crear una cuenta, pero queda pendiente hasta que el Administrador la apruebe.'}</div>
      </div>
    </div>`
  }
  const admin=u.rol==='admin'
  const pend=pendientesUsr().length
  const waOk=webAuthnDisponible(), tiene=credGuardada(u.id)
  return `<div class="card" style="margin-bottom:14px">
    <div class="card-header"><span class="card-title">👤 Mi cuenta</span></div>
    <div style="padding:14px 16px">
      <div style="background:rgba(56,217,169,.1);border:1px solid rgba(56,217,169,.3);border-radius:8px;padding:12px;font-size:13px;color:var(--accent2);margin-bottom:12px;font-weight:600">
        ✅ Sesión iniciada: ${escHtml(nomUsr(u))} · ${admin?'Administrador':'Operador'}${u.pendiente?' · <span style="color:var(--warn)">pendiente de subir a la nube</span>':''}
      </div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:12px">La sesión dura ${SES_HORAS} horas desde la última vez que usás la app.</div>
      <button class="btn btn-ghost" onclick="cerrarSesion()">Cerrar sesión</button>
      ${sep}
      <div style="${lbl}">✏️ Mis datos</div>
      ${camposDatos('cu',u)}
      <div class="grid-2">
        <div class="form-group" style="margin-bottom:0"><label class="form-label">Usuario (para ingresar)</label><input class="form-input" id="cu-new" autocomplete="off" autocapitalize="off" value="${u.usuario}"></div>
        <div class="form-group" style="margin-bottom:0"><label class="form-label">Contraseña actual</label><input class="form-input" id="cu-pass" type="password" autocomplete="current-password"></div>
      </div>
      <button class="btn btn-ghost" style="margin-top:12px" onclick="cambiarMiUsuario()">Guardar datos</button>
      ${sep}
      <div style="${lbl}">🔑 Cambiar contraseña</div>
      <div class="form-group"><label class="form-label">Actual</label><input class="form-input" id="cc-act" type="password" autocomplete="current-password"></div>
      <div class="grid-2">
        <div class="form-group" style="margin-bottom:0"><label class="form-label">Nueva</label><input class="form-input" id="cc-new" type="password" autocomplete="new-password" placeholder="Mínimo ${CLAVE_MIN}"></div>
        <div class="form-group" style="margin-bottom:0"><label class="form-label">Repetir</label><input class="form-input" id="cc-conf" type="password" autocomplete="new-password"></div>
      </div>
      <button class="btn btn-primary" style="margin-top:12px" onclick="cambiarMiClave()">Guardar contraseña</button>
      ${sep}
      <div style="${lbl}">👆 Huella / Face ID</div>
      ${!waOk?'<div style="font-size:13px;color:var(--muted)">Tu navegador o dispositivo no soporta autenticación biométrica.</div>'
        :tiene?`<div style="background:rgba(56,217,169,.1);border:1px solid rgba(56,217,169,.3);border-radius:8px;padding:12px;font-size:13px;color:var(--accent2);margin-bottom:12px">✅ Huella registrada para ${escHtml(nomUsr(u))} en este dispositivo. Sirve para ingresar y para confirmar acciones.</div>
          <button class="btn btn-ghost" onclick="eliminarHuella()">🗑 Quitar mi huella de este dispositivo</button>`
        :`<div style="font-size:13px;color:var(--muted);margin-bottom:12px">Registrá tu huella para ingresar y confirmar sin escribir la contraseña en este dispositivo.</div>
          <button class="btn btn-primary" onclick="iniciarRegistroHuella()">👆 Registrar mi huella</button>`}
    </div>
  </div>
  ${admin?`<div class="card" style="margin-bottom:14px">
    <div class="card-header"><span class="card-title">🦸 Administrador</span>${pend?`<span class="badge badge-warn">${pend} pendiente${pend>1?'s':''}</span>`:''}</div>
    <div style="padding:14px 16px">
      <div style="font-size:13px;color:var(--muted);margin-bottom:12px">Como Administrador modificás, anulás y eliminás sin motivo ni confirmación. Los Operadores piden motivo y su contraseña o huella.</div>
      <button class="btn btn-ghost" onclick="modalAdministrarUsuarios()">👥 Administrar usuarios y permisos</button>
    </div>
  </div>`:''}`
}

// ── Administrar usuarios (solo Administrador) ──
window.modalAdministrarUsuarios=async function(){
  if(!isSuperUser()){toast('error','Requiere Administrador');return}
  const nube=await usrSincronizar()
  const yo=usuarioActual()
  const orden=u=>estadoUsr(u)==='pendiente'?0:u.rol==='admin'?1:2
  const lista=usrLocal().sort((a,b)=>orden(a)-orden(b)||a.usuario.localeCompare(b.usuario))
  const admins=lista.filter(u=>u.rol==='admin'&&estadoUsr(u)==='activo').length
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">👥 Usuarios y permisos</div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:12px">${nube?'Lista sincronizada con la nube.':'⚠️ Sin conexión con la nube: se muestra lo guardado en este dispositivo.'}</div>
    <div class="card" style="margin-bottom:14px">${lista.length?lista.map(u=>{
      const est=estadoUsr(u),soyYo=yo&&u.id===yo.id
      const ultimoAdmin=u.rol==='admin'&&est==='activo'&&admins<=1
      const estTxt=est==='pendiente'?'<span style="color:var(--warn)">pendiente de aprobación</span>':est==='desactivado'?'<span style="color:var(--danger)">desactivado</span>':'activo'
      const botones=est==='pendiente'
        ?`<button class="btn btn-primary btn-sm" style="width:auto" onclick="usuarioAprobar('${u.id}',true)">Aprobar</button>
           <button class="btn btn-danger btn-sm" style="width:auto" onclick="usuarioEliminar('${u.id}',true)">Eliminar</button>`
        :`${soyYo||ultimoAdmin?'':`<button class="btn btn-ghost btn-sm" style="width:auto" onclick="usuarioCambiarRol('${u.id}')">${u.rol==='admin'?'Pasar a Operador':'Pasar a Administrador'}</button>
           <button class="btn btn-ghost btn-sm" style="width:auto" onclick="usuarioActivar('${u.id}')">${est==='desactivado'?'Activar':'Desactivar'}</button>`}
          ${u.rol==='admin'?'':`<button class="btn btn-primary btn-sm" style="width:auto" onclick="modalPermisosUsuario('${u.id}')">🔐 Permisos</button>`}
          <button class="btn btn-ghost btn-sm" style="width:auto" onclick="modalDatosUsuario('${u.id}')">✏️ Datos</button>
          <button class="btn btn-ghost btn-sm" style="width:auto" onclick="modalClaveUsuario('${u.id}')">Restablecer clave</button>
          ${soyYo||ultimoAdmin?'':`<button class="btn btn-danger btn-sm" style="width:auto" onclick="usuarioEliminar('${u.id}',true)">Eliminar</button>`}`
      return `<div class="list-item" style="cursor:default;flex-wrap:wrap;gap:8px">
        <div class="list-item-left"><div class="list-item-title">${escHtml(nomUsr(u))}${soyYo?' (vos)':''}</div>
          <div class="list-item-sub">${escHtml(u.usuario)}${u.email?' · '+escHtml(u.email):''} · ${u.rol==='admin'?'Administrador':'Operador'} · ${estTxt}${u.rol!=='admin'&&u.permisos&&Object.keys(u.permisos).length?' · permisos personalizados':''}${u.pendiente?' · pendiente de subir':''}</div></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${botones}</div></div>`}).join(''):'<div class="loading">Sin usuarios</div>'}</div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:14px">El Administrador puede todo. A cada Operador le elegís con «🔐 Permisos» qué puede hacer; lo que no tenga habilitado muestra «Función deshabilitada».</div>
    <button class="btn btn-ghost" onclick="abrirOpciones()">← Volver a Opciones</button>`)
}
function usrPuedeAdministrar(u,permitirPropio){
  if(!isSuperUser()){toast('error','Requiere Administrador');return false}
  const yo=usuarioActual()
  if(yo&&yo.id===u.id&&!permitirPropio){toast('warn','No podés cambiar tu propia cuenta desde acá');return false}
  if(u.rol==='admin'&&estadoUsr(u)==='activo'&&usrLocal().filter(x=>x.rol==='admin'&&estadoUsr(x)==='activo').length<=1){toast('warn','Tiene que quedar al menos un Administrador activo');return false}
  return true
}
function volverVistaUsuarios(desdePanel){
  if(desdePanel)modalAdministrarUsuarios()
  else if(_paginaActual==='dashboard')renderDashboard()
}
window.usuarioAprobar=async function(id,desdePanel){
  if(!isSuperUser()){toast('error','Requiere Administrador');return}
  const u=usrLocal().find(x=>x.id===id);if(!u)return
  const r=await usrActualizar(id,patchEstado('activo'))
  toast(r.ok?'success':'error',r.ok?'Cuenta de '+escHtml(nomUsr(u))+' aprobada ✅':r.msg)
  volverVistaUsuarios(desdePanel)
}
window.usuarioEliminar=function(id,desdePanel){
  const u=usrLocal().find(x=>x.id===id);if(!u||!usrPuedeAdministrar(u))return
  pedirAuth({
    titulo:'🗑 Eliminar cuenta de '+escHtml(nomUsr(u)),
    descripcion:'La cuenta se borra del dispositivo y de la nube. Confirmá con tu contraseña o huella.',
    onSuccess:async()=>{
      const {error}=await sb.from('usuarios').delete().eq('id',id)
      if(error){toast('error','No se pudo eliminar (hace falta conexión): '+error.message);volverVistaUsuarios(desdePanel);return}
      usrGuardarLocal(usrLocal().filter(x=>x.id!==id))
      const m=waMapa();if(m[id]){delete m[id];waGuardar(m)}
      await auditar({tipo:'eliminacion',referencia_id:id,descripcion:'Cuenta de usuario "'+nomUsr(u)+'" eliminada',motivo:'Eliminado por Administrador'})
      toast('warn','Cuenta de '+escHtml(nomUsr(u))+' eliminada 🗑')
      volverVistaUsuarios(desdePanel)
    }
  })
}
window.usuarioCambiarRol=async function(id){
  const u=usrLocal().find(x=>x.id===id);if(!u||!usrPuedeAdministrar(u))return
  const nuevo=u.rol==='admin'?'operador':'admin'
  const r=await usrActualizar(id,{rol:nuevo})
  toast(r.ok?'success':'error',r.ok?escHtml(nomUsr(u))+' ahora es '+(nuevo==='admin'?'Administrador':'Operador'):r.msg)
  modalAdministrarUsuarios()
}
window.usuarioActivar=async function(id){
  const u=usrLocal().find(x=>x.id===id);if(!u||!usrPuedeAdministrar(u))return
  const activar=estadoUsr(u)!=='activo'
  const r=await usrActualizar(id,patchEstado(activar?'activo':'desactivado'))
  toast(r.ok?'success':'error',r.ok?escHtml(nomUsr(u))+(activar?' activado':' desactivado'):r.msg)
  modalAdministrarUsuarios()
}
window.modalDatosUsuario=function(id){
  const u=usrLocal().find(x=>x.id===id);if(!u||!isSuperUser())return
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">✏️ Datos de ${escHtml(u.usuario)}</div>
    ${camposDatos('du',u)}
    <div class="btn-row"><button class="btn btn-ghost" style="flex:1" onclick="modalAdministrarUsuarios()">Cancelar</button><button class="btn btn-primary" style="flex:1" onclick="guardarDatosUsuario('${id}')">Guardar</button></div>`)
}
window.guardarDatosUsuario=async function(id){
  if(!isSuperUser()){toast('error','Requiere Administrador');return}
  const nombre=v('du-nom'),email=v('du-mail')
  if(!datosValidos(nombre,email))return
  const r=await usrActualizar(id,{nombre,email})
  toast(r.ok?'success':'error',r.ok?'Datos guardados ✅':r.msg)
  modalAdministrarUsuarios()
}
window.modalClaveUsuario=function(id){
  const u=usrLocal().find(x=>x.id===id);if(!u)return
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">🔑 Restablecer clave de ${escHtml(nomUsr(u))}</div>
    <div class="form-group"><label class="form-label">Contraseña nueva</label><input class="form-input" id="rc-new" type="password" autocomplete="new-password" placeholder="Mínimo ${CLAVE_MIN}"></div>
    <div class="form-group"><label class="form-label">Repetir</label><input class="form-input" id="rc-conf" type="password" autocomplete="new-password" onkeydown="if(event.key==='Enter')guardarClaveUsuario('${id}')"></div>
    <div class="btn-row"><button class="btn btn-ghost" style="flex:1" onclick="modalAdministrarUsuarios()">Cancelar</button><button class="btn btn-primary" style="flex:1" onclick="guardarClaveUsuario('${id}')">Guardar</button></div>`)
}
window.guardarClaveUsuario=async function(id){
  if(!isSuperUser()){toast('error','Requiere Administrador');return}
  const a=rawVal('rc-new'),b=rawVal('rc-conf')
  if(a.length<CLAVE_MIN){toast('error','La contraseña debe tener al menos '+CLAVE_MIN+' caracteres');return}
  if(a!==b){toast('error','Las contraseñas no coinciden');return}
  let hash;try{hash=await hashClave(a)}catch(e){toast('error',e.message);return}
  const r=await usrActualizar(id,{clave_hash:hash})
  toast(r.ok?'success':'error',r.ok?'Contraseña restablecida ✅':r.msg)
  modalAdministrarUsuarios()
}

