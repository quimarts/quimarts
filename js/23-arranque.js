//@@ QuimArts · Arranque: modo consulta sin sesión y apertura de la primera pantalla
//@@ (archivo 23-arranque.js: se carga en orden, comparte el ámbito global con los demás)
// ── Sin sesión la app es solo de consulta: ninguna acción que modifique datos funciona ──
aplicarPermisos()
const _MUTA=["guardarProveedor","eliminarProveedor","modalProveedor","modalNuevoProveedor","cerrarVenta","actualizarInsumo", "actualizarProducto", "actualizarVarVenta", "anularProduccion", "aplicarCargaInsumos", "cargarInsumosExcel", "eliminarCliente", "eliminarFormula", "eliminarInsumo", "eliminarProducto", "guardarCliente", "guardarCompra", "guardarEdicionFormula", "guardarFormula", "guardarInsumo", "guardarModificacionVenta", "guardarProducto", "modalAnularCompra", "modalAnularVenta", "modalEditarFormula", "modalEditarInsumo", "modalEditarProducto", "modalModificarVenta", "modalNuevaCompra", "modalNuevaFormula", "modalNuevaVenta", "modalNuevoCliente", "modalNuevoInsumo", "modalNuevoProducto", "producirFormula", "producirProducto"]
_MUTA.forEach(n=>{const f=window[n];if(typeof f==='function')window[n]=function(...a){if(esInvitado()){toast('warn','Iniciá sesión para modificar');return}return f.apply(this,a)}})

// ── Arranque: baja cuentas y contraseñas (máx. 3 s de espera) y abre la pantalla que corresponda ──
queueFlush();
;(async()=>{
  const espera=new Promise(r=>setTimeout(r,3000))
  await Promise.race([QAOffline.listo,espera])
  await Promise.race([Promise.all([loadPasses().catch(()=>{}),usrSincronizar().catch(()=>{})]),espera])
  actualizarDrawer()
  const previo=retLeer()
  if(previo&&paginaPermitida(previo.pagina))await retomar(previo)
  else navegar(paginaPermitida('dashboard')?'dashboard':'insumos')
  if(isSuperUser())avisarPendientes()
})()
