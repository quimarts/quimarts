//@@ QuimArts · Compras
//@@ (archivo 08-compras.js: se carga en orden, comparte el ámbito global con los demás)
async function renderCompras(){
  const c=document.getElementById('content');c.innerHTML=skeleton(4)
  let data=cacheGet('compras')
  if(!data){const r=await sb.from('compras').select('*,insumos(nombre)').order('created_at',{ascending:false}).limit(30);data=r.data;cacheSet('compras',data)}
  document.getElementById('content').innerHTML=`
    <button class="btn btn-primary" style="margin-bottom:16px" onclick="modalNuevaCompra()">+ Registrar compra</button>
    <div class="card">${!data?.length?'<div class="loading">Sin compras registradas</div>':data.map(c=>{const anulada=c.estado==='anulada';return'<div class="list-item"><div class="list-item-left"><div class="list-item-title" style="'+(anulada?'text-decoration:line-through;color:var(--muted)':'')+'">'+(c.tipo==='insumo'?(c.insumos?.nombre||'Insumo'):(c.descripcion||c.categoria_otro||'Gasto'))+'</div><div class="list-item-sub">'+(c.tipo==='insumo'?c.cantidad+' u · PPG/U $'+Number(c.ppu_nuevo).toFixed(2):c.categoria_otro||'')+' · '+(c.metodo_pago||'')+(c.operador?' · '+escHtml(c.operador):'')+(anulada?' · <span style="color:var(--danger)">ANULADA</span>':'')+'</div></div><div class="list-item-right" style="gap:8px"><span style="font-weight:700">$'+Number(c.monto_total).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})+'</span>'+(anulada?'<span class="badge badge-gray">anulada</span>':'<button class="btn btn-danger btn-sm" style="font-size:11px;padding:3px 8px" onclick="modalAnularCompra(\''+c.id+'\')">Anular</button>')+'</div></div>'}).join('')}</div>`
}
window.modalNuevaCompra=async function(){
  const provsC=await provLista()
  const {data:ins}=await sb.from('insumos').select('id,nombre,ppu,stock,stock_minimo,tipo').eq('activo',true).order('nombre')
  window._insumosCompra=ins||[]
  const hoy=new Date().toISOString().split('T')[0]
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">🛒 Nueva compra</div>
    <div class="form-group"><label class="form-label">Fecha</label><input class="form-input" id="co-fecha" type="date" value="${hoy}"></div>
    <div class="form-group"><label class="form-label">Tipo</label><select class="form-select" id="co-tipo" onchange="toggleCompra()"><option value="insumo">Insumo</option><option value="otro">Otro gasto</option></select></div>
    <div id="co-ins-fields">
      <div class="form-group"><label class="form-label">Insumo</label>
        <div class="searchsel" id="co-ins-wrap">
          <input class="searchsel-input" id="co-ins-search" placeholder="Buscar o escribir nombre nuevo..." autocomplete="off" oninput="filtrarCompraIns()" onfocus="filtrarCompraIns()">
          <input type="hidden" id="co-ins">
          <div class="searchsel-list" id="co-ins-list"></div>
        </div>
      </div>
      <div id="co-nuevo-ins" style="display:none">
        <div style="background:rgba(79,142,247,.08);border:1px solid rgba(79,142,247,.3);border-radius:8px;padding:10px;margin-bottom:12px;font-size:12px;color:var(--accent)">
          ✨ Insumo nuevo — se creará automáticamente al guardar
        </div>
        <div class="form-group"><label class="form-label">Tipo de insumo</label>
          <select class="form-select" id="co-nuevo-tipo">
            <option value="insumo">Insumo (materia prima)</option>
            <option value="envase">Envase</option>
            <option value="etiqueta">Etiqueta</option>
            <option value="otro">Otro</option>
          </select>
        </div>
      </div>
      <div class="grid-2">
        <div class="form-group"><label class="form-label">Volumen del bulto</label><input class="form-input" id="co-cant" type="number" placeholder="Ej: 5500" oninput="calcPPU('cant')"></div>
        <div class="form-group"><label class="form-label">Monto total ($)</label><input class="form-input" id="co-monto" type="number" placeholder="Ej: 65500" oninput="calcPPU('monto')"></div>
      </div>
      <div class="form-group"><label class="form-label">PPG/U <span style="color:var(--muted);font-size:11px">(o cargalo directo y calcula el monto)</span></label><input class="form-input" id="co-ppu" type="number" placeholder="Ej: 11.9" step="0.01" oninput="calcPPU('ppu')"></div>
      <div id="co-ppuprev" style="color:var(--accent2);font-size:13px;margin-bottom:14px;font-weight:600"></div>
    </div>
    <div id="co-otro-fields" style="display:none">
      <div class="form-group"><label class="form-label">Categoría</label><select class="form-select" id="co-cat"><option>Ferretería</option><option>Herramienta</option><option>Accesorio</option><option>Comida</option><option>Transporte</option><option>Otro</option></select></div>
      <div class="form-group"><label class="form-label">Descripción</label><input class="form-input" id="co-desc" placeholder="¿Qué compraste?"></div>
      <div class="form-group"><label class="form-label">Monto ($)</label><input class="form-input" id="co-monto-otro" type="number" placeholder="0"></div>
    </div>
    <div class="form-group"><label class="form-label">Proveedor <span style="color:var(--muted);font-size:12px">(elegí uno o escribí uno nuevo: se crea solo)</span></label><input class="form-input" id="co-prov" list="dl-prov" placeholder="Opcional" autocomplete="off"><datalist id="dl-prov">${provsC.map(p=>`<option value="${escHtml(p.nombre)}">`).join('')}</datalist></div>
    <div class="form-group"><label class="form-label">Método de pago</label><select class="form-select" id="co-met"><option>Efectivo</option><option>Transferencia</option><option>Tarjeta</option><option>Otro</option></select></div>
    <button class="btn btn-primary" onclick="guardarCompra()">Guardar compra</button>`)
  document.addEventListener('click', cerrarSearchselFuera)
}

window.filtrarCompraIns=function(){
  const q=(document.getElementById('co-ins-search').value||'').toLowerCase().trim()
  const ins=window._insumosCompra||[]
  const filtrados=q?ins.filter(i=>i.nombre.toLowerCase().includes(q)):ins
  const list=document.getElementById('co-ins-list')
  const opts=filtrados.map(i=>`<div class="searchsel-opt" onclick="seleccionarCompraIns('${i.id}','${i.nombre.replace(/'/g,"\\'")}','${i.stock}','${i.stock_minimo}','${i.ppu}')">
    <div style="font-size:14px">${i.nombre}</div>
    <div style="font-size:11px;color:var(--muted)">Stock: ${i.stock} u · PPG/U: $${Number(i.ppu).toFixed(2)}</div>
  </div>`).join('')
  // Opción de crear nuevo si no existe exactamente
  const esNuevo=q&&!ins.find(i=>i.nombre.toLowerCase()===q)
  const optNuevo=esNuevo?`<div class="searchsel-opt" style="color:var(--accent)" onclick="seleccionarCompraInsNuevo('${q.replace(/'/g,"\\'")}')">✨ Crear insumo nuevo: "<strong>${q}</strong>"</div>`:'';
  list.innerHTML=(optNuevo+opts)||'<div class="searchsel-empty">Sin resultados</div>'
  list.classList.add('open')
}
window.seleccionarCompraIns=function(id,nombre,stock,vol,ppu){
  document.getElementById('co-ins').value=id
  document.getElementById('co-ins-search').value=nombre
  document.getElementById('co-ins-list').classList.remove('open')
  document.getElementById('co-nuevo-ins').style.display='none'
  // Pre-llenar volumen si ya tiene
  if(vol&&vol!=='0')document.getElementById('co-cant').value=vol
}
window.seleccionarCompraInsNuevo=function(nombre){
  document.getElementById('co-ins').value='__nuevo__'
  document.getElementById('co-ins-search').value=nombre
  document.getElementById('co-ins-list').classList.remove('open')
  document.getElementById('co-nuevo-ins').style.display='block'
}
window.toggleCompra=function(){const t=document.getElementById('co-tipo').value;document.getElementById('co-ins-fields').style.display=t==='insumo'?'block':'none';document.getElementById('co-otro-fields').style.display=t==='otro'?'block':'none'}
window.calcPPU=function(origen){
  const cant=parseFloat(document.getElementById('co-cant')?.value)||0
  const monto=parseFloat(document.getElementById('co-monto')?.value)||0
  const ppu=parseFloat(document.getElementById('co-ppu')?.value)||0
  const prev=document.getElementById('co-ppuprev')
  if(origen==='cant'||origen==='monto'){
    // Volumen + Monto → PPU
    if(cant&&monto){
      const calc=(monto/cant)
      document.getElementById('co-ppu').value=calc.toFixed(2)
      if(prev)prev.textContent='PPG/U: $'+calc.toFixed(2)
    }
  }else if(origen==='ppu'){
    if(ppu&&cant){
      // PPU + Volumen → Monto
      const calc=ppu*cant
      document.getElementById('co-monto').value=calc.toFixed(2)
      if(prev)prev.textContent='Monto total: $'+calc.toFixed(2)
    }else if(ppu&&monto){
      // PPU + Monto → Volumen
      const calc=monto/ppu
      document.getElementById('co-cant').value=calc.toFixed(2)
      if(prev)prev.textContent='Volumen calculado: '+calc.toFixed(2)
    }
  }
}
window.guardarCompra=async function(){
  const tipo=document.getElementById('co-tipo').value
  const met=document.getElementById('co-met').value
  const pr=await provAsegurar(v('co-prov'));if(!pr.ok)return
  const prov=pr.nombre
  const fechaVal=document.getElementById('co-fecha')?.value
  const fecha=fechaVal?new Date(fechaVal+'T12:00:00').toISOString():new Date().toISOString()
  if(tipo==='insumo'){
    const insId=document.getElementById('co-ins').value
    const cant=n('co-cant'),monto=n('co-monto')
    if(!insId){toast('error','Seleccioná o escribí un insumo');return}
    if(!cant||!monto){toast('error','Completá cantidad y monto');return}
    const ppuNuevo=Number((parseFloat(document.getElementById('co-ppu')?.value)||monto/cant).toFixed(2))
    if(insId==='__nuevo__'){
      // Crear insumo nuevo
      const nombre=document.getElementById('co-ins-search').value.trim()
      if(!nombre){toast('error','Escribí el nombre del insumo');return}
      const tipoIns=document.getElementById('co-nuevo-tipo')?.value||'insumo'
      const {data:nuevo,error:errIns}=await sb.from('insumos').insert({nombre,tipo:tipoIns,stock:cant,volumen_compra:cant,stock_minimo:0,ppu:ppuNuevo,precio_compra:monto,activo:true}).select().single()
      if(errIns){toast('error','Error al crear insumo: '+errIns.message);return}
      await insConOp('compras',{tipo,insumo_id:nuevo.id,cantidad:cant,ppu_anterior:0,ppu_nuevo:ppuNuevo,monto_total:monto,metodo_pago:met,proveedor:prov,created_at:fecha})
      cacheInvalidate('insumos')
      toast('success','Insumo "'+nombre+'" creado · PPG/U: $'+ppuNuevo.toFixed(2)+' ✅')
    }else{
      // Actualizar insumo existente
      const ins=window._insumosCompra.find(i=>i.id===insId)
      const stockAct=ins?.stock||0,ppuAnt=ins?.ppu||0
      await sb.from('insumos').update({stock:stockAct+cant,ppu:ppuNuevo,volumen_compra:cant,precio_compra:monto}).eq('id',insId)
      await insConOp('compras',{tipo,insumo_id:insId,cantidad:cant,ppu_anterior:ppuAnt,ppu_nuevo:ppuNuevo,monto_total:monto,metodo_pago:met,proveedor:prov,created_at:fecha})
      cacheInvalidate('insumos')
      if(Number(ppuNuevo)!==Number(ppuAnt))recalcularCascada([insId]).then(finCascada)   // las fórmulas que usan este insumo toman el precio nuevo
      toast('success','Stock actualizado · PPG/U: $'+ppuNuevo.toFixed(2)+' ✅')
    }
  }else{
    const monto=n('co-monto-otro');if(!monto){toast('error','Ingresá el monto');return}
    await insConOp('compras',{tipo,categoria_otro:v('co-cat'),descripcion:v('co-desc'),monto_total:monto,metodo_pago:met,proveedor:prov,created_at:fecha})
    toast('success','Gasto registrado ✅')
  }
  cerrarModal();renderCompras()
}

