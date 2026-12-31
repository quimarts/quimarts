//@@ QuimArts · Permisos por usuario: catálogo, chequeo, cartel de "función deshabilitada" y panel del Administrador
//@@ (archivo 22-permisos.js: se carga en orden, comparte el ámbito global con los demás)
// El Administrador siempre puede todo. Al Operador, cada acción se habilita o no desde Usuarios y permisos.
// Se guardan en usuarios.permisos (jsonb) solo las diferencias con el valor por defecto (d), así se sincroniza entre dispositivos.
// k: clave · t: texto · d: valor por defecto (igual a como funcionaba la app antes de los permisos) · f: funciones que se bloquean
const PERMISOS=[
 {g:'🛒 Ventas',items:[
  {k:'ver_ventas',t:'Ver la sección Ventas',d:true,f:[]},
  {k:'vender',t:'Crear ventas',d:true,f:['modalNuevaVenta','cerrarVenta']},
  {k:'venta_modificar',t:'Modificar ventas',d:true,f:['modalModificarVenta','guardarModificacionVenta']},
  {k:'venta_anular',t:'Anular ventas',d:true,f:['modalAnularVenta']},
  {k:'venta_comprobante',t:'Ver/enviar comprobantes (PDF y WhatsApp)',d:true,f:['generarComprobantePDF','enviarComprobanteWA']}]},
 {g:'📥 Compras',items:[
  {k:'ver_compras',t:'Ver la sección Compras',d:true,f:[]},
  {k:'comprar',t:'Registrar compras',d:true,f:['modalNuevaCompra','guardarCompra']},
  {k:'compra_anular',t:'Anular compras',d:true,f:['modalAnularCompra']}]},
 {g:'🧪 Insumos',items:[
  {k:'insumo_crear',t:'Crear insumos',d:true,f:['modalNuevoInsumo','guardarInsumo']},
  {k:'insumo_editar',t:'Editar insumos (precios, stock, datos)',d:true,f:['modalEditarInsumo','actualizarInsumo']},
  {k:'insumo_eliminar',t:'Eliminar insumos',d:true,f:['eliminarInsumo']},
  {k:'insumo_excel',t:'Descargar y cargar insumos por Excel',d:false,f:['descargarInsumosExcel','cargarInsumosExcel','aplicarCargaInsumos']}]},
 {g:'⚗️ Fórmulas',items:[
  {k:'ver_formulas',t:'Ver la sección Fórmulas',d:true,f:['navegarFormulas']},
  {k:'formula_crear',t:'Crear fórmulas',d:true,f:['modalNuevaFormula','guardarFormula']},
  {k:'formula_editar',t:'Editar fórmulas',d:false,f:['modalEditarFormula','guardarEdicionFormula']},
  {k:'formula_eliminar',t:'Eliminar fórmulas',d:true,f:['eliminarFormula']},
  {k:'formula_producir',t:'Producir fórmulas',d:true,f:['producirFormula']},
  {k:'formula_recalcular',t:'Recalcular costos de fórmulas',d:false,f:['recalcularTodasFormulas']}]},
 {g:'📦 Productos e inventario',items:[
  {k:'producto_crear',t:'Crear productos',d:true,f:['guardarProducto']},
  {k:'producto_editar',t:'Editar productos',d:false,f:['modalEditarProducto','actualizarProducto']},
  {k:'producto_eliminar',t:'Eliminar productos',d:true,f:['eliminarProducto']},
  {k:'producto_producir',t:'Producir productos',d:true,f:['producirProducto']},
  {k:'producto_anular_prod',t:'Anular producciones',d:true,f:['anularProduccion']},
  {k:'catalogo_pdf',t:'Generar catálogos PDF',d:true,f:['generarCatalogoPDF','generarCatalogoProductoPDF']}]},
 {g:'👥 Clientes y proveedores',items:[
  {k:'ver_clientes',t:'Ver la sección Clientes',d:true,f:[]},
  {k:'cliente_editar',t:'Crear y editar clientes',d:true,f:['modalNuevoCliente','guardarCliente']},
  {k:'cliente_eliminar',t:'Eliminar clientes',d:true,f:['eliminarCliente']},
  {k:'ver_proveedores',t:'Ver la sección Proveedores',d:true,f:[]},
  {k:'proveedor_editar',t:'Crear y editar proveedores',d:true,f:['modalNuevoProveedor','modalProveedor','guardarProveedor']},
  {k:'proveedor_eliminar',t:'Eliminar proveedores',d:true,f:['eliminarProveedor']}]},
 {g:'📈 Reportes',items:[
  {k:'ver_reportes',t:'Ver y descargar reportes',d:true,f:['generarReportePDF']}]}
]
const _PERM_IDX={};PERMISOS.forEach(g=>g.items.forEach(it=>{_PERM_IDX[it.k]=it}))
const _PERM_PAGINA={ventas:'ver_ventas',compras:'ver_compras',formulas:'ver_formulas',clientes:'ver_clientes',proveedores:'ver_proveedores',reportes:'ver_reportes'}

// ¿Puede el usuario actual hacer esto? (sin cuentas creadas la app está abierta; el Administrador siempre puede)
function puede(k){
  if(modoAbierto()||isSuperUser())return true
  const u=usuarioActual();if(!u)return k==='catalogo_pdf'   // el invitado puede seguir generando el catálogo
  const o=u.permisos
  if(o&&typeof o[k]==='boolean')return o[k]
  return !!(_PERM_IDX[k]&&_PERM_IDX[k].d)
}
function permisoDePagina(p){return _PERM_PAGINA[p]||null}
function denegarPermiso(){
  if(esInvitado()){toast('warn','Iniciá sesión para modificar');return}
  toast('error','🚫 Función deshabilitada. Contacte al administrador.')
  usrSincronizar().catch(()=>{})   // por si el Administrador ya lo habilitó y este dispositivo todavía no se enteró
}
// Envuelve cada función bloqueable: sin permiso muestra el cartel y no hace nada
function aplicarPermisos(){
  PERMISOS.forEach(g=>g.items.forEach(it=>it.f.forEach(n=>{
    const f=window[n];if(typeof f!=='function'||f._conPermiso)return
    const w=function(...a){
      if(!puede(it.k)){denegarPermiso();return}
      return f.apply(this,a)
    }
    w._conPermiso=true;window[n]=w
  })))
}
// Mantiene los permisos al día: al volver a la app y cada tanto, si hay sesión
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&usuarioActual())usrSincronizar().catch(()=>{})})
setInterval(()=>{if(!document.hidden&&usuarioActual())usrSincronizar().catch(()=>{})},180000)

// ── Panel del Administrador ──
window.modalPermisosUsuario=function(id){
  if(!isSuperUser()){toast('error','Requiere Administrador');return}
  const u=usrLocal().find(x=>x.id===id);if(!u)return
  if(u.rol==='admin'){toast('info','El Administrador siempre puede todo');return}
  const o=u.permisos||{}
  const val=it=>typeof o[it.k]==='boolean'?o[it.k]:it.d
  abrirModal(`<button class="modal-close" onclick="modalAdministrarUsuarios()">✕</button>
    <div class="modal-title">🔐 Permisos de ${escHtml(nomUsr(u))}</div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:10px">Tildá lo que puede hacer. Lo destildado muestra «Función deshabilitada. Contacte al administrador». Se aplica en todos sus dispositivos.</div>
    ${PERMISOS.map((g,gi)=>`<div class="section-title" style="display:flex;justify-content:space-between;align-items:center">${g.g}
      <span style="font-size:11px;font-weight:400"><a href="#" onclick="permGrupo(${gi},true);return false">todos</a> · <a href="#" onclick="permGrupo(${gi},false);return false">ninguno</a></span></div>
      <div class="card" style="margin-bottom:10px">${g.items.map(it=>`<label class="list-item" style="cursor:pointer;gap:10px"><div class="list-item-left"><div class="list-item-title" style="font-size:14px">${it.t}</div></div><input type="checkbox" class="perm-chk" data-g="${gi}" data-k="${it.k}" ${val(it)?'checked':''} style="width:22px;height:22px"></label>`).join('')}</div>`).join('')}
    <div style="font-size:12px;color:var(--muted);margin-bottom:12px">Administrar usuarios, permisos y las opciones generales son siempre solo del Administrador.</div>
    <div class="btn-row"><button class="btn btn-ghost" style="flex:1" onclick="permRestaurar()">Valores por defecto</button><button class="btn btn-primary" style="flex:1" onclick="guardarPermisosUsuario('${id}')">Guardar</button></div>`)
}
window.permGrupo=function(gi,v){document.querySelectorAll('.perm-chk[data-g="'+gi+'"]').forEach(c=>{c.checked=v})}
window.permRestaurar=function(){document.querySelectorAll('.perm-chk').forEach(c=>{c.checked=!!_PERM_IDX[c.dataset.k].d})}
window.guardarPermisosUsuario=async function(id){
  if(!isSuperUser()){toast('error','Requiere Administrador');return}
  const u=usrLocal().find(x=>x.id===id);if(!u||u.rol==='admin')return
  const ov={}
  document.querySelectorAll('.perm-chk').forEach(c=>{const it=_PERM_IDX[c.dataset.k];if(it&&c.checked!==!!it.d)ov[it.k]=c.checked})
  const r=await usrActualizar(id,{permisos:ov})
  if(r.ok){
    try{await auditar({tipo:'permisos',referencia_id:id,descripcion:'Permisos de "'+nomUsr(u)+'" modificados ('+Object.keys(ov).length+' distintos al valor por defecto)'})}catch(e){}
    toast('success','Permisos de '+escHtml(nomUsr(u))+' guardados ✅'+(r.soloLocal?' (se suben al volver la conexión)':''))
  }else toast('error',r.msg)
  modalAdministrarUsuarios()
}
