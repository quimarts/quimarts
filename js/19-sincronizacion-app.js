//@@ QuimArts · Instalación de la app y panel de sincronización
//@@ (archivo 19-sincronizacion-app.js: se carga en orden, comparte el ámbito global con los demás)
// ── INSTALAR LA APP Y DATOS SIN CONEXIÓN ──
function appInstalada(){return (window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)||navigator.standalone===true}
function esIOS(){return /iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)}
function fmtHora(ts){return ts?new Date(ts).toLocaleString('es-AR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'todavía no'}
function appCardHtml(){
  const e=QAOffline.estado()
  const ok='background:rgba(56,217,169,.1);border:1px solid rgba(56,217,169,.3);border-radius:8px;padding:12px;font-size:13px;color:var(--accent2)'
  let inst
  if(appInstalada())inst=`<div style="${ok}">✅ La app está instalada en este dispositivo.</div>`
  else if(_installPrompt)inst=`<div style="font-size:13px;color:var(--muted);margin-bottom:12px">Instalala para abrirla desde el cajón de aplicaciones o el escritorio, sin navegador y también sin conexión.</div><button class="btn btn-primary" onclick="instalarApp()">📲 Instalar app</button>`
  else if(esIOS())inst='<div style="font-size:13px;color:var(--muted)">En iPhone/iPad: tocá Compartir ⬆️ y elegí <strong>"Agregar a pantalla de inicio"</strong>. (Apple no permite un botón de instalar automático.)</div>'
  else inst='<div style="font-size:13px;color:var(--muted)">Si el navegador no ofrece instalarla: en Chrome abrí el menú ⋮ → <strong>"Instalar aplicación"</strong>. Si solo ves "Agregar a pantalla de inicio", borrá el acceso directo viejo y abrí de nuevo esta página en Chrome.</div>'
  const est=e.fallidas.length?`⚠️ ${e.fallidas.length} cambio(s) con problemas`:!e.conectado?'📴 Sin conexión · trabajando con los datos guardados':e.pendientes.length?`⏳ ${e.pendientes.length} cambio(s) por enviar`:'✅ Todo sincronizado'
  return `<div class="card" style="margin-bottom:14px">
    <div class="card-header"><span class="card-title">📲 App y datos sin conexión</span></div>
    <div style="padding:14px 16px">
      ${inst}
      <div style="height:1px;background:var(--border);margin:14px 0"></div>
      <div style="font-size:13px;margin-bottom:4px"><strong>${est}</strong></div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:12px">Última descarga de datos: ${fmtHora(e.ultimaSync)}. Sin señal podés seguir cargando ventas, compras y stock: se envían solos al volver la conexión.</div>
      <button class="btn btn-ghost" onclick="modalSincronizacion()">🔄 Ver sincronización</button>
    </div>
  </div>`
}
window.instalarApp=async function(){
  if(!_installPrompt){toast('info','Usá el menú del navegador → Instalar aplicación');return}
  _installPrompt.prompt()
  try{await _installPrompt.userChoice}catch(e){}
  _installPrompt=null;abrirOpciones()
}
window.modalSincronizacion=function(){
  const e=QAOffline.estado()
  const fila=(o,extra)=>`<div class="list-item" style="cursor:default;flex-wrap:wrap;gap:8px"><div class="list-item-left"><div class="list-item-title">${escHtml(o.desc)}</div><div class="list-item-sub">${fmtHora(o.ts)}${o.error?' · <span style="color:var(--danger)">'+escHtml(o.error)+'</span>':''}</div></div>${extra||''}</div>`
  cerrarDrawer()
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">🔄 Sincronización</div>
    <div style="font-size:13px;margin-bottom:6px">${e.sincronizando?'🔄 Sincronizando…':e.conectado?'🟢 Con conexión':'📴 Sin conexión'}</div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:14px">Última descarga de datos: ${fmtHora(e.ultimaSync)}</div>
    ${e.fallidas.length?`<div class="section-title">⚠️ No se pudieron sincronizar (${e.fallidas.length})</div>
      <div class="card" style="margin-bottom:14px">${e.fallidas.map(o=>fila(o,`<div style="display:flex;gap:6px"><button class="btn btn-ghost btn-sm" style="width:auto" onclick="QAOffline.reintentar('${o.uid}');cerrarModal()">Reintentar</button><button class="btn btn-danger btn-sm" style="width:auto" onclick="syncDescartar('${o.uid}')">Descartar</button></div>`)).join('')}</div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:14px">Suelen ser datos que chocan con algo que ya existe en la nube. "Descartar" borra el cambio y la nube queda como está.</div>`:''}
    <div class="section-title">Por enviar (${e.pendientes.length})</div>
    <div class="card" style="margin-bottom:14px">${e.pendientes.length?e.pendientes.map(o=>fila(o)).join(''):'<div class="loading" style="padding:14px">Nada pendiente</div>'}</div>
    <div class="btn-row">
      <button class="btn btn-primary" onclick="syncAhora()">🔄 Sincronizar ahora</button>
      <button class="btn btn-ghost" onclick="syncBajar()">⬇️ Bajar datos</button>
    </div>`)
}
window.syncAhora=async function(){const ok=await QAOffline.sincronizar();if(ok)toast('info','Sincronización terminada');modalSincronizacion()}
window.syncBajar=async function(){toast('info','Descargando datos…');const ok=await QAOffline.bajarTodo();if(ok)toast('success','Datos al día ✅');modalSincronizacion()}
window.syncDescartar=async function(uid){await QAOffline.descartar(uid);modalSincronizacion()}

