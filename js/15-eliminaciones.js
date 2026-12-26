//@@ QuimArts · Eliminaciones simples y edición de fórmulas/clientes
//@@ (archivo 15-eliminaciones.js: se carga en orden, comparte el ámbito global con los demás)
// ── ELIMINACIONES SIMPLES (sin reversión de stock) ────────
window.eliminarInsumo=async function(id){
  pedirConfirmacionSegura({
    titulo:'🗑 Eliminar insumo',
    descripcion:'El insumo se desactivará. Esta acción no revierte stock.',
    conMotivo:false,
    onConfirm:async()=>{
      await sb.from('insumos').update({activo:false}).eq('id',id)
      await auditar({tipo:'eliminacion',referencia_id:id,descripcion:'Insumo eliminado'})
      cacheInvalidate('insumos');toast('warn','Insumo eliminado');renderInsumos()
    }
  })
}
window.modalEditarFormula=async function(id){
  if(!isSuperUser()){toast('error','Solo el Administrador puede editar fórmulas');return}
  const [{data:f},{data:comps},{data:insData}]=await Promise.all([
    sb.from('formulas').select('*').eq('id',id).single(),
    sb.from('formula_componentes').select('*,insumos(id,nombre,ppu)').eq('formula_id',id),
    sb.from('insumos').select('id,nombre,ppu,tipo,stock,stock_minimo,volumen_compra').eq('activo',true).order('nombre')
  ])
  const ins=insData||[]
  window._insumosCache=ins
  const optsIns=(sel)=>'<option value="">— Elegir insumo —</option>'+ins.map(i=>'<option value="'+i.id+'"'+(i.id===sel?' selected':'')+'>'+i.nombre+'</option>').join('')
  const compRows=comps.map((c,i)=>`
    <div class="dyn-row" id="ef-row-${i}" style="align-items:center;gap:8px;margin-bottom:8px">
      <select class="form-select" id="ef-ins-${i}" style="flex:1">${optsIns(c.insumo_id)}</select>
      <input class="form-input" id="ef-cant-${i}" type="number" value="${c.cantidad}" style="max-width:90px" placeholder="Cant">
      <input type="hidden" id="ef-cid-${i}" value="${c.id}">
      <button class="dyn-remove" onclick="document.getElementById('ef-row-${i}').remove()">✕</button>
    </div>`).join('')
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title" style="color:var(--warn)">✏️ Editar fórmula</div>
    <div style="font-size:12px;color:var(--warn);margin-bottom:14px">⚠️ Modo Administrador — cambios permanentes</div>
    <div class="form-group"><label class="form-label">Nombre</label>
      <input class="form-input" id="ef-nom" value="${f.nombre}"></div>
    <div class="section-title" style="margin-top:12px">Componentes</div>
    <div id="ef-comps-list">${compRows}</div>
    <button class="btn btn-ghost btn-sm" style="margin-bottom:14px" onclick="addCompEditar()">+ Agregar componente</button>
    <div style="display:flex;gap:8px">
      <button class="btn btn-primary" style="flex:1" onclick="guardarEdicionFormula('${f.id}')">💾 Guardar cambios</button>
      <button class="btn btn-ghost" style="flex:1" onclick="modalVerFormula('${f.id}')">Cancelar</button>
    </div>`)
  window._efInsOpts=optsIns
}

window.addCompEditar=function(){
  const list=document.getElementById('ef-comps-list')
  const idx=list.children.length
  const ins=window._insumosCache||[]
  const opts='<option value="">— Elegir insumo —</option>'+ins.map(i=>'<option value="'+i.id+'">'+i.nombre+'</option>').join('')
  const d=document.createElement('div')
  d.className='dyn-row'
  d.id='ef-row-new-'+idx
  d.style.cssText='align-items:center;gap:8px;margin-bottom:8px'
  d.innerHTML=`<select class="form-select" id="ef-ins-new-${idx}" style="flex:1">${opts}</select>
    <input class="form-input" id="ef-cant-new-${idx}" type="number" style="max-width:90px" placeholder="Cant">
    <input type="hidden" id="ef-cid-new-${idx}" value="new">
    <button class="dyn-remove" onclick="this.parentElement.remove()">✕</button>`
  list.appendChild(d)
}

window.guardarEdicionFormula=async function(fId){
  const nom=document.getElementById('ef-nom').value.trim()
  if(!nom){toast('error','El nombre es obligatorio');return}
  const ins=window._insumosCache||[]
  const rows=[...document.getElementById('ef-comps-list').children]
  const compsNuevos=[];let totalCant=0,costoTotal=0
  for(const row of rows){
    const idxStr=row.id.replace('ef-row-','')
    const isNew=idxStr.startsWith('new-')
    const insId=document.getElementById('ef-ins-'+idxStr)?.value
    const cant=parseFloat(document.getElementById('ef-cant-'+idxStr)?.value)||0
    const cid=document.getElementById('ef-cid-'+idxStr)?.value
    if(!insId||!cant)continue
    const insumo=ins.find(i=>i.id===insId)
    const costo=insumo&&!esIlimitado(insumo)?cant*insumo.ppu:0
    compsNuevos.push({insId,cant,costo,cid:isNew?null:cid})
    totalCant+=cant;costoTotal+=costo
  }
  if(!compsNuevos.length){toast('error','Agrega al menos un componente');return}
  // Actualizar nombre y rendimiento de la fórmula
  await sb.from('formulas').update({nombre:nom,rendimiento:totalCant}).eq('id',fId)
  // Borrar todos los componentes actuales y reinsertar
  await sb.from('formula_componentes').delete().eq('formula_id',fId)
  await sb.from('formula_componentes').insert(compsNuevos.map(c=>({formula_id:fId,insumo_id:c.insId,cantidad:c.cant})))
  // Actualizar el insumo fórmula con los nuevos precios (sin tocar stock)
  const ppuFormula=totalCant>0?Number((costoTotal/totalCant).toFixed(2)):0
  const nombreViejo=window._formulaActual?.nombre||nom
  // Buscar por nombre viejo primero (por si cambió el nombre)
  let {data:insTarget}=await sb.from('insumos').select('id,stock').eq('nombre',nombreViejo).eq('tipo','formula').maybeSingle()
  // Si no encontró por nombre viejo, buscar por nombre nuevo
  if(!insTarget){const r=await sb.from('insumos').select('id,stock').eq('nombre',nom).eq('tipo','formula').maybeSingle();insTarget=r.data}
  if(insTarget){
    await sb.from('insumos').update({nombre:nom,ppu:ppuFormula,precio_compra:Number(costoTotal.toFixed(2)),volumen_compra:totalCant}).eq('id',insTarget.id)
  }else{
    await sb.from('insumos').insert({nombre:nom,tipo:'formula',stock:0,ppu:ppuFormula,precio_compra:Number(costoTotal.toFixed(2)),volumen_compra:totalCant,stock_minimo:0,activo:true})
  }
  cacheInvalidate('formulas','insumos')
  toast('success','Fórmula actualizada — recalculando cascada… ⏳')
  cerrarModal();renderFormulas()
  // Si esta fórmula es usada por otras fórmulas, actualizar en cascada
  const {data:insEditado}=await sb.from('insumos').select('id').eq('nombre',nom).eq('tipo','formula').maybeSingle()
  if(insEditado)recalcularCascada([insEditado.id]).then(finCascada)
}

window.eliminarFormula=async function(id){
  pedirConfirmacionSegura({
    titulo:'🗑 Eliminar fórmula',
    descripcion:'La fórmula se desactivará.',
    conMotivo:false,
    onConfirm:async()=>{
      await sb.from('formulas').update({activo:false}).eq('id',id)
      await auditar({tipo:'eliminacion',referencia_id:id,descripcion:'Fórmula eliminada'})
      toast('warn','Fórmula eliminada');renderFormulas()
    }
  })
}
window.eliminarCliente=async function(id){
  pedirConfirmacionSegura({
    titulo:'🗑 Eliminar cliente',
    descripcion:'El cliente se desactivará.',
    conMotivo:false,
    onConfirm:async()=>{
      await sb.from('clientes').update({activo:false}).eq('id',id)
      await auditar({tipo:'eliminacion',referencia_id:id,descripcion:'Cliente eliminado'})
      toast('warn','Cliente eliminado');renderClientes()
    }
  })
}

