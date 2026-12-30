//@@ QuimArts · Inventario y productos: alta, edición, variedades, otros, producción y anulación
//@@ (archivo 07-inventario-productos.js: se carga en orden, comparte el ámbito global con los demás)
window._renderInventarioHTML=function(data){
  if(!data||!data.length)return'<div class="card"><div class="loading">Sin productos cargados</div></div>'
  // Categoría general → Marca / Subcategoría. Mientras ningún producto tenga categoría general se ve igual que siempre (solo por marca).
  var SIN='Sin categoría',hayCg=data.some(function(p){return p.categoria_general})
  var ord=function(a,b){return a===SIN?1:b===SIN?-1:a.localeCompare(b)}
  var gm={}
  data.forEach(function(p){var cg=hayCg?(p.categoria_general||SIN):'',m=p.categoria||SIN,k=cg+'\u0000'+m;(gm[k]=gm[k]||{cg:cg,m:m,items:[]}).items.push(p)})
  var cgPrev=null
  return Object.keys(gm).map(function(k){return gm[k]}).sort(function(a,b){return ord(a.cg,b.cg)||ord(a.m,b.m)}).map(function(g){
    var rows=g.items.map(function(p){
      var est=p.stock===0?['danger','Sin stock']:p.stock<=p.stock_minimo?['warn','Bajo']:['green','OK']
      return'<div class="list-item" onclick="modalVerProducto(\''+p.id+'\')"><div class="list-item-left"><div class="list-item-title">'+p.nombre+'</div><div class="list-item-sub">Precio: $'+Number(p.precio_venta).toFixed(2)+'</div></div><div class="list-item-right"><span style="font-weight:700">'+p.stock+' u</span><span class="badge badge-'+est[0]+'">'+est[1]+'</span></div></div>'
    }).join('')
    var cab=''
    if(hayCg&&g.cg!==cgPrev){cab='<div class="section-title" style="font-size:15px;border-bottom:1px solid var(--border);padding-bottom:4px">'+g.cg+'</div>';cgPrev=g.cg}
    return cab+'<div class="section-title"'+(hayCg?' style="opacity:.8;font-size:12px"':'')+'>'+g.m+'</div><div class="card" style="margin-bottom:12px">'+rows+'</div>'
  }).join('')
}
async function renderInventario(){
  const c=document.getElementById('content');c.innerHTML=skeleton(5)
  let data=cacheGet('productos')
  if(!data){const r=await sb.from('productos').select('*').eq('activo',true).order('nombre');data=r.data;cacheSet('productos',data)}
  document.getElementById('content').innerHTML=`
    <div style="display:flex;gap:10px;margin-bottom:16px">
      ${esInvitado()?'':'<button class="btn btn-primary" style="flex:1" onclick="modalNuevoProducto()">+ Nuevo producto</button>'}
      <button class="btn btn-ghost" style="flex:1" onclick="generarCatalogoPDF()">📄 Catálogo PDF</button>
    </div>
    ${window._renderInventarioHTML(data)}`
}
window.modalNuevoProducto=async function(editId=null){
  if(!puede(editId?'producto_editar':'producto_crear')){denegarPermiso();return}
  const {data:ins}=await sb.from('insumos').select('id,nombre,ppu,tipo').eq('activo',true).order('nombre')
  window._costo=0;window._sugerido=0;window._insumosCache=ins||[];window._variedadesTemp=[]
  window._varIdx=0
  window._editProductoId=editId
  // Si editando, cargar datos del producto y sus variedades
  let ep=null,epVars=[],epOtros=[]
  if(editId){
    const [{data:pd},{data:pvs},{data:pos,error:eOtros}]=await Promise.all([
      sb.from('productos').select('*').eq('id',editId).single(),
      sb.from('producto_variedades').select('*').eq('producto_id',editId).order('nombre'),
      sb.from('producto_otros').select('*').eq('producto_id',editId)
    ])
    ep=pd;epVars=pvs||[];epOtros=pos||[]
    if(eOtros){console.error('producto_otros:',eOtros);toast('error','No se pudieron cargar los "otros": '+eOtros.message)}
  }
  // Helper: options con selección previa
  const mkSelOpts=(list,selId)=>(list||[]).map(i=>'<option value="'+i.id+'" data-ppu="'+i.ppu+'"'+(i.id===selId?' selected':'')+'>'+i.nombre+' $'+Number(i.ppu).toFixed(2)+'</option>').join('')
  const {data:catData}=await sb.from('productos').select('categoria,categoria_general').eq('activo',true)
  const cats=[...new Set((catData||[]).map(r=>r.categoria).filter(Boolean))].sort()
  const catsG=[...new Set((catData||[]).map(r=>r.categoria_general).filter(Boolean))].sort()
  const oE=ins?.filter(i=>i.tipo==='envase').map(i=>'<option value="'+i.id+'" data-ppu="'+i.ppu+'">'+i.nombre+' $'+Number(i.ppu).toFixed(2)+'</option>').join('')||''
  const oT=ins?.filter(i=>i.tipo==='etiqueta').map(i=>'<option value="'+i.id+'" data-ppu="'+i.ppu+'">'+i.nombre+' $'+Number(i.ppu).toFixed(2)+'</option>').join('')||''
  const oO=ins?.map(i=>'<option value="'+i.id+'" data-ppu="'+i.ppu+'">'+i.nombre+' $'+Number(i.ppu).toFixed(2)+'</option>').join('')||''
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">${ep?"✏️ Editar producto":"📦 Nuevo producto"}</div>
    ${ep?'<div style="font-size:12px;color:var(--warn);margin-bottom:10px">⚠️ Administrador — cambios directos</div>':''}
    <div class="form-group"><label class="form-label">Nombre *</label><input class="form-input" id="p-nom" placeholder="Ej: Home Spray 250ml" value="${ep?.nombre||''}" ></div>
    <div class="form-group"><label class="form-label">Categoría</label>
      <input class="form-input" id="p-catg" placeholder="Ej: Ropa, Hogar, Cocina, Aromatización..." list="p-catg-list" value="${ep?.categoria_general||''}">
      <datalist id="p-catg-list"></datalist>
    </div>
    <div class="form-group"><label class="form-label">Marca / Subcategoría</label>
      <input class="form-input" id="p-cat" placeholder="Ej: Línea Veltex: La ciencia de cuidar tu ropa" list="p-cat-list" value="${ep?.categoria||''}">
      <datalist id="p-cat-list"></datalist>
    </div>
    <div class="form-group"><label class="form-label">Descripción <span style="color:var(--muted);font-size:12px">(para el catálogo)</span></label>
      <textarea class="form-input" id="p-desc" rows="2" placeholder="Ej: Aroma suave y duradero, ideal para...">${ep?.descripcion||''}</textarea>
    </div>

    <div class="form-group">
      <label class="form-label">Insumo / Fórmula principal</label>
      <div class="searchsel" id="p-ins-wrap">
        <input class="searchsel-input" id="p-ins-search" placeholder="Buscar insumo o fórmula..." autocomplete="off" oninput="filtrarSearchsel('p-ins')" onfocus="abrirSearchsel('p-ins')" value="${ep&&ep.insumo_id?((ins||[]).find(i=>i.id===ep.insumo_id)?.nombre||''):''}">
        <input type="hidden" id="p-ins" value="${ep?.insumo_id||''}">
        <div class="searchsel-list" id="p-ins-list"></div>
      </div>
    </div>
    <div class="form-group"><label class="form-label">Cantidad que usa (u)</label><input class="form-input" id="p-cins" type="number" placeholder="0" value="${ep?.cantidad_insumo||''}" oninput="recalcProd()"></div>

    <div class="section-title">Variedades <span style="color:var(--muted);font-size:12px">(opcional)</span></div>
    <div id="variedades-list"></div>
    <button class="btn btn-ghost btn-sm" style="margin-bottom:14px" onclick="addVariedad()">+ Agregar variedad</button>

    <div class="form-group"><label class="form-label">Envase <span style="color:var(--muted);font-size:12px">(opcional)</span></label><select class="form-select" id="p-env" onchange="recalcProd()"><option value="">Sin envase</option>${mkSelOpts(ins?.filter(i=>i.tipo==='envase'),ep?.envase_id)}</select></div>
    <div class="form-group"><label class="form-label">Etiqueta frontal <span style="color:var(--muted);font-size:12px">(opcional)</span></label><select class="form-select" id="p-etiq" onchange="recalcProd()"><option value="">Sin etiqueta</option>${mkSelOpts(ins?.filter(i=>i.tipo==='etiqueta'),ep?.etiqueta_id)}</select></div>
    <div class="form-group"><label class="form-label">Etiqueta trasera <span style="color:var(--muted);font-size:12px">(opcional)</span></label><select class="form-select" id="p-etiq-trasera" onchange="recalcProd()"><option value="">Sin etiqueta</option>${mkSelOpts(ins?.filter(i=>i.tipo==='etiqueta'),ep?.etiqueta_trasera_id)}</select></div>

    <div class="section-title">Otros <span style="color:var(--muted);font-size:12px">(opcional, tapas, precintos, etc.)</span></div>
    <div id="otros-list"></div>
    <button class="btn btn-ghost btn-sm" style="margin-bottom:14px" onclick="addOtro()">+ Agregar otro</button>

    <div class="grid-3">
      <div class="form-group"><label class="form-label">MO producción %</label><input class="form-input" id="p-mo" type="number" value="${ep?.mo_pct??20}" oninput="recalcProd()"></div>
      <div class="form-group"><label class="form-label">Ganancia %</label><input class="form-input" id="p-gan" type="number" value="${ep?.ganancia_pct??100}" oninput="recalcProd()"></div>
      <div class="form-group"><label class="form-label">MO envasado %</label><input class="form-input" id="p-envp" type="number" value="${ep?.envasado_pct??20}" oninput="recalcProd()"></div>
      <div class="form-group"><label class="form-label">% Ganancia sobre esencia</label><input class="form-input" id="p-ganaroma" type="number" value="${ep?.ganancia_aroma_pct??0}" oninput="recalcProd()" placeholder="0"></div>
    </div>
    <div id="p-pprev"></div>
    <div class="form-group"><label class="form-label">Precio de venta final</label><input class="form-input" id="p-pventa" type="number" value="${ep?.precio_venta||''}" placeholder="0"></div>
    <div class="grid-2">
      <div class="form-group"><label class="form-label">${editId?"Stock actual":"Stock inicial"}</label><input class="form-input" id="p-stock" type="number" value="${ep?.stock??0}"></div>
      <div class="form-group"><label class="form-label">Stock mínimo</label><input class="form-input" id="p-smin" type="number" value="${ep?.stock_minimo??0}"></div>
    </div>
    <button class="btn btn-primary" id="p-save-btn"></button>`)
  const _saveBtn=document.getElementById('p-save-btn')
  if(_saveBtn){_saveBtn.textContent=editId?'Guardar cambios':'Guardar producto';_saveBtn.onclick=editId?()=>actualizarProducto(editId):guardarProducto}
  document.addEventListener('click',cerrarSearchselFuera)
  const catList=document.getElementById('p-cat-list')
  if(catList)catList.innerHTML=cats.map(c=>'<option value="'+c+'">').join('')
  const catgList=document.getElementById('p-catg-list')
  if(catgList)catgList.innerHTML=catsG.map(c=>'<option value="'+c+'">').join('')
  // Precargar variedades si editando
  if(epVars.length){
    window._varIdx=0
    for(const vr of epVars){
      const idx=window._varIdx++
      const aroNom=(ins||[]).find(i=>i.id===vr.insumo_id)?.nombre||''
      const aroPpu=(ins||[]).find(i=>i.id===vr.insumo_id)?.ppu||0
      const d=document.createElement('div')
      d.className='var-row'
      d.dataset.varidx=idx
      d.dataset.varid=vr.id
      d.style.cssText='border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:10px;display:flex;flex-direction:column;gap:8px'
      d.innerHTML=
        '<div style="display:flex;gap:8px;align-items:center"><input class="form-input var-nom" value="'+vr.nombre+'" placeholder="Nombre variedad" style="flex:1"><button class="dyn-remove" onclick="this.closest(\'.var-row\').remove();recalcVariedades()">✕</button></div>'+
        '<div class="searchsel" id="var-ins-wrap-'+idx+'">'+
          '<input class="searchsel-input var-ins-search" id="var-ins-search-'+idx+'" placeholder="Buscar aroma..." autocomplete="off" oninput="filtrarVarIns('+idx+')" onfocus="filtrarVarIns('+idx+')" value="'+aroNom+'">'+
          '<input type="hidden" class="var-ins-val" id="var-ins-'+idx+'" value="'+(vr.insumo_id||'')+'" data-ppu="'+aroPpu+'">'+
          '<div class="searchsel-list" id="var-ins-list-'+idx+'"></div>'+
        '</div>'+
        '<div style="display:flex;gap:8px">'+
          '<div class="form-group" style="flex:1;margin:0"><label class="form-label">Cantidad/u</label><input class="form-input var-cins" type="number" value="'+(vr.cantidad_insumo||0)+'" oninput="recalcVariedades()"></div>'+
          '<div class="form-group" style="flex:1;margin:0"><label class="form-label">Stock actual</label><input class="form-input var-stock" type="number" value="'+(vr.stock||0)+'" oninput="recalcVariedades()"></div>'+
        '</div>'
      document.getElementById('variedades-list').appendChild(d)
    }
  }
  recalcVariedades()
  // Precargar otros si editando
  if(epOtros.length){
    window._otroIdx=0
    epOtros.forEach(ot=>addOtro(ot.insumo_id,ot.cantidad,ot.id))
  }
  recalcProd()
}

// ── SELECTOR BUSCABLE (insumo/fórmula principal) ──────────
window.filtrarSearchsel=function(prefix){
  const q=(document.getElementById(prefix+'-search').value||'').toLowerCase()
  const opts=(window._insumosCache||[]).filter(i=>i.nombre.toLowerCase().includes(q))
  const list=document.getElementById(prefix+'-list')
  list.innerHTML=opts.length?opts.map(i=>'<div class="searchsel-opt" onclick="seleccionarSearchsel(\''+prefix+'\',\''+i.id+'\',\''+i.nombre.replace(/'/g,"\\'")+'\')">'+i.nombre+'</div>').join(''):'<div class="searchsel-empty">Sin resultados</div>'
  list.classList.add('open')
}
window.abrirSearchsel=function(prefix){filtrarSearchsel(prefix)}
window.seleccionarSearchsel=function(prefix,id,nombre){
  document.getElementById(prefix).value=id
  document.getElementById(prefix+'-search').value=nombre
  document.getElementById(prefix+'-list').classList.remove('open')
  recalcProd()
}
function cerrarSearchselFuera(e){
  document.querySelectorAll('.searchsel').forEach(w=>{if(!w.contains(e.target))w.querySelector('.searchsel-list')?.classList.remove('open')})
}

// ── VARIEDADES (manual, stock propio) ─────────────────────
window._varIdx=0
window.addVariedad=function(){
  const idx=window._varIdx++
  const d=document.createElement('div')
  d.className='var-row'
  d.dataset.varidx=idx
  d.style.cssText='border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:10px;display:flex;flex-direction:column;gap:8px'
  d.innerHTML=`
    <div style="display:flex;gap:8px;align-items:center">
      <input class="form-input var-nom" placeholder="Nombre (ej: Lavanda)" style="flex:1">
      <button class="dyn-remove" onclick="this.closest('.var-row').remove();recalcVariedades()">✕</button>
    </div>
    <div class="searchsel" id="var-ins-wrap-${idx}">
      <input class="searchsel-input var-ins-search" id="var-ins-search-${idx}" placeholder="Buscar aroma..." autocomplete="off"
        oninput="filtrarVarIns(${idx})" onfocus="filtrarVarIns(${idx})">
      <input type="hidden" class="var-ins-val" id="var-ins-${idx}" data-ppu="0">
      <div class="searchsel-list" id="var-ins-list-${idx}"></div>
    </div>
    <div style="display:flex;gap:8px">
      <div class="form-group" style="flex:1;margin:0"><label class="form-label">Cantidad/u</label>
        <input class="form-input var-cins" type="number" placeholder="Ej: 20" oninput="recalcVariedades()"></div>
      <div class="form-group" style="flex:1;margin:0"><label class="form-label">Stock inicial</label>
        <input class="form-input var-stock" type="number" placeholder="Ej: 5" oninput="recalcVariedades()"></div>
    </div>`
  document.getElementById('variedades-list').appendChild(d)
  recalcVariedades()
}

// ── OTROS (opcionales: tapas, precintos, etc. — dinámico) ─
window._otroIdx=0
window.addOtro=function(insumoId=null,cantidad=1,otroId=null){
  const idx=window._otroIdx++
  const ins=window._insumosCache||[]
  const sel=insumoId?ins.find(i=>i.id===insumoId):null
  const d=document.createElement('div')
  d.className='otro-row'
  d.dataset.otroidx=idx
  d.dataset.otroid=otroId||'new'
  d.style.cssText='border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:10px;display:flex;gap:8px;align-items:center'
  d.innerHTML=`
    <div class="searchsel" id="otro-ins-wrap-${idx}" style="flex:1">
      <input class="searchsel-input otro-ins-search" id="otro-ins-search-${idx}" placeholder="Buscar insumo (tapa, precinto, etc.)..." autocomplete="off"
        oninput="filtrarOtroIns(${idx})" onfocus="filtrarOtroIns(${idx})" value="${sel?sel.nombre.replace(/"/g,'&quot;'):''}">
      <input type="hidden" class="otro-ins-val" id="otro-ins-${idx}" value="${insumoId||''}" data-ppu="${sel?sel.ppu:0}">
      <div class="searchsel-list" id="otro-ins-list-${idx}"></div>
    </div>
    <input class="form-input otro-cant" type="number" min="1" value="${cantidad||1}" style="max-width:70px" oninput="recalcProd()">
    <button class="dyn-remove" onclick="this.closest('.otro-row').remove();recalcProd()">✕</button>`
  document.getElementById('otros-list').appendChild(d)
  recalcProd()
}

window.filtrarOtroIns=function(idx){
  const q=(document.getElementById('otro-ins-search-'+idx)?.value||'').toLowerCase()
  const opts=(window._insumosCache||[]).filter(i=>i.nombre.toLowerCase().includes(q))
  const list=document.getElementById('otro-ins-list-'+idx)
  if(!list)return
  if(!opts.length){list.innerHTML='<div class="searchsel-empty">Sin resultados</div>';list.classList.add('open');return}
  list.innerHTML=''
  opts.forEach(i=>{
    const d=document.createElement('div')
    d.className='searchsel-opt'
    d.textContent=i.nombre
    d.onclick=()=>seleccionarOtroIns(idx,i.id,i.nombre,i.ppu)
    list.appendChild(d)
  })
  list.classList.add('open')
}

window.seleccionarOtroIns=function(idx,id,nombre,ppu){
  const inp=document.getElementById('otro-ins-'+idx)
  if(inp){inp.value=id;inp.dataset.ppu=ppu}
  const search=document.getElementById('otro-ins-search-'+idx)
  if(search)search.value=nombre
  document.getElementById('otro-ins-list-'+idx)?.classList.remove('open')
  recalcProd()
}

window.filtrarVarIns=function(idx){
  const q=(document.getElementById('var-ins-search-'+idx)?.value||'').toLowerCase()
  const opts=(window._insumosCache||[]).filter(i=>i.nombre.toLowerCase().includes(q))
  const list=document.getElementById('var-ins-list-'+idx)
  if(!list)return
  if(!opts.length){list.innerHTML='<div class="searchsel-empty">Sin resultados</div>';list.classList.add('open');return}
  list.innerHTML=''
  opts.forEach(i=>{
    const d=document.createElement('div')
    d.className='searchsel-opt'
    d.textContent=i.nombre
    d.onclick=()=>seleccionarVarIns(idx,i.id,i.nombre,i.ppu)
    list.appendChild(d)
  })
  list.classList.add('open')
}

window.seleccionarVarIns=function(idx,id,nombre,ppu){
  const inp=document.getElementById('var-ins-'+idx)
  if(inp){inp.value=id;inp.dataset.ppu=ppu}
  const search=document.getElementById('var-ins-search-'+idx)
  if(search)search.value=nombre
  document.getElementById('var-ins-list-'+idx)?.classList.remove('open')
  recalcVariedades()
}

window.recalcVariedades=function(){
  let totalStock=0, aromaPPU=0, aromaCant=0
  document.querySelectorAll('.var-row').forEach(row=>{
    const stock=parseFloat(row.querySelector('.var-stock')?.value)||0
    totalStock+=stock
    if(!aromaPPU){
      const idx=row.dataset.varidx
      const ppu=parseFloat(document.getElementById('var-ins-'+idx)?.dataset?.ppu)||0
      const cant=parseFloat(row.querySelector('.var-cins')?.value)||0
      if(ppu&&cant){aromaPPU=ppu;aromaCant=cant}
    }
  })
  const stockEl=document.getElementById('p-stock')
  if(stockEl)stockEl.value=totalStock||0
  recalcProd(aromaPPU,aromaCant)
}

window.recalcProd=function(aromaPPU=0,aromaCant=0){
  // Si no se pasan parámetros, leer aroma del DOM
  if(!aromaPPU){
    document.querySelectorAll('.var-row').forEach(row=>{
      if(aromaPPU)return
      const idx=row.dataset.varidx
      const ppu=parseFloat(document.getElementById('var-ins-'+idx)?.dataset?.ppu)||0
      const cant=parseFloat(row.querySelector('.var-cins')?.value)||0
      if(ppu&&cant){aromaPPU=ppu;aromaCant=cant}
    })
  }
  const ins=window._insumosCache||[]
  const insId=document.getElementById('p-ins')?.value
  const cins=parseFloat(document.getElementById('p-cins')?.value)||0
  const mo=parseFloat(document.getElementById('p-mo')?.value)||0
  const gan=parseFloat(document.getElementById('p-gan')?.value)||0
  const envp=parseFloat(document.getElementById('p-envp')?.value)||0
  const insumo=ins.find(i=>i.id===insId)
  if(!insumo||!cins){document.getElementById('p-pprev').innerHTML='';return}
  const cb=insumo.ppu*cins                  // costo insumo base
  const caroma=aromaPPU*aromaCant           // costo aroma
  const eS=document.getElementById('p-env'),tS=document.getElementById('p-etiq'),tS2=document.getElementById('p-etiq-trasera')
  const ppE=eS?.value?parseFloat(eS.options[eS.selectedIndex].dataset.ppu)||0:0
  const ppT=tS?.value?parseFloat(tS.options[tS.selectedIndex].dataset.ppu)||0:0
  const ppT2=tS2?.value?parseFloat(tS2.options[tS2.selectedIndex].dataset.ppu)||0:0
  let ppOtros=0
  document.querySelectorAll('.otro-row').forEach(row=>{
    const idx=row.dataset.otroidx
    const ppu=parseFloat(document.getElementById('otro-ins-'+idx)?.dataset?.ppu)||0
    const cant=Math.max(1,parseFloat(row.querySelector('.otro-cant')?.value)||1)
    if(ppu)ppOtros+=ppu*cant
  })
  const ganaroma=parseFloat(document.getElementById('p-ganaroma')?.value)||0
  // MO producción: sobre base + aroma
  const moMonto=(cb+caroma)*(mo/100)
  // Ganancia base: solo sobre el insumo principal
  const ganMonto=cb*(gan/100)
  // Ganancia esencia: sobre el costo del aroma
  const ganAromaMonto=caroma*(ganaroma/100)
  // Envasado: sobre base + aroma + MO + ganancias
  const baseEnvasado=cb+caroma+moMonto+ganMonto+ganAromaMonto
  const envpMonto=baseEnvasado*(envp/100)
  const sug=baseEnvasado+envpMonto+ppE+ppT+ppT2+ppOtros
  window._costo=cb+caroma;window._sugerido=sug
  document.getElementById('p-pprev').innerHTML=`<div class="precio-preview">
    <div class="precio-row"><span>Costo base</span><span>$${cb.toFixed(2)}</span></div>
    ${caroma?`<div class="precio-row"><span>Aroma</span><span>$${caroma.toFixed(2)}</span></div>`:''}
    <div class="precio-row"><span>Mano de obra (producción)</span><span>$${moMonto.toFixed(2)}</span></div>
    <div class="precio-row"><span>Ganancia base (${gan}%)</span><span>$${ganMonto.toFixed(2)}</span></div>
    ${ganAromaMonto?`<div class="precio-row"><span>Ganancia esencia (${ganaroma}%)</span><span>$${ganAromaMonto.toFixed(2)}</span></div>`:''}
    <div class="precio-row"><span>Mano de obra (envasado)</span><span>$${envpMonto.toFixed(2)}</span></div>
    <div class="precio-row"><span>Envase</span><span>$${ppE.toFixed(2)}</span></div>
    <div class="precio-row"><span>Etiqueta frontal</span><span>$${ppT.toFixed(2)}</span></div>
    ${ppT2?`<div class="precio-row"><span>Etiqueta trasera</span><span>$${ppT2.toFixed(2)}</span></div>`:''}
    ${ppOtros?`<div class="precio-row"><span>Otros</span><span>$${ppOtros.toFixed(2)}</span></div>`:''}
    <div class="precio-row total"><span>Precio sugerido</span><span>$${sug.toFixed(2)}</span></div>
  </div>`
  if(!document.getElementById('p-pventa').value)document.getElementById('p-pventa').placeholder=sug.toFixed(2)
}
window.guardarProducto=async function(){
  const nom=v('p-nom');if(!nom){toast('error','El nombre es obligatorio');return}
  const {data:prod,error}=await sb.from('productos').insert({nombre:nom,categoria:v('p-cat')||null,categoria_general:v('p-catg')||null,descripcion:v('p-desc')||null,insumo_id:v('p-ins')||null,cantidad_insumo:n('p-cins'),envase_id:v('p-env')||null,etiqueta_id:v('p-etiq')||null,etiqueta_trasera_id:v('p-etiq-trasera')||null,mo_pct:n('p-mo'),ganancia_pct:n('p-gan'),ganancia_aroma_pct:n('p-ganaroma')||0,envasado_pct:n('p-envp'),costo:window._costo||0,precio_sugerido:window._sugerido||0,precio_venta:n('p-pventa')||window._sugerido||0,stock:n('p-stock'),stock_minimo:n('p-smin')}).select().single()
  if(error){toast('error','Error: '+error.message);return}
  // Guardar otros (tapas, precintos, etc.)
  const otrosNuevos=[]
  document.querySelectorAll('.otro-row').forEach(row=>{
    const idx=row.dataset.otroidx
    const oi=document.getElementById('otro-ins-'+idx)?.value||null
    const oc=Math.max(1,parseFloat(row.querySelector('.otro-cant')?.value)||1)
    if(oi)otrosNuevos.push({producto_id:prod.id,insumo_id:oi,cantidad:oc})
  })
  if(otrosNuevos.length){
    const{error:eOtrosIns}=await sb.from('producto_otros').insert(otrosNuevos)
    if(eOtrosIns){console.error('producto_otros insert:',eOtrosIns);toast('error','El producto se creó, pero los "otros" no se guardaron: '+eOtrosIns.message)}
  }
  // Guardar variedades
  const variedades=[]
  document.querySelectorAll('.var-row').forEach(row=>{
    const idx=row.dataset.varidx
    const vn=row.querySelector('.var-nom')?.value?.trim()
    const vs=parseFloat(row.querySelector('.var-stock')?.value)||0
    const vi=document.getElementById('var-ins-'+idx)?.value||null
    const vc=parseFloat(row.querySelector('.var-cins')?.value)||0
    if(vn)variedades.push({producto_id:prod.id,nombre:vn,stock:vs,insumo_id:vi||null,cantidad_insumo:vc})
  })
  if(variedades.length){
    await sb.from('producto_variedades').insert(variedades)
    // Para el insumo base necesitamos cantidad_insumo del producto
    const cantBase=n('p-cins')||prod.cantidad_insumo||0
    const insBaseId=v('p-ins')||prod.insumo_id||null
    let insBaseStock=null
    if(insBaseId&&cantBase>0){
      const {data:ib}=await sb.from('insumos').select('id,stock,stock_minimo,ppu,volumen_compra').eq('id',insBaseId).single()
      insBaseStock=ib
    }
    let stockTotal=0
    for(const vr of variedades){
      if(!vr.stock||vr.stock<=0)continue
      stockTotal+=vr.stock
      // Descontar aroma (insumo de la variedad)
      if(vr.insumo_id&&vr.cantidad_insumo>0){
        const {data:ia}=await sb.from('insumos').select('id,stock,stock_minimo,ppu,volumen_compra').eq('id',vr.insumo_id).single()
        if(ia&&!esIlimitado(ia)){
          await sb.from('insumos').update({stock:Math.max(0,ia.stock-vr.cantidad_insumo*vr.stock)}).eq('id',vr.insumo_id)
        }
      }
      // Descontar insumo base por cada unidad de esta variedad
      if(insBaseStock&&!esIlimitado(insBaseStock)){
        const descBase=cantBase*vr.stock
        await sb.from('insumos').update({stock:Math.max(0,insBaseStock.stock-descBase)}).eq('id',insBaseId)
        insBaseStock={...insBaseStock,stock:Math.max(0,insBaseStock.stock-descBase)}
      }
    }
    // Actualizar stock general del producto con la suma de variedades
    if(stockTotal>0)await sb.from('productos').update({stock:stockTotal}).eq('id',prod.id)
  }
  cacheInvalidate('productos');cacheInvalidate('insumos');toast('success','Producto guardado ✅');cerrarModal();renderInventario()
}
window.modalVerProducto=async function(id){
  const [{data:p},{data:variedades},{data:producciones}]=await Promise.all([
    sb.from('productos').select('*').eq('id',id).single(),
    sb.from('producto_variedades').select('*').eq('producto_id',id).order('nombre'),
    sb.from('producciones_producto').select('*').eq('producto_id',id).eq('estado','activa').order('created_at',{ascending:false}).limit(5)
  ])
  const tieneVariedades=variedades&&variedades.length>0
  const ro=esInvitado()
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">📦 ${p.nombre}</div>
    ${p.descripcion?`<div style="color:var(--muted);font-size:13px;margin-bottom:12px">${p.descripcion}</div>`:''}
    <button class="btn btn-ghost" style="margin-bottom:14px;width:100%" onclick="generarCatalogoProductoPDF('${p.id}')">📄 Crear catálogo de este producto</button>
    <div class="card" style="margin-bottom:14px">

      <div class="list-item" style="cursor:default"><span style="color:var(--muted)">P. Venta</span><strong style="color:var(--accent2)">$${Number(p.precio_venta).toFixed(2)}</strong></div>
      ${!tieneVariedades?`<div class="list-item" style="cursor:default"><span style="color:var(--muted)">Stock</span><strong>${p.stock} u</strong></div>`:''}
    </div>
    ${tieneVariedades?`
      <div class="section-title">Variedades</div>
      <div class="card" style="margin-bottom:14px">
        ${variedades.map(v=>`<div class="list-item" style="cursor:default"><span>${v.nombre}</span><strong>${v.stock} u</strong></div>`).join('')}
      </div>
      ${ro?'':`<div class="section-title">Producir</div>
      <div class="form-group"><label class="form-label">Variedad</label>
        <select class="form-select" id="pp-variedad">${variedades.map(v=>'<option value="'+v.id+'">'+v.nombre+' (stock: '+v.stock+')</option>').join('')}</select>
      </div>`}`:(ro?'':'<div class="section-title">Producir</div>')}
    ${ro?'<div style="font-size:12px;color:var(--muted);margin:6px 0 14px">👁 Solo lectura. Iniciá sesión desde Opciones para producir o modificar.</div>':`
    <div class="form-group"><label class="form-label">Cantidad a producir</label><input class="form-input" id="pp-cant" type="number" value="1" min="1"></div>
    <button class="btn btn-success" onclick="producirProducto('${p.id}','${p.nombre.replace(/'/g,"\\'")}')">✅ Producir y descontar insumo</button>
    ${producciones?.length?`
      <div class="section-title" style="margin-top:16px">Producciones activas (reversibles)</div>
      <div class="card">
        ${producciones.map(pr=>`<div class="list-item">
          <div class="list-item-left">
            <div class="list-item-title">${pr.cantidad} u — ${new Date(pr.created_at).toLocaleDateString('es-AR')}</div>
            <div class="list-item-sub">Insumo descontado: ${pr.cantidad_insumo} u</div>
          </div>
          <button class="btn btn-danger btn-sm" style="font-size:11px;padding:4px 8px"
            onclick="pedirConfirmacionSegura({titulo:'🚫 Anular producción',descripcion:'Se revertirá el stock del producto y se devolverán los insumos consumidos.',onConfirm:m=>anularProduccion('${pr.id}',m)})">Anular</button>
        </div>`).join('')}
      </div>`:''}
    ${puede('producto_editar')?'<button class="btn btn-ghost" style="margin-top:8px;width:100%;border-color:var(--warn);color:var(--warn)" onclick="modalNuevoProducto(\''+p.id+'\')">✏️ Editar producto</button>':''}
    <div class="btn-row" style="margin-top:8px">
      <button class="btn btn-ghost" style="flex:1" onclick="cerrarModal()">Cancelar</button>
      <button class="btn btn-danger btn-sm" style="flex:0.5" onclick="pedirConfirmacionSegura({titulo:'🗑 Eliminar producto',descripcion:'El producto se desactivará. No revierte producciones previas.',conMotivo:false,onConfirm:()=>eliminarProducto('${p.id}')})">🗑 Eliminar</button>
    </div>`}`)
}
window.modalEditarProducto=async function(id){
  if(!puede('producto_editar')){denegarPermiso();return}
  const [{data:p},{data:vars},{data:insData}]=await Promise.all([
    sb.from('productos').select('*').eq('id',id).single(),
    sb.from('producto_variedades').select('*').eq('producto_id',id).order('nombre'),
    sb.from('insumos').select('id,nombre,ppu,tipo,stock,stock_minimo,volumen_compra').eq('activo',true).order('nombre')
  ])
  window._insumosCache=insData||[]
  window._varIdx=500
  const ins=insData||[]
  const mkOpts=(selId)=>ins.map(i=>'<option value="'+i.id+'"'+(i.id===selId?' selected':'')+' data-ppu="'+i.ppu+'">'+i.nombre+' $'+Number(i.ppu).toFixed(2)+'</option>').join('')
  const mkSel=(fId,selId,cantVal,cantId)=>'<div style="display:flex;gap:8px"><select class="form-select" id="'+fId+'" onchange="recalcProd()" style="flex:1"><option value="">Ninguno</option>'+mkOpts(selId)+'</select><input class="form-input" id="'+cantId+'" type="number" min="1" value="'+(cantVal||1)+'" style="max-width:70px" oninput="recalcProd()"></div>'
  const varRows=vars.map((vr,vi)=>{
    const idx=500+vi
    const aroNom=ins.find(i=>i.id===vr.insumo_id)?.nombre||''
    const aroPpu=ins.find(i=>i.id===vr.insumo_id)?.ppu||0
    return '<div class="var-row" data-varidx="'+idx+'" data-varid="'+vr.id+'" style="border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:10px;display:flex;flex-direction:column;gap:8px">'+
      '<div style="display:flex;gap:8px;align-items:center">'+
      '<input class="form-input var-nom" value="'+vr.nombre+'" placeholder="Nombre variedad" style="flex:1">'+
      '<button class="dyn-remove" onclick="this.closest(\'.var-row\').remove()">✕</button></div>'+
      '<div class="searchsel" id="var-ins-wrap-'+idx+'">'+
      '<input class="searchsel-input var-ins-search" id="var-ins-search-'+idx+'" placeholder="Buscar aroma..." autocomplete="off" oninput="filtrarVarIns('+idx+')" onfocus="filtrarVarIns('+idx+')" value="'+aroNom+'">'+
      '<input type="hidden" class="var-ins-val" id="var-ins-'+idx+'" value="'+(vr.insumo_id||'')+'" data-ppu="'+aroPpu+'">'+
      '<div class="searchsel-list" id="var-ins-list-'+idx+'"></div></div>'+
      '<div style="display:flex;gap:8px">'+
      '<div class="form-group" style="flex:1;margin:0"><label class="form-label">Cantidad/u</label>'+
      '<input class="form-input var-cins" type="number" value="'+(vr.cantidad_insumo||0)+'" placeholder="Ej: 20"></div>'+
      '<div class="form-group" style="flex:1;margin:0"><label class="form-label">Stock actual</label>'+
      '<input class="form-input var-stock" type="number" value="'+(vr.stock||0)+'"></div></div></div>'
  }).join('')
  const insNom=ins.find(i=>i.id===p.insumo_id)?.nombre||''
  abrirModal('<button class="modal-close" onclick="cerrarModal()">✕</button>'+
    '<div class="modal-title" style="color:var(--warn)">✏️ Editar: '+p.nombre+'</div>'+
    '<div style="font-size:12px;color:var(--warn);margin-bottom:12px">⚠️ Administrador — cambios directos</div>'+
    '<div class="form-group"><label class="form-label">Nombre</label><input class="form-input" id="ep-nom" value="'+p.nombre.replace(/"/g,'&quot;')+'"></div>'+
    '<div class="form-group"><label class="form-label">Marca / Subcategoría</label><input class="form-input" id="ep-cat" value="'+(p.categoria||'')+'"></div>'+
    '<div class="form-group"><label class="form-label">Descripción <span style="color:var(--muted);font-size:12px">(para el catálogo)</span></label><textarea class="form-input" id="ep-desc" rows="2">'+(p.descripcion||'')+'</textarea></div>'+
    '<div class="searchsel" id="ep-ins-wrap">'+
    '<input class="searchsel-input" id="ep-ins-search" placeholder="Insumo/fórmula principal..." autocomplete="off" oninput="filtrarEpIns()" onfocus="filtrarEpIns()" value="'+insNom+'">'+
    '<input type="hidden" id="ep-ins" value="'+(p.insumo_id||'')+'">'+
    '<div class="searchsel-list" id="ep-ins-list"></div></div>'+
    '<div class="form-group"><label class="form-label">Cantidad por unidad</label><input class="form-input" id="ep-cins" type="number" value="'+(p.cantidad_insumo||0)+'"></div>'+
    '<div class="grid-2">'+
    '<div class="form-group"><label class="form-label">Precio venta</label><input class="form-input" id="ep-pventa" type="number" value="'+p.precio_venta+'"></div>'+
    '<div class="form-group"><label class="form-label">Stock general</label><input class="form-input" id="ep-stock" type="number" value="'+p.stock+'"></div></div>'+
    '<div class="grid-2">'+
    '<div class="form-group"><label class="form-label">MO prod %</label><input class="form-input" id="ep-mo" type="number" value="'+(p.mo_pct||0)+'"></div>'+
    '<div class="form-group"><label class="form-label">Ganancia %</label><input class="form-input" id="ep-gan" type="number" value="'+(p.ganancia_pct||0)+'"></div>'+
    '<div class="form-group"><label class="form-label">Envasado %</label><input class="form-input" id="ep-envp" type="number" value="'+(p.envasado_pct||0)+'"></div>'+
    '<div class="form-group"><label class="form-label">Stock mínimo</label><input class="form-input" id="ep-smin" type="number" value="'+(p.stock_minimo||0)+'"></div></div>'+
    '<div class="section-title" style="margin-top:8px">Variedades</div>'+
    '<div id="ep-vars-list">'+varRows+'</div>'+
    '<button class="btn btn-ghost btn-sm" style="margin-bottom:12px" onclick="addVarEditar()">+ Agregar variedad</button>'+
    '<div style="display:flex;gap:8px">'+
    '<button class="btn btn-primary" style="flex:1" onclick="actualizarProducto(\''+id+'\')">💾 Guardar</button>'+
    '<button class="btn btn-ghost" style="flex:1" onclick="modalVerProducto(\''+id+'\')">Cancelar</button></div>')
  document.addEventListener('click',cerrarSearchselFuera)
}

window.filtrarEpIns=function(){
  const q=(document.getElementById('ep-ins-search')?.value||'').toLowerCase()
  const opts=(window._insumosCache||[]).filter(i=>i.nombre.toLowerCase().includes(q))
  const list=document.getElementById('ep-ins-list')
  if(!list)return
  list.innerHTML=''
  opts.forEach(i=>{const d=document.createElement('div');d.className='searchsel-opt';d.textContent=i.nombre;d.onclick=()=>{document.getElementById('ep-ins').value=i.id;document.getElementById('ep-ins-search').value=i.nombre;list.classList.remove('open')};list.appendChild(d)})
  list.classList.add('open')
}

window.addVarEditar=function(){
  const idx=window._varIdx++
  const d=document.createElement('div')
  d.className='var-row'
  d.dataset.varidx=idx
  d.dataset.varid='new'
  d.style.cssText='border:1px solid var(--border);border-radius:10px;padding:12px;margin-bottom:10px;display:flex;flex-direction:column;gap:8px'
  d.innerHTML='<div style="display:flex;gap:8px;align-items:center"><input class="form-input var-nom" placeholder="Nombre" style="flex:1"><button class="dyn-remove" onclick="this.closest(\'.var-row\').remove()">✕</button></div>'+
    '<div class="searchsel" id="var-ins-wrap-'+idx+'"><input class="searchsel-input var-ins-search" id="var-ins-search-'+idx+'" placeholder="Buscar aroma..." autocomplete="off" oninput="filtrarVarIns('+idx+')" onfocus="filtrarVarIns('+idx+')"><input type="hidden" class="var-ins-val" id="var-ins-'+idx+'" data-ppu="0"><div class="searchsel-list" id="var-ins-list-'+idx+'"></div></div>'+
    '<div style="display:flex;gap:8px"><div class="form-group" style="flex:1;margin:0"><label class="form-label">Cantidad/u</label><input class="form-input var-cins" type="number" placeholder="Ej: 20"></div><div class="form-group" style="flex:1;margin:0"><label class="form-label">Stock</label><input class="form-input var-stock" type="number" value="0"></div></div>'
  document.getElementById('ep-vars-list').appendChild(d)
}

window.actualizarProducto=async function(id){
  const nom=v('p-nom');if(!nom){toast('error','El nombre es obligatorio');return}
  recalcProd()
  const {error:updErr}=await sb.from('productos').update({
    nombre:nom,
    categoria:v('p-cat')||null,
    categoria_general:v('p-catg')||null,
    descripcion:v('p-desc')||null,
    insumo_id:v('p-ins')||null,
    cantidad_insumo:n('p-cins'),
    envase_id:v('p-env')||null,
    etiqueta_id:v('p-etiq')||null,
    etiqueta_trasera_id:v('p-etiq-trasera')||null,
    mo_pct:n('p-mo'),ganancia_pct:n('p-gan'),ganancia_aroma_pct:n('p-ganaroma')||0,envasado_pct:n('p-envp'),
    costo:window._costo||0,precio_sugerido:window._sugerido||0,
    precio_venta:n('p-pventa')||window._sugerido||0,
    stock:n('p-stock'),stock_minimo:n('p-smin')
  }).eq('id',id)
  if(updErr){toast('error','Error al guardar: '+updErr.message);return}
  const rows=[...document.querySelectorAll('#variedades-list .var-row')]
  const domIds=[]
  for(const row of rows){
    const idx=row.dataset.varidx
    const varId=row.dataset.varid
    const vnom=row.querySelector('.var-nom')?.value?.trim()
    if(!vnom)continue
    const vi=document.getElementById('var-ins-'+idx)?.value||null
    const vc=parseFloat(row.querySelector('.var-cins')?.value)||0
    const vs=parseFloat(row.querySelector('.var-stock')?.value)||0
    if(varId&&varId!=='undefined'&&varId!=='new'){
      const {error:e1}=await sb.from('producto_variedades').update({nombre:vnom,stock:vs,insumo_id:vi||null,cantidad_insumo:vc}).eq('id',varId)
      if(e1){toast('error','Error en variedad "'+vnom+'": '+e1.message);return}
      domIds.push(varId)
    }else{
      const {data:nv,error:e2}=await sb.from('producto_variedades').insert({producto_id:id,nombre:vnom,stock:vs,insumo_id:vi||null,cantidad_insumo:vc}).select().single()
      if(e2){toast('error','Error en variedad "'+vnom+'": '+e2.message);return}
      if(nv)domIds.push(nv.id)
    }
  }
  const {data:varDB}=await sb.from('producto_variedades').select('id').eq('producto_id',id)
  for(const vr of varDB||[]){if(!domIds.includes(vr.id))await sb.from('producto_variedades').delete().eq('id',vr.id)}
  // Sincronizar otros (tapas, precintos, etc.)
  const otroRows=[...document.querySelectorAll('#otros-list .otro-row')]
  const otroDomIds=[]
  for(const row of otroRows){
    const idx=row.dataset.otroidx
    const otroId=row.dataset.otroid
    const oi=document.getElementById('otro-ins-'+idx)?.value||null
    const oc=Math.max(1,parseFloat(row.querySelector('.otro-cant')?.value)||1)
    if(!oi)continue
    if(otroId&&otroId!=='undefined'&&otroId!=='new'){
      const {error:e3}=await sb.from('producto_otros').update({insumo_id:oi,cantidad:oc}).eq('id',otroId)
      if(e3){toast('error','Error en "otro": '+e3.message);return}
      otroDomIds.push(otroId)
    }else{
      const {data:no,error:e4}=await sb.from('producto_otros').insert({producto_id:id,insumo_id:oi,cantidad:oc}).select().single()
      if(e4){toast('error','Error en "otro": '+e4.message);return}
      if(no)otroDomIds.push(no.id)
    }
  }
  const {data:otrosDB}=await sb.from('producto_otros').select('id').eq('producto_id',id)
  for(const ot of otrosDB||[]){if(!otroDomIds.includes(ot.id))await sb.from('producto_otros').delete().eq('id',ot.id)}
  cacheInvalidate('productos');cacheInvalidate('insumos')
  toast('success','Producto actualizado ✅')
  cerrarModal();renderInventario()
}

window.producirProducto=async function(id,nom){
  const cant=n('pp-cant');if(!cant){toast('error','Ingresá una cantidad');return}
  const variedadId=document.getElementById('pp-variedad')?.value||null
  const {data:p}=await sb.from('productos').select('*,insumos(id,stock,nombre,stock_minimo,ppu,volumen_compra)').eq('id',id).single()
  const nec=p.cantidad_insumo*cant

  // Primero se juntan TODOS los faltantes (insumo base y aroma) para avisar una sola vez, antes de tocar nada
  let vr=null,vi=null,descAroma=0
  if(variedadId){
    const r1=await sb.from('producto_variedades').select('stock,insumo_id,cantidad_insumo').eq('id',variedadId).single()
    vr=r1.data
    if(vr&&vr.insumo_id&&vr.cantidad_insumo>0){
      const r2=await sb.from('insumos').select('id,stock,nombre,stock_minimo,ppu,volumen_compra').eq('id',vr.insumo_id).single()
      vi=r2.data;descAroma=vr.cantidad_insumo*cant
    }
  }
  const faltanP=[]
  if(p.insumos&&!esIlimitado(p.insumos)&&p.insumos.stock<nec)faltanP.push({nombre:p.insumos.nombre,hay:Number(p.insumos.stock)||0,necesita:nec})
  if(vi&&!esIlimitado(vi)&&vi.stock<descAroma)faltanP.push({nombre:vi.nombre+' (aroma)',hay:Number(vi.stock)||0,necesita:descAroma})
  if(faltanP.length&&!await confirmarFaltantes(faltanP,'Vas a producir '+cant+' u de "'+nom+'"'))return

  // 1. Descontar insumo base
  if(p.insumos&&!esIlimitado(p.insumos)){
    await sb.from('insumos').update({stock:Math.max(0,p.insumos.stock-nec)}).eq('id',p.insumo_id)
  }
  if(variedadId){
    // 2. Descontar aroma de la variedad
    if(vi&&!esIlimitado(vi))await sb.from('insumos').update({stock:Math.max(0,vi.stock-descAroma)}).eq('id',vr.insumo_id)
    // 3. Sumar stock a la variedad Y al stock general del producto
    await sb.from('producto_variedades').update({stock:vr.stock+cant}).eq('id',variedadId)
    await sb.from('productos').update({stock:p.stock+cant}).eq('id',id)
  }else{
    await sb.from('productos').update({stock:p.stock+cant}).eq('id',id)
  }
  await sb.from('producciones_producto').insert({producto_id:id,cantidad:cant,insumo_id:p.insumo_id||null,cantidad_insumo:nec,variedad_id:variedadId,estado:'activa'})
  cacheInvalidate('insumos');toast('success',cant+' u de "'+nom+'" producidas ✅');cerrarModal();renderInventario()
}
window.anularProduccion=async function(prodId,motivo){
  const {data:prod}=await sb.from('producciones_producto').select('*').eq('id',prodId).single()
  if(prod.estado==='anulada'){toast('warn','Ya fue anulada');return}
  if(prod.variedad_id){
    const {data:vr}=await sb.from('producto_variedades').select('stock,insumo_id,cantidad_insumo').eq('id',prod.variedad_id).single()
    // Devolver insumo de variedad
    if(vr.insumo_id&&vr.cantidad_insumo>0){
      const {data:vi}=await sb.from('insumos').select('id,stock').eq('id',vr.insumo_id).single()
      if(vi)await sb.from('insumos').update({stock:vi.stock+vr.cantidad_insumo*prod.cantidad}).eq('id',vr.insumo_id)
    }
    await sb.from('producto_variedades').update({stock:Math.max(0,vr.stock-prod.cantidad)}).eq('id',prod.variedad_id)
  }else{
    const {data:p}=await sb.from('productos').select('stock').eq('id',prod.producto_id).single()
    await sb.from('productos').update({stock:Math.max(0,p.stock-prod.cantidad)}).eq('id',prod.producto_id)
  }
  if(prod.insumo_id&&prod.cantidad_insumo>0){
    const {data:ins}=await sb.from('insumos').select('stock').eq('id',prod.insumo_id).single()
    await sb.from('insumos').update({stock:ins.stock+prod.cantidad_insumo}).eq('id',prod.insumo_id)
  }
  await sb.from('producciones_producto').update({estado:'anulada',motivo_anulacion:motivo}).eq('id',prodId)
  await auditar({tipo:'anulacion_produccion',referencia_id:prodId,descripcion:'Producción anulada',motivo})
  cacheInvalidate('productos');cacheInvalidate('insumos')
  toast('success','Producción anulada — stock revertido ✅');renderInventario()
}
window.eliminarProducto=async function(id){
  await sb.from('productos').update({activo:false}).eq('id',id)
  await auditar({tipo:'eliminacion',referencia_id:id,descripcion:'Producto eliminado'})
  cacheInvalidate('productos');toast('warn','Producto eliminado');renderInventario()
}

