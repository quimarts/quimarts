//@@ QuimArts · Ventas: nueva venta, comprobante (PDF y WhatsApp)
//@@ (archivo 09-ventas.js: se carga en orden, comparte el ámbito global con los demás)
async function renderVentas(){
  const {data}=await sb.from('ventas').select('*,clientes(nombre,apellido)').order('created_at',{ascending:false}).limit(30)
  document.getElementById('content').innerHTML=`
    <button class="btn btn-primary" style="margin-bottom:16px" onclick="modalNuevaVenta()">+ Nueva venta</button>
    <div class="card">${!data?.length?'<div class="loading">Sin ventas registradas</div>':data.map(vt=>{
      const cli=vt.clientes?vt.clientes.nombre+' '+(vt.clientes.apellido||''):(vt.cliente_libre||'Consumidor Final')
      const anulada=vt.estado_pago==='anulada'
      const est=anulada?'gray':vt.estado_pago==='pagado'?'green':vt.estado_pago==='parcial'?'warn':'danger'
      return'<div class="list-item" onclick="modalComprobante(\''+vt.id+'\')"><div class="list-item-left"><div class="list-item-title" style="'+(anulada?'text-decoration:line-through;color:var(--muted)':'')+'">'+fmtVentaRow(vt)+' · '+cli+'</div><div class="list-item-sub">'+new Date(vt.created_at).toLocaleDateString('es-AR')+(vt.operador?' · '+escHtml(vt.operador):'')+(anulada?' · ANULADA':'')+'</div></div><div class="list-item-right"><span style="font-weight:700;'+(anulada?'color:var(--muted)':'')+'">$'+Number(vt.total).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})+'</span><span class="badge badge-'+est+'">'+(anulada?'anulada':vt.estado_pago)+'</span></div></div>'
    }).join('')}</div>`
}
window.modalNuevaVenta=async function(){
  const [{data:prods},{data:ins},{data:clis},{data:vars}]=await Promise.all([
    sb.from('productos').select('id,nombre,precio_venta,precio_sugerido,stock').eq('activo',true).order('nombre'),
    sb.from('insumos').select('id,nombre,ppu,stock').eq('activo',true).order('nombre'),
    sb.from('clientes').select('id,nombre,apellido,dni,telefono').order('nombre'),
    sb.from('producto_variedades').select('id,producto_id,nombre,stock').order('nombre')
  ])
  window._variedadesPorProducto={}
  ;(vars||[]).forEach(v=>{(window._variedadesPorProducto[v.producto_id]=window._variedadesPorProducto[v.producto_id]||[]).push(v)})
  const hoy=new Date().toISOString().split('T')[0]
  window._vitems=[];window._cliSeleccionado=null;window._cliCache=clis||[]
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">💰 Nueva venta</div>
    <div class="form-group"><label class="form-label">Fecha</label><input class="form-input" id="vt-fecha" type="date" value="${hoy}"></div>
    <div class="form-group"><label class="form-label">Cliente (opcional)</label>
      <div class="searchsel" id="vt-cli-wrap">
        <input class="searchsel-input" id="vt-cli-search" placeholder="Buscar por nombre, DNI o teléfono..." autocomplete="off" oninput="filtrarCliente()" onfocus="filtrarCliente()">
        <input type="hidden" id="vt-cli">
        <div class="searchsel-list" id="vt-cli-list"></div>
      </div>
      <input class="form-input" id="vt-cli-libre" placeholder="O escribí el nombre si no está en la lista..." style="margin-top:8px">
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
    <div class="form-group"><label class="form-label">Método de pago</label><select class="form-select" id="vt-met"><option>Efectivo</option><option>Transferencia</option><option>Tarjeta</option><option>Otro</option></select></div>
    <div class="form-group"><label class="form-label">Estado de pago</label><select class="form-select" id="vt-est" onchange="toggleParcial()"><option value="pagado">Pagado</option><option value="parcial">Pago parcial</option><option value="debe">Debe</option></select></div>
    <div id="vt-parcial" style="display:none"><div class="form-group"><label class="form-label">Monto pagado</label><input class="form-input" id="vt-mpagado" type="number" placeholder="0"></div></div>
    <div class="form-group"><label class="form-label">Notas</label><input class="form-input" id="vt-notas" placeholder="Opcional"></div>
    <div id="vt-total" style="text-align:right;font-size:20px;font-weight:700;color:var(--accent2);margin-bottom:16px"></div>
    <button class="btn btn-success" onclick="cerrarVenta()">🧾 Cerrar venta</button>`)
  document.addEventListener('click', cerrarSearchselFuera)
  actualizarVarVenta()
}

window.filtrarCliente=function(){
  const q=(document.getElementById('vt-cli-search').value||'').toLowerCase()
  const todos=window._cliCache||[]
  const filtrados=q?todos.filter(c=>{
    const nom=(c.nombre+' '+(c.apellido||'')).toLowerCase()
    const dni=(c.dni||'').toLowerCase()
    const tel=(c.telefono||'').toLowerCase()
    return nom.includes(q)||dni.includes(q)||tel.includes(q)
  }):todos
  const list=document.getElementById('vt-cli-list')
  const opts=[{id:'',label:'Consumidor Final',sub:''},...filtrados.map(c=>({id:c.id,label:c.nombre+' '+(c.apellido||''),sub:[c.dni?'DNI '+c.dni:'',c.telefono||''].filter(Boolean).join(' · ')}))]
  list.innerHTML=opts.map(o=>`<div class="searchsel-opt" onclick="seleccionarCliente('${o.id}','${(o.label).replace(/'/g,"\\'")}')"><div style="font-size:14px">${o.label}</div>${o.sub?'<div style="font-size:11px;color:var(--muted)">'+o.sub+'</div>':''}</div>`).join('')||'<div class="searchsel-empty">Sin resultados</div>'
  list.classList.add('open')
}
window.seleccionarCliente=function(id,nombre){
  document.getElementById('vt-cli').value=id
  document.getElementById('vt-cli-search').value=id?nombre:'Consumidor Final'
  document.getElementById('vt-cli-libre').style.display=id?'none':'block'
  document.getElementById('vt-cli-list').classList.remove('open')
}
window.toggleVentaTipo=function(prods,ins){
  const tipo=document.getElementById('vt-tipo').value
  const itemWrap=document.getElementById('vt-item-wrap')
  const libreWrap=document.getElementById('vt-libre-wrap')
  const varWrap=document.getElementById('vt-var-wrap')
  const precioLabel=document.getElementById('vt-precio-label')
  if(tipo==='libre'){
    itemWrap.style.display='none'
    varWrap.style.display='none'
    libreWrap.style.display='block'
    precioLabel.textContent='Precio unit. (obligatorio)'
    return
  }
  itemWrap.style.display='block'
  libreWrap.style.display='none'
  precioLabel.textContent='Precio unit. (vacío=lista)'
  const items=tipo==='producto'?prods:ins
  document.getElementById('vt-item').innerHTML=items?.map(i=>{const precio=tipo==='producto'?i.precio_venta:i.ppu;const nom=i.nombre;return'<option value="'+i.id+'" data-precio="'+precio+'" data-sug="'+(tipo==='producto'?i.precio_sugerido:precio)+'" data-nom="'+nom+'">'+nom+' — $'+Number(precio).toFixed(2)+'</option>'}).join('')||''
  actualizarVarVenta()
}
window.actualizarVarVenta=function(){
  const tipo=document.getElementById('vt-tipo')?.value
  const varWrap=document.getElementById('vt-var-wrap')
  const varSel=document.getElementById('vt-var')
  if(!varWrap||!varSel)return
  if(tipo!=='producto'){varWrap.style.display='none';varSel.innerHTML='';return}
  const sel=document.getElementById('vt-item')
  const prodId=sel?.value
  const vars=(window._variedadesPorProducto||{})[prodId]||[]
  if(!vars.length){varWrap.style.display='none';varSel.innerHTML='';return}
  varSel.innerHTML='<option value="">Seleccioná una variedad...</option>'+vars.map(v=>'<option value="'+v.id+'" data-nom="'+v.nombre+'">'+v.nombre+' (stock: '+v.stock+')</option>').join('')
  varWrap.style.display='block'
}
window.toggleParcial=function(){document.getElementById('vt-parcial').style.display=document.getElementById('vt-est').value==='parcial'?'block':'none'}
window.addItemVenta=function(prods,ins){
  const tipo=document.getElementById('vt-tipo').value
  const cant=parseFloat(document.getElementById('vt-cant').value)||1
  const precioInputRaw=document.getElementById('vt-precio').value
  const precioInput=parseFloat(precioInputRaw)

  if(tipo==='libre'){
    const nombreLibre=v('vt-libre-nombre')
    if(!nombreLibre){toast('error','Ingresá el nombre del producto');return}
    if(precioInputRaw===''||isNaN(precioInput)){toast('error','Ingresá un precio');return}
    const existe=window._vitems.find(i=>i.tipo==='libre'&&i.nombre===nombreLibre&&i.precio_unitario===precioInput)
    if(existe){
      existe.cant+=cant
      existe.subtotal=existe.cant*existe.precio_unitario
      existe.diferencia=0
    }else{
      window._vitems.push({tipo:'libre',id:null,nombre:nombreLibre,cant,precio_sugerido:precioInput,precio_unitario:precioInput,subtotal:cant*precioInput,diferencia:0,variedad_id:null,variedad_nombre:null})
    }
    document.getElementById('vt-libre-nombre').value=''
    document.getElementById('vt-precio').value=''
    renderItemsVenta()
    return
  }

  const sel=document.getElementById('vt-item')
  const opt=sel.options[sel.selectedIndex]
  if(!opt?.value){toast('error','Seleccioná un item');return}

  let variedadId=null,variedadNombre=null
  if(tipo==='producto'){
    const vars=(window._variedadesPorProducto||{})[opt.value]||[]
    if(vars.length){
      const varSel=document.getElementById('vt-var')
      variedadId=varSel?.value||''
      if(!variedadId){toast('error','Seleccioná la variedad/aroma');return}
      variedadNombre=varSel.options[varSel.selectedIndex].dataset.nom
    }
  }

  const precioSug=parseFloat(opt.dataset.sug)||0
  const precioUnit=(precioInputRaw!==''&&!isNaN(precioInput))?precioInput:(parseFloat(opt.dataset.precio)||0)   // 0 es un precio válido (regalo/cambio); solo el campo vacío usa el precio de lista
  const nombreBase=opt.dataset.nom||opt.text
  const nombreFinal=variedadNombre?nombreBase+' — '+variedadNombre:nombreBase
  // Si ya existe el mismo item, misma variedad y mismo precio, sumar cantidad
  const existe=window._vitems.find(i=>i.id===opt.value&&i.precio_unitario===precioUnit&&(i.variedad_id||null)===(variedadId||null))
  if(existe){
    existe.cant+=cant
    existe.subtotal=existe.cant*existe.precio_unitario
    existe.diferencia=(existe.precio_unitario-existe.precio_sugerido)*existe.cant
  }else{
    window._vitems.push({tipo,id:opt.value,nombre:nombreFinal,cant,precio_sugerido:precioSug,precio_unitario:precioUnit,subtotal:cant*precioUnit,diferencia:(precioUnit-precioSug)*cant,variedad_id:variedadId||null,variedad_nombre:variedadNombre||null})
  }
  renderItemsVenta()
}
function renderItemsVenta(){
  const items=window._vitems
  const total=items.reduce((a,i)=>a+i.subtotal,0)
  document.getElementById('vt-items').innerHTML=items.length?'<div class="card" style="margin-bottom:12px">'+items.map((i,idx)=>`
    <div class="list-item" style="cursor:default;gap:6px">
      <div class="list-item-left" style="flex:1">
        <div class="list-item-title">${i.nombre}</div>
        <div class="list-item-sub">x${i.cant} · $${Number(i.precio_unitario).toFixed(2)} c/u</div>
      </div>
      <div class="list-item-right" style="align-items:center;gap:8px">
        <span style="font-weight:700">$${i.subtotal.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}</span>
        <div style="display:flex;gap:4px">
          <button onclick="cambiarCantItem(${idx},-1)" style="background:var(--border);border:none;color:var(--text);border-radius:4px;width:22px;height:22px;cursor:pointer;font-size:14px;line-height:1">−</button>
          <button onclick="cambiarCantItem(${idx},1)" style="background:var(--border);border:none;color:var(--text);border-radius:4px;width:22px;height:22px;cursor:pointer;font-size:14px;line-height:1">+</button>
          <button onclick="window._vitems.splice(${idx},1);renderItemsVenta()" style="background:none;border:none;color:var(--danger);cursor:pointer;font-size:12px;padding:2px 4px">✕</button>
        </div>
      </div>
    </div>`).join('')+'</div>':''
  document.getElementById('vt-total').textContent=items.length?'Total: $'+total.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}):''
}
window.cambiarCantItem=function(idx,delta){
  const i=window._vitems[idx]
  if(!i)return
  i.cant=Math.max(1,i.cant+delta)
  i.subtotal=i.cant*i.precio_unitario
  i.diferencia=(i.precio_unitario-i.precio_sugerido)*i.cant
  renderItemsVenta()
}
window.cerrarVenta=async function(){
  const items=window._vitems;if(!items.length){toast('error','Agrega al menos un item');return}
  const total=items.reduce((a,i)=>a+i.subtotal,0)
  const est=document.getElementById('vt-est').value
  const mpagado=est==='pagado'?total:est==='parcial'?n('vt-mpagado'):0
  const fechaVal=document.getElementById('vt-fecha')?.value
  const fechaVenta=fechaVal?new Date(fechaVal+'T12:00:00').toISOString():new Date().toISOString()
  const cliId=document.getElementById('vt-cli').value||null,cliLibre=v('vt-cli-libre')
  const {data:vt,error}=await insConOp('ventas',{cliente_id:cliId,cliente_libre:!cliId?(cliLibre||'Consumidor Final'):null,total,subtotal:total,metodo_pago:document.getElementById('vt-met').value,estado_pago:est,monto_pagado:mpagado,saldo_pendiente:total-mpagado,notas:v('vt-notas'),created_at:fechaVenta},true)
  if(error){toast('error','Error al guardar venta');return}
  // Para cada ítem de tipo producto, traer el desglose de costos guardado en el producto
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
    itemsRows.push({venta_id:vt.id,tipo:i.tipo,producto_id:i.tipo==='producto'?i.id:null,insumo_id:i.tipo==='insumo'?i.id:null,variedad_id:i.variedad_id||null,variedad_nombre:i.variedad_nombre||null,nombre_item:i.nombre,cantidad:i.cant,precio_sugerido:i.precio_sugerido,precio_unitario:i.precio_unitario,subtotal:i.subtotal,diferencia:i.diferencia,costo_base:costoBase,mo_monto:moMonto,ganancia_monto:gananciaMonto,envasado_monto:envasadoMonto,envase_costo:envaseCosto,etiqueta_costo:etiquetaCosto,otros_costo:otrosCosto})
  }
  // Los ítems se guardan revisando el resultado: si falta alguna columna en la base se reintenta sin ella; si igual falla,
  // se deshace la venta (para que nunca quede una venta con total pero sin ítems) y se conserva lo cargado en pantalla
  let filasIt=itemsRows,errIt=null
  for(let intento=0;intento<8;intento++){
    const r=await sb.from('venta_items').insert(filasIt)
    errIt=r.error
    if(!errIt)break
    const m=String(errIt.message||'').match(/'([a-z_]+)' column/i)||String(errIt.message||'').match(/column "?([a-z_]+)"?.*does not exist/i)
    if(!m||!(m[1] in filasIt[0]))break
    filasIt=filasIt.map(f=>{const g={...f};delete g[m[1]];return g})
  }
  if(errIt){
    await sb.from('ventas').delete().eq('id',vt.id)
    toast('error','No se pudieron guardar los ítems, la venta no se registró: '+(errIt.message||'error')+'. Reintentá; lo cargado sigue en pantalla.')
    return
  }
  for(const i of items){
    if(i.tipo==='producto'){
      const {data:p}=await sb.from('productos').select('stock').eq('id',i.id).single()
      await sb.from('productos').update({stock:Math.max(0,p.stock-i.cant)}).eq('id',i.id)
      if(i.variedad_id){
        const {data:vr}=await sb.from('producto_variedades').select('stock').eq('id',i.variedad_id).single()
        if(vr)await sb.from('producto_variedades').update({stock:Math.max(0,vr.stock-i.cant)}).eq('id',i.variedad_id)
      }
    }else if(i.tipo==='insumo'){
      const {data:ins}=await sb.from('insumos').select('stock,stock_minimo,ppu').eq('id',i.id).single()
      if(!esIlimitado(ins))await sb.from('insumos').update({stock:Math.max(0,ins.stock-i.cant)}).eq('id',i.id)
    }
    // tipo 'libre': sin movimiento de stock
  }
  toast('success','Venta '+fmtVenta(vt.numero)+' — $'+total.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})+' ✅')
  cerrarModal();setTimeout(()=>modalComprobante(vt.id),300)
}
window.modalComprobante=async function(id){
  const [{data:vt},{data:items}]=await Promise.all([
    sb.from('ventas').select('*,clientes(nombre,apellido,cuit_cuil,telefono,dni,direccion)').eq('id',id).single(),
    sb.from('venta_items').select('*').eq('venta_id',id)
  ])
  const cli=vt.clientes?vt.clientes.nombre+' '+(vt.clientes.apellido||''):(vt.cliente_libre||'Consumidor Final')
  const fecha=new Date(vt.created_at).toLocaleDateString('es-AR',{day:'2-digit',month:'long',year:'numeric'})
  const num=fmtVentaRow(vt)
  const anulada=vt.estado_pago==='anulada'
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">🧾 Comprobante ${num}${anulada?' <span style="color:var(--danger);font-size:13px">ANULADA</span>':''}</div>
    ${anulada&&vt.motivo_anulacion?`<div style="background:rgba(224,92,92,.1);border:1px solid var(--danger);border-radius:8px;padding:10px;margin-bottom:14px;font-size:12px;color:var(--danger)">⚠️ Motivo de anulación: ${escHtml(vt.motivo_anulacion)}${vt.anulada_por?'<br>Anulada por: '+escHtml(vt.anulada_por):''}</div>`:''}
    <div class="card" style="margin-bottom:14px">
      <div class="list-item" style="cursor:default"><span style="color:var(--label)">Cliente</span><strong>${cli}</strong></div>
      <div class="list-item" style="cursor:default"><span style="color:var(--label)">Fecha</span><span>${fecha}</span></div>
      ${vt.operador?`<div class="list-item" style="cursor:default"><span style="color:var(--label)">Operador</span><span>${escHtml(nombreOp(vt.operador))}</span></div>`:''}
      <div class="list-item" style="cursor:default"><span style="color:var(--label)">Pago</span><span>${vt.metodo_pago} · <span class="badge badge-${anulada?'gray':vt.estado_pago==='pagado'?'green':vt.estado_pago==='parcial'?'warn':'danger'}">${vt.estado_pago}</span></span></div>
      ${items.map(i=>'<div class="list-item" style="cursor:default"><span>'+i.nombre_item+' x'+i.cantidad+'</span><strong>$'+Number(i.subtotal).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})+'</strong></div>').join('')}
      <div class="list-item" style="cursor:default;border-top:1px solid var(--border)"><strong>Total</strong><strong style="color:var(--accent2);font-size:18px">$${Number(vt.total).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong></div>
      ${vt.saldo_pendiente>0?'<div class="list-item" style="cursor:default"><span style="color:var(--danger)">Saldo pendiente</span><strong style="color:var(--danger)">$'+Number(vt.saldo_pendiente).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})+'</strong></div>':''}
    </div>
    <button class="btn btn-success" style="width:100%;margin-bottom:8px" onclick="generarComprobantePDF('${id}')">📄 Descargar / Compartir PDF</button>
    ${waNumero(vt.clientes?.telefono)?`<button class="btn btn-ghost" style="width:100%;margin-bottom:8px;border-color:rgba(37,211,102,.5);color:#25d366" onclick="enviarComprobanteWA()">💬 Enviar por WhatsApp a ${escHtml(vt.clientes.nombre)}</button>`:''}
    ${!anulada?`
    <div class="btn-row" style="margin-top:8px">
      <button class="btn btn-ghost" style="flex:1" onclick="modalModificarVenta('${id}')">✏️ Modificar</button>
      <button class="btn btn-danger" style="flex:1" onclick="modalAnularVenta('${id}')">🚫 Anular venta</button>
    </div>`:''}`)
  window._comprobanteData={vt,items,cli,fecha,num}
}

// Número de WhatsApp en formato internacional (Argentina por defecto): "+54 9 11 5906-4997", "11 5906-4997", "011 5906-4997"
function waNumero(tel){
  let d=String(tel||'').replace(/\D/g,'')
  if(!d)return null
  if(d.startsWith('00'))d=d.slice(2)
  if(d.startsWith('54')){ if(d.length===12)d='549'+d.slice(2) }       // 54 11 xxxx xxxx → 54 9 11 …
  else{ if(d.startsWith('0'))d=d.slice(1); if(d.length===10&&!d.startsWith('15'))d='549'+d }  // número local de 10 dígitos
  return /^\d{10,15}$/.test(d)&&(!d.startsWith('54')||d.length===13)?d:null
}
window.enviarComprobanteWA=function(){
  const {vt,items,cli,num}=window._comprobanteData||{}
  const nro=waNumero(vt?.clientes?.telefono)
  if(!nro){toast('error','El cliente no tiene un número de celular válido');return}
  const money=x=>'$'+Number(x).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})
  const lineas=(items||[]).map(i=>'• '+i.nombre_item+' x'+i.cantidad+' — '+money(i.subtotal))
  const estado=vt.estado_pago==='pagado'?'Pagado ✅':vt.estado_pago==='parcial'?'Pago parcial · saldo '+money(vt.saldo_pendiente):'Pendiente de pago · saldo '+money(vt.saldo_pendiente)
  const msg=['Hola '+(vt.clientes?.nombre||'')+'! Te paso el detalle de tu compra en QuimArts.','','Comprobante N° '+num,...lineas,'','*Total: '+money(vt.total)+'*',estado,'','¡Muchas gracias por tu compra!'].join('\n')
  window.open('https://wa.me/'+nro+'?text='+encodeURIComponent(msg),'_blank','noopener')
}
window.generarComprobantePDF=async function(id){
  const {vt,items,cli,fecha,num}=window._comprobanteData
  const {jsPDF}=window.jspdf
  const W=110
  const M=6
  const NEGRO=[0,0,0],GRIS=[110,110,110],ROJO=[180,0,0]

  // Columnas: CANT|DESCRIPCIÓN|P.UNIT|TOTAL
  const cCant=M         // x=6
  const cDesc=M+10      // x=16
  const cPunit=M+62     // x=68
  const cTotal=W-M      // x=104 (align right)
  const anchoDesc=cPunit-cDesc-2

  // Medimos primero cuántas líneas ocupa cada nombre (misma fuente que se usa al dibujar: 8pt bold)
  const medidor=new jsPDF({unit:'mm',format:[W,200]})
  medidor.setFontSize(8).setFont('helvetica','bold')
  const lineaAlto=4.2
  const itemLines=items.map(it=>medidor.splitTextToSize(it.nombre_item,anchoDesc))
  const altoItems=itemLines.reduce((a,lines)=>a+lines.length*lineaAlto+3,0)

  const altoBase=145
  const altoExtra=(vt.saldo_pendiente>0?14:0)+(vt.notas?10:0)
  const H=altoBase+altoItems+altoExtra
  const doc=new jsPDF({unit:'mm',format:[W,H],orientation:'portrait'})

  function lineaPunteada(y){doc.setDrawColor(...GRIS);doc.setLineWidth(0.2);doc.setLineDash([1,1],0);doc.line(M,y,W-M,y);doc.setLineDash([],0)}
  function lineaSolida(y,g=0.3){doc.setDrawColor(...NEGRO);doc.setLineWidth(g);doc.line(M,y,W-M,y)}

  doc.setFillColor(255,255,255);doc.rect(0,0,W,H,'F')

  let y=6

  // ── Leyenda superior ──
  doc.setFontSize(6).setFont('helvetica','bold').setTextColor(...GRIS)
  doc.text('COMPROBANTE NO VÁLIDO COMO FACTURA',W/2,y,{align:'center'});y+=6
  lineaPunteada(y);y+=6

  // ── Cabecera ──
  doc.setFontSize(12).setFont('helvetica','bold').setTextColor(...NEGRO)
  doc.text('QuimArts',W/2,y,{align:'center'});y+=5
  doc.setFontSize(8).setFont('helvetica','normal').setTextColor(...GRIS)
  doc.text('Productos de limpieza',W/2,y,{align:'center'});y+=8

  lineaPunteada(y);y+=5

  // ── Número y fecha ──
  doc.setFontSize(9).setFont('helvetica','bold').setTextColor(...NEGRO)
  doc.text('COMPROBANTE Nº '+num,M,y)
  doc.setFontSize(8).setFont('helvetica','normal').setTextColor(...GRIS)
  doc.text(fecha,W-M,y,{align:'right'});y+=5
  const hora=new Date(vt.created_at).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})
  doc.setFontSize(7).text('Hora: '+hora,M,y);y+=7

  lineaPunteada(y);y+=5

  // ── Cliente ──
  doc.setFontSize(8).setFont('helvetica','bold').setTextColor(...NEGRO)
  doc.text('Cliente:',M,y)
  doc.setFont('helvetica','normal')
  doc.text(cli,M+16,y);y+=5
  if(vt.operador){doc.setFont('helvetica','bold');doc.text('Operador:',M,y);doc.setFont('helvetica','normal');doc.text(String(nombreOp(vt.operador)),M+16,y);y+=5}
  const cd=vt.clientes
  if(cd){
    doc.setFontSize(7).setTextColor(...GRIS)
    if(cd.dni){doc.text('DNI: '+cd.dni,M,y);y+=4}
    if(cd.telefono){doc.text('Tel: '+cd.telefono,M,y);y+=4}
    if(cd.direccion){doc.text(cd.direccion,M,y);y+=4}
  }
  y+=3

  lineaPunteada(y);y+=4

  // ── Header columnas ──
  doc.setFontSize(7).setFont('helvetica','bold').setTextColor(...GRIS)
  doc.text('CANT',cCant,y)
  doc.text('DESCRIPCIÓN',cDesc,y)
  doc.text('P.UNIT',cPunit,y)
  doc.text('SUBTOTAL',cTotal,y,{align:'right'})
  y+=3
  lineaSolida(y,0.2);y+=4

  // ── Items ──
  items.forEach((it,idx)=>{
    const lines=itemLines[idx]
    doc.setFontSize(8).setFont('helvetica','normal').setTextColor(...NEGRO)
    doc.text(String(it.cantidad),cCant,y)
    doc.setFont('helvetica','bold')
    lines.forEach((line,li)=>doc.text(line,cDesc,y+li*lineaAlto))
    doc.setFont('helvetica','normal')
    doc.text('$'+Number(it.precio_unitario).toFixed(2),cPunit,y)
    doc.setFont('helvetica','bold')
    doc.text('$'+Number(it.subtotal).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}),cTotal,y,{align:'right'})
    y+=lines.length*lineaAlto+3
  })

  lineaSolida(y,0.5);y+=2
  lineaSolida(y,0.2);y+=6

  // ── Total ──
  doc.setFontSize(12).setFont('helvetica','bold').setTextColor(...NEGRO)
  doc.text('TOTAL',M,y)
  doc.text('$'+Number(vt.total).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}),W-M,y,{align:'right'});y+=9

  lineaSolida(y,0.2);y+=6

  // ── Pago ──
  doc.setFontSize(8).setFont('helvetica','normal').setTextColor(...NEGRO)
  doc.text(vt.metodo_pago,M,y)
  doc.text('$'+Number(vt.monto_pagado||vt.total).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}),W-M,y,{align:'right'});y+=6
  doc.setFont('helvetica','bold')
  doc.text('Estado: '+vt.estado_pago.toUpperCase(),M,y);y+=7

  if(vt.saldo_pendiente>0){
    doc.setTextColor(...ROJO).setFontSize(9)
    doc.text('Saldo pendiente:',M,y)
    doc.text('$'+Number(vt.saldo_pendiente).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}),W-M,y,{align:'right'});y+=8
    doc.setTextColor(...NEGRO)
  }

  if(vt.notas){
    lineaPunteada(y);y+=4
    doc.setFontSize(7).setFont('helvetica','italic').setTextColor(...GRIS)
    doc.text('Nota: '+vt.notas,M,y);y+=7
  }

  lineaPunteada(y);y+=5

  // ── Footer ──
  doc.setFontSize(7).setFont('helvetica','italic').setTextColor(...GRIS)
  doc.text('Muchas gracias por su compra',W/2,y,{align:'center'});y+=4
  doc.text('QuimArts · Productos de limpieza',W/2,y,{align:'center'});y+=6

  lineaPunteada(y);y+=5

  // ── Leyenda inferior ──
  doc.setFontSize(6).setFont('helvetica','bold').setTextColor(...GRIS)
  doc.text('COMPROBANTE NO VÁLIDO COMO FACTURA',W/2,y,{align:'center'})

  const nombrePdf='comprobante-'+num+'.pdf'
  // En el celular abre el menú de compartir con el PDF adjunto (WhatsApp, mail…); si no se puede, lo descarga
  try{
    const file=new File([doc.output('blob')],nombrePdf,{type:'application/pdf'})
    if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:'Comprobante '+num});return}
  }catch(e){if(e&&e.name==='AbortError')return}
  doc.save(nombrePdf)
  toast('success','PDF listo para compartir ✅')
}

