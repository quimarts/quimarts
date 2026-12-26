//@@ QuimArts · Anulación y eliminación de ventas/compras, modificación de ventas
//@@ (archivo 14-anulaciones-ediciones.js: se carga en orden, comparte el ámbito global con los demás)
// ── ANULAR VENTA ──────────────────────────────────────────
const MOTIVO_ADMIN='Eliminado por Administrador'
// ── MODAL SÚPER USUARIO: elegir entre Anular o Eliminar ──
window.modalAccionSuperUser=function({titulo, onAnular, onEliminar}){
  window._suAccion={onAnular,onEliminar}
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">${titulo}</div>
    <div style="font-size:13px;color:var(--warn);background:rgba(245,166,35,.08);border:1px solid rgba(245,166,35,.3);border-radius:8px;padding:12px;margin-bottom:18px">
      🦸 Administrador — elegí la acción
    </div>
    <div style="display:flex;flex-direction:column;gap:10px">
      <button class="btn btn-ghost" style="border-color:var(--warn);color:var(--warn)" onclick="window._suAccion.onAnular()">🚫 Anular (devuelve el stock, queda en el historial como anulada y su número se libera)</button>
      <button class="btn btn-danger" onclick="window._suAccion.onEliminar()">🗑 Eliminar permanentemente (devuelve el stock y borra el registro; solo queda constancia en auditoría)</button>
    </div>`)
}

// Devuelve al stock lo que había consumido una venta
async function restituirStockVenta(items){
  for(const i of (items||[])){
    if(i.tipo==='producto'&&i.producto_id){
      const {data:p}=await sb.from('productos').select('stock').eq('id',i.producto_id).single()
      if(p)await sb.from('productos').update({stock:p.stock+i.cantidad}).eq('id',i.producto_id)
      if(i.variedad_id){
        const {data:vr}=await sb.from('producto_variedades').select('stock').eq('id',i.variedad_id).single()
        if(vr)await sb.from('producto_variedades').update({stock:vr.stock+i.cantidad}).eq('id',i.variedad_id)
      }
    }else if(i.tipo==='insumo'&&i.insumo_id){
      const {data:ins}=await sb.from('insumos').select('stock,stock_minimo,ppu').eq('id',i.insumo_id).single()
      if(ins&&!esIlimitado(ins))await sb.from('insumos').update({stock:ins.stock+i.cantidad}).eq('id',i.insumo_id)
    }
  }
}

// Anula una venta: queda en el historial con su número + marca fija "A" (45A), devuelve el stock y su número queda libre.
async function anularVentaDb(id,motivo){
  const [{data:vt},{data:items}]=await Promise.all([
    sb.from('ventas').select('*').eq('id',id).single(),
    sb.from('venta_items').select('*').eq('venta_id',id)
  ])
  if(!vt){toast('error','No se encontró la venta');return false}
  if(vt.estado_pago==='anulada'){toast('warn','Ya está anulada');return false}
  const base={estado_pago:'anulada',motivo_anulacion:motivo,anulada_at:new Date().toISOString(),saldo_pendiente:0}
  // Primero se marca la venta (así no se puede devolver el stock dos veces) y recién después se repone
  const {error}=await anularConOp('ventas',id,base)
  if(error){toast('error','No se pudo anular: '+error.message);return false}
  await restituirStockVenta(items)
  await auditar({tipo:'anulacion_venta',referencia_id:id,descripcion:'Venta '+fmtVenta(vt.numero,true)+' anulada · stock restaurado',motivo})
  cacheInvalidate('productos');cacheInvalidate('insumos');cacheInvalidate('ventas')
  toast('success','Venta '+fmtVenta(vt.numero,true)+' anulada · stock restaurado ✅')
  return true
}

// Elimina una venta por completo (solo Administrador). Si ya estaba anulada, su stock ya fue devuelto y no se repone otra vez.
async function eliminarVentaDb(id){
  const [{data:vt},{data:items}]=await Promise.all([
    sb.from('ventas').select('*').eq('id',id).single(),
    sb.from('venta_items').select('*').eq('venta_id',id)
  ])
  if(!vt){toast('error','No se encontró la venta');return false}
  const yaAnulada=vt.estado_pago==='anulada'
  const {error:e1}=await sb.from('venta_items').delete().eq('venta_id',id)
  if(e1){toast('error','No se pudo eliminar: '+e1.message);return false}
  const {error:e2}=await sb.from('ventas').delete().eq('id',id)
  if(e2){toast('error','No se pudo eliminar: '+e2.message);return false}
  if(!yaAnulada)await restituirStockVenta(items)
  await auditar({tipo:'eliminacion',referencia_id:id,descripcion:'Venta '+fmtVentaRow(vt)+' eliminada · total $'+Number(vt.total||0).toFixed(2)+(yaAnulada?'':' · stock restaurado'),motivo:MOTIVO_ADMIN})
  cacheInvalidate('ventas');cacheInvalidate('productos');cacheInvalidate('insumos')
  toast('warn','Venta eliminada'+(yaAnulada?'':' · stock restaurado')+' 🗑')
  return true
}

window.modalAnularVenta=function(id){
  if(isSuperUser()){
    modalAccionSuperUser({
      titulo:'⚡ Venta — acción rápida',
      onAnular:async function(){ if(await anularVentaDb(id,MOTIVO_ADMIN)){cerrarModal();renderVentas()} },
      onEliminar:async function(){ if(await eliminarVentaDb(id)){cerrarModal();renderVentas()} }
    })
    return
  }
  pedirConfirmacionSegura({
    titulo:'🚫 Anular venta',
    descripcion:'Se devuelve el stock. La venta queda en el historial como anulada (por ejemplo 45A) y su número queda libre para la próxima venta.',
    etiquetaMotivo:'Motivo de anulación',
    sugerencias:['Venta de prueba','Cliente arrepentido','Producto equivocado','Error de carga'],
    onConfirm:async(motivo)=>{ if(await anularVentaDb(id,motivo)){cerrarModal();renderVentas()} }
  })
}

window.modalModificarVenta=function(id){
  pedirConfirmacionSegura({
    titulo:'✏️ Modificar venta',
    descripcion:'Vas a poder editar cliente, fecha, items (agregar/quitar), precios, método y estado de pago — igual que al cargar una venta nueva.',
    etiquetaMotivo:'Motivo de modificación',
    onConfirm:async(motivo)=>{
      const [{data:vt},{data:items},{data:prods},{data:ins},{data:clis},{data:vars}]=await Promise.all([
        sb.from('ventas').select('*').eq('id',id).single(),
        sb.from('venta_items').select('*').eq('venta_id',id),
        sb.from('productos').select('id,nombre,precio_venta,precio_sugerido,stock').eq('activo',true).order('nombre'),
        sb.from('insumos').select('id,nombre,ppu,stock').eq('activo',true).order('nombre'),
        sb.from('clientes').select('id,nombre,apellido,dni,telefono').order('nombre'),
        sb.from('producto_variedades').select('id,producto_id,nombre,stock').order('nombre')
      ])
      if(vt.estado_pago==='anulada'){toast('warn','No se puede modificar una venta anulada');return}
      window._variedadesPorProducto={}
      ;(vars||[]).forEach(vv=>{(window._variedadesPorProducto[vv.producto_id]=window._variedadesPorProducto[vv.producto_id]||[]).push(vv)})
      window._itemsOriginales=items||[]
      window._cliCache=clis||[]
      window._vitems=(items||[]).map(i=>({
        tipo:i.tipo,
        id:i.producto_id||i.insumo_id||null,
        nombre:i.nombre_item,
        cant:i.cantidad,
        precio_sugerido:Number(i.precio_sugerido)||0,
        precio_unitario:Number(i.precio_unitario)||0,
        subtotal:Number(i.subtotal)||0,
        diferencia:Number(i.diferencia)||0,
        variedad_id:i.variedad_id||null,
        variedad_nombre:i.variedad_nombre||null
      }))
      const fechaVal=vt.created_at?new Date(vt.created_at).toISOString().split('T')[0]:new Date().toISOString().split('T')[0]
      const cliObj=vt.cliente_id?(clis||[]).find(c=>c.id===vt.cliente_id):null
      const cliNombreMostrado=cliObj?(cliObj.nombre+' '+(cliObj.apellido||'')):(vt.cliente_libre||'Consumidor Final')
      abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
        <div class="modal-title">✏️ Modificar venta ${fmtVentaRow(vt)}</div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:14px">Motivo: ${motivo}</div>
        <div class="form-group"><label class="form-label">Fecha</label><input class="form-input" id="vt-fecha" type="date" value="${fechaVal}"></div>
        <div class="form-group"><label class="form-label">Cliente (opcional)</label>
          <div class="searchsel" id="vt-cli-wrap">
            <input class="searchsel-input" id="vt-cli-search" placeholder="Buscar por nombre, DNI o teléfono..." autocomplete="off" value="${cliNombreMostrado.replace(/"/g,'&quot;')}" oninput="filtrarCliente()" onfocus="filtrarCliente()">
            <input type="hidden" id="vt-cli" value="${vt.cliente_id||''}">
            <div class="searchsel-list" id="vt-cli-list"></div>
          </div>
          <input class="form-input" id="vt-cli-libre" placeholder="O escribí el nombre si no está en la lista..." style="margin-top:8px;display:${vt.cliente_id?'none':'block'}" value="${!vt.cliente_id?(vt.cliente_libre||'').replace(/"/g,'&quot;'):''}">
        </div>
        <div class="section-title">Agregar items</div>
        <div class="form-group"><label class="form-label">Tipo</label>
          <select class="form-select" id="vt-tipo" onchange='toggleVentaTipo(${JSON.stringify(prods)},${JSON.stringify(ins)})'>
            <option value="producto">Producto terminado</option><option value="insumo">Insumo / Fórmula</option><option value="libre">Otro (nombre libre)</option>
          </select></div>
        <div class="form-group" id="vt-item-wrap"><select class="form-select" id="vt-item" onchange="actualizarVarVenta()">${prods?.map(p=>'<option value="'+p.id+'" data-precio="'+p.precio_venta+'" data-sug="'+p.precio_sugerido+'" data-nom="'+p.nombre+'">'+p.nombre+' — $'+Number(p.precio_venta).toFixed(2)+'</option>').join('')}</select></div>
        <div class="form-group" id="vt-var-wrap" style="display:none"><label class="form-label">Variedad / Aroma</label><select class="form-select" id="vt-var"></select></div>
        <div class="form-group" id="vt-libre-wrap" style="display:none"><label class="form-label">Nombre del producto</label><input class="form-input" id="vt-libre-nombre" placeholder="Ej: Vela artesanal"></div>
        <div class="grid-2" style="margin-bottom:14px">
          <div class="form-group" style="margin-bottom:0"><label class="form-label">Cantidad</label><input class="form-input" id="vt-cant" type="number" value="1" min="1"></div>
          <div class="form-group" style="margin-bottom:0"><label class="form-label" id="vt-precio-label">Precio unit. (vacío=lista)</label><input class="form-input" id="vt-precio" type="number" placeholder="Automático"></div>
        </div>
        <button class="btn btn-ghost btn-sm" style="margin-bottom:16px" onclick='addItemVenta(${JSON.stringify(prods)},${JSON.stringify(ins)})'>+ Agregar item</button>
        <div id="vt-items"></div>
        <div class="form-group"><label class="form-label">Método de pago</label><select class="form-select" id="vt-met">${['Efectivo','Transferencia','Tarjeta','Otro'].map(m=>'<option'+(m===vt.metodo_pago?' selected':'')+'>'+m+'</option>').join('')}</select></div>
        <div class="form-group"><label class="form-label">Estado de pago</label><select class="form-select" id="vt-est" onchange="toggleParcial()">
          <option value="pagado"${vt.estado_pago==='pagado'?' selected':''}>Pagado</option>
          <option value="parcial"${vt.estado_pago==='parcial'?' selected':''}>Pago parcial</option>
          <option value="debe"${vt.estado_pago==='debe'?' selected':''}>Debe</option>
        </select></div>
        <div id="vt-parcial" style="display:${vt.estado_pago==='parcial'?'block':'none'}"><div class="form-group"><label class="form-label">Monto pagado</label><input class="form-input" id="vt-mpagado" type="number" value="${vt.monto_pagado||0}" placeholder="0"></div></div>
        <div class="form-group"><label class="form-label">Notas</label><input class="form-input" id="vt-notas" value="${(vt.notas||'').replace(/"/g,'&quot;')}" placeholder="Opcional"></div>
        <div id="vt-total" style="text-align:right;font-size:20px;font-weight:700;color:var(--accent2);margin-bottom:16px"></div>
        <button class="btn btn-primary" onclick="guardarModificacionVenta('${id}','${motivo.replace(/'/g,"\\'")}')">💾 Guardar cambios</button>
        <button class="btn btn-ghost" style="margin-top:8px" onclick="cerrarModal()">Cancelar</button>`)
      document.addEventListener('click', cerrarSearchselFuera)
      renderItemsVenta()
      actualizarVarVenta()
    }
  })
}

window.guardarModificacionVenta=async function(ventaId,motivo){
  const items=window._vitems
  if(!items||!items.length){toast('error','Agrega al menos un item');return}
  const itemsViejos=window._itemsOriginales||[]
  const total=items.reduce((a,i)=>a+i.subtotal,0)

  // 1. Armar los items nuevos (sin tocar la base todavía)
  const itemsRows=[]
  for(const i of items){
    let costoBase=0,moMonto=0,gananciaMonto=0,envasadoMonto=0,envaseCosto=0,etiquetaCosto=0,otrosCosto=0
    if(i.tipo==='producto'){
      const [{data:p},{data:otrosDet}]=await Promise.all([
        sb.from('productos').select('costo,mo_pct,ganancia_pct,envasado_pct,insumos!envase_id(ppu),insumos_etiqueta:insumos!etiqueta_id(ppu),insumos_etiqueta_trasera:insumos!etiqueta_trasera_id(ppu)').eq('id',i.id).single(),
        sb.from('producto_otros').select('cantidad,insumos(ppu)').eq('producto_id',i.id)
      ])
      if(p){
        costoBase=Number(p.costo||0)*i.cant
        moMonto=costoBase*(Number(p.mo_pct||0)/100)
        gananciaMonto=costoBase*(Number(p.ganancia_pct||0)/100)
        const baseEnv=costoBase+moMonto+gananciaMonto
        envasadoMonto=baseEnv*(Number(p.envasado_pct||0)/100)
        envaseCosto=Number(p.insumos?.ppu||0)*i.cant
        etiquetaCosto=(Number(p.insumos_etiqueta?.ppu||0)+Number(p.insumos_etiqueta_trasera?.ppu||0))*i.cant
        otrosCosto=(otrosDet||[]).reduce((a,o)=>a+Number(o.insumos?.ppu||0)*Number(o.cantidad||1),0)*i.cant
      }
    }
    itemsRows.push({venta_id:ventaId,tipo:i.tipo,producto_id:i.tipo==='producto'?i.id:null,insumo_id:i.tipo==='insumo'?i.id:null,variedad_id:i.variedad_id||null,variedad_nombre:i.variedad_nombre||null,nombre_item:i.nombre,cantidad:i.cant,precio_sugerido:i.precio_sugerido,precio_unitario:i.precio_unitario,subtotal:i.subtotal,diferencia:i.diferencia,costo_base:costoBase,mo_monto:moMonto,ganancia_monto:gananciaMonto,envasado_monto:envasadoMonto,envase_costo:envaseCosto,etiqueta_costo:etiquetaCosto,otros_costo:otrosCosto})
  }

  // 2. Insertar los items nuevos PRIMERO. Si algo falla acá, no se tocó nada de lo existente.
  const {error:errIns}=await sb.from('venta_items').insert(itemsRows)
  if(errIns){
    toast('error','No se pudo guardar la modificación: '+(errIns.message||'error al insertar items'))
    return
  }

  // 3. Recién ahora borrar los items viejos (por id, no por venta_id, para no tocar los recién insertados)
  const idsViejos=itemsViejos.map(i=>i.id).filter(Boolean)
  if(idsViejos.length){
    const {error:errDel}=await sb.from('venta_items').delete().in('id',idsViejos)
    if(errDel)toast('warn','Los items nuevos se guardaron, pero no se pudieron borrar los anteriores — revisar manualmente')
  }

  // 4. Revertir el stock que había consumido la venta original
  for(const i of itemsViejos){
    if(i.tipo==='producto'&&i.producto_id){
      const {data:p}=await sb.from('productos').select('stock').eq('id',i.producto_id).single()
      if(p)await sb.from('productos').update({stock:p.stock+i.cantidad}).eq('id',i.producto_id)
      if(i.variedad_id){
        const {data:vr}=await sb.from('producto_variedades').select('stock').eq('id',i.variedad_id).single()
        if(vr)await sb.from('producto_variedades').update({stock:vr.stock+i.cantidad}).eq('id',i.variedad_id)
      }
    }else if(i.tipo==='insumo'&&i.insumo_id){
      const {data:ins}=await sb.from('insumos').select('stock,stock_minimo,ppu').eq('id',i.insumo_id).single()
      if(ins&&!esIlimitado(ins))await sb.from('insumos').update({stock:ins.stock+i.cantidad}).eq('id',i.insumo_id)
    }
  }

  // 5. Descontar el stock según los items nuevos
  for(const i of items){
    if(i.tipo==='producto'){
      const {data:p}=await sb.from('productos').select('stock').eq('id',i.id).single()
      if(p)await sb.from('productos').update({stock:Math.max(0,p.stock-i.cant)}).eq('id',i.id)
      if(i.variedad_id){
        const {data:vr}=await sb.from('producto_variedades').select('stock').eq('id',i.variedad_id).single()
        if(vr)await sb.from('producto_variedades').update({stock:Math.max(0,vr.stock-i.cant)}).eq('id',i.variedad_id)
      }
    }else if(i.tipo==='insumo'){
      const {data:ins}=await sb.from('insumos').select('stock,stock_minimo,ppu').eq('id',i.id).single()
      if(ins&&!esIlimitado(ins))await sb.from('insumos').update({stock:Math.max(0,ins.stock-i.cant)}).eq('id',i.id)
    }
  }

  // 6. Actualizar cabecera de la venta con todo lo editable
  const est=document.getElementById('vt-est').value
  const mpagado=est==='pagado'?total:est==='parcial'?n('vt-mpagado'):0
  const fechaVal=document.getElementById('vt-fecha')?.value
  const fechaVenta=fechaVal?new Date(fechaVal+'T12:00:00').toISOString():undefined
  const cliId=document.getElementById('vt-cli').value||null
  const cliLibre=v('vt-cli-libre')
  const notasBase=v('vt-notas')
  const notasNuevas=notasBase+(notasBase?' | ':'')+'Mod: '+motivo
  const updateData={total,subtotal:total,metodo_pago:document.getElementById('vt-met').value,estado_pago:est,monto_pagado:mpagado,saldo_pendiente:total-mpagado,notas:notasNuevas,cliente_id:cliId,cliente_libre:!cliId?(cliLibre||'Consumidor Final'):null}
  if(fechaVenta)updateData.created_at=fechaVenta
  const {error:errUpd}=await sb.from('ventas').update(updateData).eq('id',ventaId)
  if(errUpd)toast('warn','Los items se guardaron pero no se pudo actualizar la cabecera de la venta (total/pago) — revisar manualmente')
  await auditar({tipo:'modificacion_venta',referencia_id:ventaId,descripcion:'Venta modificada',motivo})
  cacheInvalidate('productos');cacheInvalidate('insumos');cacheInvalidate('ventas')
  toast('success','Venta modificada · stock ajustado ✅')
  cerrarModal();renderVentas()
}

window.modalAnularCompra=function(id){
  if(isSuperUser()){
    modalAccionSuperUser({
      titulo:'⚡ Compra — acción rápida',
      onAnular:async function(){
        const {data:c}=await sb.from('compras').select('*,insumos(id,stock,stock_minimo)').eq('id',id).single()
        if(c.estado==='anulada'){toast('warn','Ya está anulada');return}
        if(c.tipo==='insumo'&&c.insumo_id&&c.insumos){
          const stockRestante=Math.max(0,c.insumos.stock-c.cantidad)
          await sb.from('insumos').update({stock:stockRestante,ppu:c.ppu_anterior||0}).eq('id',c.insumo_id)
        }
        await anularConOp('compras',id,{estado:'anulada',motivo_anulacion:MOTIVO_ADMIN,anulada_at:new Date().toISOString()})
        await auditar({tipo:'anulacion_compra',referencia_id:id,descripcion:'Compra anulada · stock restaurado',motivo:MOTIVO_ADMIN})
        cacheInvalidate('insumos');cacheInvalidate('compras')
        toast('success','Compra anulada · stock restaurado ✅')
        cerrarModal();renderCompras()
      },
      onEliminar:async function(){
        await sb.from('compras').delete().eq('id',id)
        await auditar({tipo:'eliminacion',referencia_id:id,descripcion:'Compra eliminada permanentemente (Administrador)',motivo:MOTIVO_ADMIN})
        cacheInvalidate('compras');cacheInvalidate('insumos')
        toast('warn','Compra eliminada permanentemente 🗑')
        cerrarModal();renderCompras()
      }
    })
    return
  }
  pedirConfirmacionSegura({
    titulo:'🚫 Anular compra',
    descripcion:'Se restará la cantidad comprada del stock y se restaurará el PPU anterior. La compra quedará como anulada.',
    onConfirm:async(motivo)=>{
      const {data:c}=await sb.from('compras').select('*,insumos(id,stock,stock_minimo)').eq('id',id).single()
      if(c.estado==='anulada'){toast('warn','Ya está anulada');return}
      if(c.tipo==='insumo'&&c.insumo_id&&c.insumos){
        const stockRestante=Math.max(0,c.insumos.stock-c.cantidad)
        await sb.from('insumos').update({stock:stockRestante,ppu:c.ppu_anterior||0}).eq('id',c.insumo_id)
      }
      await anularConOp('compras',id,{estado:'anulada',motivo_anulacion:motivo,anulada_at:new Date().toISOString()})
      await auditar({tipo:'anulacion_compra',referencia_id:id,descripcion:'Compra anulada · stock restaurado',motivo})
      cacheInvalidate('insumos');cacheInvalidate('compras')
      toast('success','Compra anulada · stock restaurado ✅')
      cerrarModal();renderCompras()
    }
  })
}

