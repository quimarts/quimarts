//@@ QuimArts · Fórmulas: cascada de precios, alta, vista, producción y recálculo de costos
//@@ (archivo 06-formulas.js: se carga en orden, comparte el ámbito global con los demás)
// ── CASCADA DE PRECIOS ─────────────────────────────────────
// Cuando cambia el PPU de un insumo, recalcula todas las fórmulas que lo usan
// y actualiza sus insumos correspondientes, en cascada hasta N niveles.
async function recalcularCascada(insumosModificadosIds, nivel=0, res=null){
  res=res||{act:[],sin:[]}
  if(nivel>5||!insumosModificadosIds.length)return res
  // Buscar formula_componentes que usen alguno de los insumos modificados
  const {data:afectados}=await sb.from('formula_componentes')
    .select('formula_id')
    .in('insumo_id',insumosModificadosIds)
  if(!afectados?.length)return res
  const formulaIds=[...new Set(afectados.map(r=>r.formula_id))]
  const insumosActualizados=[]
  const norm=x=>String(x||'').trim().replace(/\s+/g,' ').toLowerCase()
  for(const fId of formulaIds){
    const [{data:f},{data:comps}]=await Promise.all([
      sb.from('formulas').select('id,nombre,rendimiento').eq('id',fId).single(),
      sb.from('formula_componentes').select('cantidad,insumos(id,ppu,stock,stock_minimo,volumen_compra)').eq('formula_id',fId)
    ])
    if(!f||!comps?.length)continue
    let costoTotal=0
    for(const c of comps){
      if(c.insumos&&!esIlimitado(c.insumos))costoTotal+=c.cantidad*c.insumos.ppu
    }
    const ppuNuevo=f.rendimiento>0?Number((costoTotal/f.rendimiento).toFixed(2)):0
    const precioNuevo=Number(costoTotal.toFixed(2))
    // Actualizar TODOS los insumos-fórmula con ese nombre (sin distinguir mayúsculas/espacios; sin tocar stock)
    const {data:cands}=await sb.from('insumos').select('id,nombre').eq('tipo','formula')
    const objetivos=(cands||[]).filter(i=>norm(i.nombre)===norm(f.nombre))
    if(!objetivos.length){res.sin.push(f.nombre);continue}
    for(const ins of objetivos){
      await sb.from('insumos').update({ppu:ppuNuevo,precio_compra:precioNuevo,volumen_compra:f.rendimiento}).eq('id',ins.id)
      insumosActualizados.push(ins.id)
    }
    res.act.push(f.nombre)
  }
  // Recursión: las fórmulas actualizadas pueden ser usadas por otras fórmulas
  if(insumosActualizados.length)await recalcularCascada(insumosActualizados,nivel+1,res)
  return res
}
// Cierra una cascada: refresca datos y pantalla y avisa qué se actualizó (y si alguna fórmula no tiene insumo asociado)
function finCascada(res){
  cacheInvalidate('insumos','formulas')
  try{if(_paginaActual==='insumos')renderInsumos();else if(_paginaActual==='formulas')renderFormulas()}catch(e){}
  if(!res)return
  if(res.sin&&res.sin.length)toast('warn','Sin insumo asociado (no se actualizó): '+[...new Set(res.sin)].join(', ')+'. Guardá esa fórmula de nuevo.')
  else if(res.act&&res.act.length)toast('success','Fórmulas actualizadas: '+[...new Set(res.act)].join(', ')+' ✅')
}
window.actualizarInsumo=async function(id){
  const cambios={nombre:v('ei-nom'),tipo:v('ei-tipo')||'insumo',categoria:v('ei-cat'),stock:n('ei-stock'),stock_minimo:n('ei-minimo'),volumen_compra:n('ei-vol'),precio_compra:n('ei-precio'),ppu:Number((n('ei-ppu')||0).toFixed(2))}
  const pr=await provAsegurar(v('ei-prov'));if(!pr.ok)return
  let {error}=await sb.from('insumos').update({...cambios,proveedor_id:pr.id||null}).eq('id',id)
  if(error&&/proveedor_id/.test(error.message||'')){
    toast('warn','Falta correr el SQL de proveedores: el proveedor no se guardó')
    ;({error}=await sb.from('insumos').update(cambios).eq('id',id))
  }
  if(error){toast('error','Error al guardar');return}
  cacheInvalidate('insumos')
  toast('success','Insumo actualizado — recalculando fórmulas… ⏳')
  cerrarModal();renderInsumos()
  // Cascada en segundo plano
  recalcularCascada([id]).then(finCascada)
}
// eliminarInsumo definido más abajo con pedirConfirmacionSegura

async function renderFormulas(){
  const c=document.getElementById('content');c.innerHTML=skeleton(4)
  let data=cacheGet('formulas')
  if(!data){const r=await sb.from('formulas').select('*').eq('activo',true).order('nombre');data=r.data;cacheSet('formulas',data)}
  document.getElementById('content').innerHTML=`
    <div style="display:flex;gap:10px;margin-bottom:16px"><button class="btn btn-primary" style="flex:1" onclick="modalNuevaFormula()">+ Nueva formula</button>${puede('formula_recalcular')?'<button class="btn btn-ghost" style="flex:1" onclick="recalcularTodasFormulas()">🔄 Recalcular costos</button>':''}</div>
    <div class="card">${!data?.length?'<div class="loading">Sin formulas cargadas</div>':data.map(f=>`<div class="list-item" onclick="modalVerFormula('${f.id}')"><div class="list-item-left"><div class="list-item-title">${f.nombre}</div><div class="list-item-sub">Rinde ${f.rendimiento} u</div></div><span style="color:var(--accent);font-size:18px">›</span></div>`).join('')}</div>`
}

// Recalcula el costo (PPU, precio y volumen) del insumo de TODAS las fórmulas a partir de sus componentes. No toca el stock.
window.recalcularTodasFormulas=async function(){
  toast('info','Recalculando costos de fórmulas…')
  const {data:fs}=await sb.from('formulas').select('id,nombre,rendimiento').eq('activo',true)
  let cambiadas=0;const sinInsumo=[]
  for(let pasada=0;pasada<5;pasada++){            // varias pasadas: una fórmula puede usar otra fórmula
    let huboCambio=false
    for(const f of fs||[]){
      const {data:comps}=await sb.from('formula_componentes').select('cantidad,insumos(id,ppu,stock,volumen_compra)').eq('formula_id',f.id)
      if(!comps?.length)continue
      let costo=0
      for(const c of comps)if(c.insumos&&!esIlimitado(c.insumos))costo+=Number(c.cantidad)*Number(c.insumos.ppu||0)
      const rend=Number(f.rendimiento)||0
      const ppu=rend>0?Number((costo/rend).toFixed(2)):0,precio=Number(costo.toFixed(2))
      const {data:cands}=await sb.from('insumos').select('id,nombre,ppu,precio_compra,volumen_compra').eq('tipo','formula')
      const norm=x=>String(x||'').trim().replace(/\s+/g,' ').toLowerCase()
      const objetivos=(cands||[]).filter(i=>norm(i.nombre)===norm(f.nombre))
      if(!objetivos.length){if(pasada===0)sinInsumo.push(f.nombre);continue}
      for(const ins of objetivos){
        if(Number(ins.ppu)!==ppu||Number(ins.precio_compra)!==precio||Number(ins.volumen_compra)!==rend){
          await sb.from('insumos').update({ppu,precio_compra:precio,volumen_compra:rend}).eq('id',ins.id)
          huboCambio=true;if(pasada===0)cambiadas++
        }
      }
    }
    if(!huboCambio)break
  }
  cacheInvalidate('insumos','formulas')
  if(sinInsumo.length)toast('warn','Sin insumo asociado: '+sinInsumo.join(', ')+'. Guardá esa fórmula de nuevo.')
  else toast('success',cambiadas?cambiadas+' fórmula(s) con costo actualizado ✅':'Los costos ya estaban al día ✅')
  try{if(_paginaActual==='formulas')renderFormulas()}catch(e){}
}
window.modalNuevaFormula=async function(){
  const {data:ins}=await sb.from('insumos').select('id,nombre,ppu,tipo,stock,volumen_compra').eq('activo',true).order('nombre')
  window._insumosCache=ins||[]
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">⚗️ Nueva formula</div>
    <div class="form-group"><label class="form-label">Nombre *</label><input class="form-input" id="f-nom" placeholder="Ej: Soda al 50%"></div>
    <div class="section-title">Componentes</div>
    <div style="background:rgba(79,142,247,.08);border:1px solid rgba(79,142,247,.2);border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:12px;color:var(--label)">
      Pones cantidades (400+200+400) o porcentajes (40+20+40). El % se calcula solo sobre el total.
    </div>
    <div id="comp-list"></div>
    <div id="comp-total" style="font-size:13px;color:var(--muted);margin-bottom:10px;text-align:right"></div>
    <button class="btn btn-ghost btn-sm" style="margin-bottom:14px" onclick='addComp(${JSON.stringify(ins)})'>+ Agregar componente</button>
    <button class="btn btn-primary" onclick="guardarFormula()">Guardar formula</button>`)
}
window.addComp=function(ins){
  const idx=document.getElementById('comp-list').children.length
  const d=document.createElement('div');d.style.cssText='display:flex;gap:8px;margin-bottom:10px;align-items:center'
  d.innerHTML='<select class="form-select" id="c-ins-'+idx+'" style="flex:2"><option value="">Insumo</option>'+ins.map(i=>'<option value="'+i.id+'">'+i.nombre+'</option>').join('')+'</select><input class="form-input" id="c-cant-'+idx+'" type="number" placeholder="cant." style="flex:1" oninput="updTotalPct()"><button onclick="this.parentElement.remove();updTotalPct()" style="background:none;border:none;color:var(--danger);font-size:20px;cursor:pointer;padding:4px;flex-shrink:0">✕</button>'
  document.getElementById('comp-list').appendChild(d);updTotalPct()
}
window.updTotalPct=function(){
  let t=0,idx=0
  while(document.getElementById('c-cant-'+idx)){t+=parseFloat(document.getElementById('c-cant-'+idx).value)||0;idx++}
  const el=document.getElementById('comp-total')
  if(!el)return
  if(t===0){el.innerHTML='';return}
  let preview='';let i2=0
  while(document.getElementById('c-cant-'+i2)){
    const cant=parseFloat(document.getElementById('c-cant-'+i2).value)||0
    const pct=t>0?(cant/t*100).toFixed(1):0
    if(cant)preview+='<span style="color:var(--accent2)">'+pct+'%</span> '
    i2++
  }
  el.innerHTML='Total: <strong style="color:var(--accent2)">'+t+'</strong> u → '+preview
}
window.guardarFormula=async function(){
  const nom=v('f-nom');if(!nom){toast('error','El nombre es obligatorio');return}
  const ins=window._insumosCache||[]
  const comps=[];let idx=0,totalCant=0,costoTotal=0
  while(document.getElementById('c-ins-'+idx)){
    const insId=document.getElementById('c-ins-'+idx).value
    const cant=parseFloat(document.getElementById('c-cant-'+idx).value)||0
    if(insId&&cant){
      const insumo=ins.find(i=>i.id===insId)
      const costo=insumo&&!esIlimitado(insumo)?cant*insumo.ppu:0
      comps.push({insId,cant,costo});totalCant+=cant;costoTotal+=costo
    }
    idx++
  }
  if(!comps.length){toast('error','Agrega al menos un componente');return}
  if(!totalCant){toast('error','Las cantidades no pueden ser 0');return}
  // Precios vigentes al guardar (no se confía en datos viejos de la pantalla)
  {const {data:fr}=await sb.from('insumos').select('id,ppu,stock,volumen_compra').in('id',comps.map(c=>c.insId))
   if(fr){costoTotal=0;comps.forEach(c=>{const i=fr.find(x=>String(x.id)===String(c.insId));c.costo=i&&!esIlimitado(i)?c.cant*Number(i.ppu||0):0;costoTotal+=c.costo})}}
  const {data:f,error}=await sb.from('formulas').insert({nombre:nom,rendimiento:totalCant,mo_pct:0,ganancia_pct:0,envasado_pct:0}).select().single()
  if(error){toast('error','Error al guardar');return}
  await sb.from('formula_componentes').insert(comps.map(c=>({formula_id:f.id,insumo_id:c.insId,cantidad:c.cant})))
  // Crear insumo automáticamente con stock 0 y datos del rendimiento base
  const ppuFormula=totalCant>0?Number((costoTotal/totalCant).toFixed(2)):0
  const {data:existe}=await sb.from('insumos').select('id,activo').eq('nombre',nom).eq('tipo','formula').maybeSingle()
  if(existe){
    await sb.from('insumos').update({ppu:ppuFormula,precio_compra:Number(costoTotal.toFixed(2)),volumen_compra:totalCant,activo:true}).eq('id',existe.id)
  }else{
    await sb.from('insumos').insert({nombre:nom,tipo:'formula',stock:0,ppu:ppuFormula,precio_compra:Number(costoTotal.toFixed(2)),volumen_compra:totalCant,stock_minimo:0,activo:true})
  }
  cacheInvalidate('formulas','insumos');toast('success','Fórmula guardada y creada en insumos ✅');cerrarModal();renderFormulas()
}
window.modalVerFormula=async function(id){
  const [{data:f},{data:comps}]=await Promise.all([
    sb.from('formulas').select('*').eq('id',id).single(),
    sb.from('formula_componentes').select('cantidad,insumos(id,nombre,ppu,stock,stock_minimo,volumen_compra)').eq('formula_id',id)
  ])
  // Guardar en window para que los onclick no dependan de JSON embebido en HTML
  window._formulaActual={id:f.id,nombre:f.nombre,comps,rend:f.rendimiento}
  const total=comps?.reduce((s,c)=>esIlimitado(c.insumos)?s:s+c.cantidad*c.insumos.ppu,0)||0
  const ppuBase=f.rendimiento>0?(total/f.rendimiento).toFixed(4):0
  const compRows=comps?.map(c=>{
    const pct=((c.cantidad/f.rendimiento)*100).toFixed(1)
    const inf=esIlimitado(c.insumos)
    const costo=inf?null:c.cantidad*c.insumos.ppu
    const ppuLabel=inf?'∞':'PPG/U: $'+Number(c.insumos.ppu).toFixed(2)
    return '<div class="list-item" style="cursor:default"><div class="list-item-left"><div class="list-item-title">'+c.insumos.nombre+'</div><div class="list-item-sub">'+pct+'% · '+c.cantidad+' u · '+ppuLabel+'</div></div><span style="font-weight:600;color:'+(inf?'var(--accent)':'var(--text)')+'">+'+(inf?'∞':'$'+costo.toFixed(2))+'</span></div>'
  }).join('')
  const totalRow='<div class="list-item" style="cursor:default;border-top:2px solid var(--border)"><strong style="color:var(--label)">Costo total base</strong><div style="text-align:right"><strong style="color:var(--accent2)">$'+total.toFixed(2)+'</strong><div style="font-size:11px;color:var(--muted)">PPG/U: $'+ppuBase+'</div></div></div>'
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">⚗️ ${f.nombre}</div>
    <div class="section-title">Composicion (base ${f.rendimiento} u)</div>
    <div class="card" style="margin-bottom:14px">${compRows}${totalRow}</div>
    <div class="section-title">🔢 Calculadora</div>
    <div class="form-group"><label class="form-label">Quiero producir (u)</label>
      <input class="form-input" id="calc-cant" type="number" value="${f.rendimiento}" oninput="calcFormula()">
    </div>
    <div id="calc-res"></div>
    <button class="btn btn-success" style="margin-top:8px" onclick="producirFormula()">✅ Producir y descontar stock</button>
    ${puede('formula_editar')?'<button class="btn btn-ghost" style="margin-top:8px;width:100%;border-color:var(--warn);color:var(--warn)" onclick="modalEditarFormula(\''+f.id+'\')">✏️ Editar fórmula</button>':''}
    <button class="btn btn-danger btn-sm" style="margin-top:8px;width:100%" onclick="eliminarFormula('${f.id}')">🗑 Eliminar fórmula</button>`)
  calcFormula()
}
window.calcFormula=function(){
  const {comps,rend}=window._formulaActual||{}
  if(!comps)return
  const cant=parseFloat(document.getElementById('calc-cant').value)||0
  const factor=cant/rend
  const insuf=comps.filter(c=>!esIlimitado(c.insumos)&&c.insumos.stock<c.cantidad*factor)
  const rows=comps.map(c=>{
    const nec=(c.cantidad*factor).toFixed(2)
    const pct=((c.cantidad/rend)*100).toFixed(1)
    const inf=esIlimitado(c.insumos)
    const ok=inf||c.insumos.stock>=c.cantidad*factor
    return'<div class="list-item" style="cursor:default"><div class="list-item-left"><div class="list-item-title">'+c.insumos.nombre+' <span style="color:var(--muted);font-weight:400">('+pct+'%)</span></div><div class="list-item-sub" style="color:'+(ok?'var(--accent2)':'var(--danger)')+'">+'+(inf?'Ilimitado — no descuenta stock':'Stock: '+c.insumos.stock+' u')+'</div></div><span style="font-weight:700">'+nec+' u</span></div>'
  }).join('')
  document.getElementById('calc-res').innerHTML='<div class="card">'+rows+'</div>'+(insuf.length?'<div style="background:rgba(224,92,92,.1);border:1px solid rgba(224,92,92,.3);border-radius:8px;padding:12px;margin-top:8px;font-size:13px;color:var(--danger)">⚠️ Sin stock suficiente: '+insuf.map(c=>c.insumos.nombre).join(', ')+' (podés producir igual, te va a avisar)</div>':'')
}
// Aviso de faltantes: no bloquea, deja elegir entre continuar (el stock de lo que falta queda en 0) o cancelar sin perder lo cargado
function confirmarFaltantes(faltan,accion){
  return new Promise(res=>{
    const f=x=>Number(Number(x).toFixed(2))
    const ov=document.createElement('div')
    ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px'
    ov.innerHTML=`<div style="background:var(--card);border:1px solid rgba(245,166,35,.5);border-radius:14px;max-width:420px;width:100%;max-height:85vh;overflow:auto;padding:18px">
      <div style="font-size:16px;font-weight:700;margin-bottom:8px;color:var(--warn)">⚠️ ${faltan.length===1?'Hay un insumo sin stock suficiente':'Hay insumos sin stock suficiente'}</div>
      <div style="font-size:13px;color:var(--muted);margin-bottom:12px">${accion}. Podés continuar igual: el stock de lo que falta queda en 0 y lo corregís después. Si cancelás, no se guarda nada y no perdés lo cargado.</div>
      <div style="margin-bottom:14px">${faltan.map(x=>`<div style="padding:8px 0;border-top:1px solid var(--border);font-size:13px"><strong>${escHtml(x.nombre)}</strong><div style="color:var(--danger);font-size:12px">${x.hay<=0?'Sin stock':'Hay '+f(x.hay)+' u'} · necesitás ${f(x.necesita)} u · faltan ${f(x.necesita-Math.max(0,x.hay))} u</div></div>`).join('')}</div>
      <div style="display:flex;gap:8px"><button class="btn btn-ghost" id="cf-no" style="flex:1">Cancelar</button><button class="btn btn-primary" id="cf-si" style="flex:1">Aceptar y continuar</button></div></div>`
    document.body.appendChild(ov)
    const fin=v=>{ov.remove();res(v)}
    ov.querySelector('#cf-no').onclick=()=>fin(false)
    ov.querySelector('#cf-si').onclick=()=>fin(true)
  })
}

window.producirFormula=async function(){
  const {id:fId,nombre:fNom,comps,rend}=window._formulaActual||{}
  if(!fId){toast('error','Error: fórmula no cargada');return}
  const cant=parseFloat(document.getElementById('calc-cant').value)||0
  if(!cant){toast('error','Ingresa una cantidad');return}
  const factor=cant/rend
  const faltanF=comps.filter(c=>!esIlimitado(c.insumos)&&c.insumos.stock<c.cantidad*factor).map(c=>({nombre:c.insumos.nombre,hay:Number(c.insumos.stock)||0,necesita:c.cantidad*factor}))
  if(faltanF.length&&!await confirmarFaltantes(faltanF,'Vas a producir "'+fNom+'"'))return
  let costoTotal=0
  for(const c of comps){
    if(!esIlimitado(c.insumos)){
      costoTotal+=c.cantidad*factor*c.insumos.ppu
      await sb.from('insumos').update({stock:Math.max(0,c.insumos.stock-c.cantidad*factor)}).eq('id',c.insumos.id)
    }
  }
  const ppuFormula=cant>0?Number((costoTotal/cant).toFixed(2)):0
  const precioCompra=Number((cant*ppuFormula).toFixed(2))
  const {data:existe}=await sb.from('insumos').select('id,stock,activo').eq('nombre',fNom).eq('tipo','formula').maybeSingle()
  if(existe){
    const nuevoStock=existe.activo?(existe.stock+cant):cant
    await sb.from('insumos').update({stock:nuevoStock,ppu:ppuFormula,precio_compra:precioCompra,volumen_compra:cant,activo:true}).eq('id',existe.id)
  }else{
    await sb.from('insumos').insert({nombre:fNom,tipo:'formula',stock:cant,ppu:ppuFormula,precio_compra:precioCompra,volumen_compra:cant,activo:true})
  }
  await sb.from('producciones_formula').insert({formula_id:fId,cantidad:cant})
  toast('success',cant+' u de "'+fNom+'" producidas · PPG/U: $'+ppuFormula.toFixed(2)+' ✅')
  cerrarModal();renderFormulas()
}

