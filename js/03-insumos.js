//@@ QuimArts · Insumos: lista, alta, edición y detalle
//@@ (archivo 03-insumos.js: se carga en orden, comparte el ámbito global con los demás)
async function renderInsumos(){
  const c=document.getElementById('content');c.innerHTML=skeleton(5)
  let data=cacheGet('insumos')
  if(!data){const r=await sb.from('insumos').select('*').eq('activo',true).order('nombre');data=r.data;cacheSet('insumos',data)}
  const provs=esInvitado()?[]:await provLista()
  const pt=i=>{const nm=i.proveedor_id?provNombre(i.proveedor_id,provs):'';return nm?' · 🏭 '+escHtml(nm):''}
  document.getElementById('content').innerHTML=`
    ${esInvitado()?'<div style="font-size:12px;color:var(--muted);margin-bottom:12px">👁 Modo consulta: iniciá sesión (Opciones) para modificar.</div>':`<button class="btn btn-primary" style="margin-bottom:${puede('insumo_excel')?'10':'16'}px" onclick="modalNuevoInsumo()">+ Nuevo insumo</button>`}
    ${puede('insumo_excel')&&!esInvitado()?`<div class="btn-row" style="margin-bottom:16px">
      <button class="btn btn-ghost" style="flex:1" onclick="descargarInsumosExcel()">⬇️ Descarga</button>
      <button class="btn btn-ghost" style="flex:1" onclick="document.getElementById('insumos-file').click()">⬆️ Carga</button>
      <input type="file" id="insumos-file" accept=".xlsx,.xls,.csv" style="display:none" onchange="cargarInsumosExcel(this)">
    </div>`:''}
    <div class="card">${!data?.length?'<div class="loading">Sin insumos cargados</div>':data.map(i=>{
      if(esIlimitado(i))return`<div class="list-item" onclick="${(esInvitado()||!puede('insumo_editar'))?'modalVerInsumo':'modalEditarInsumo'}('${i.id}')"><div class="list-item-left"><div class="list-item-title">${i.nombre}</div><div class="list-item-sub">${i.categoria||'Sin categoria'}${pt(i)}${esInvitado()?'':' · PPG/U: $0'}</div></div><div class="list-item-right"><span style="font-weight:700;color:var(--accent);font-size:18px">∞</span><span class="badge badge-purple">Ilimitado</span></div></div>`
      const [cls,lbl,pct]=estadoInsumo(i.stock,i.stock_minimo)
      const pr=Math.min(Math.round(pct),100)
      const bc=cls==='green'?'var(--accent2)':cls==='warn'?'var(--warn)':'var(--danger)'
      return`<div class="list-item" onclick="${(esInvitado()||!puede('insumo_editar'))?'modalVerInsumo':'modalEditarInsumo'}('${i.id}')"><div class="list-item-left"><div class="list-item-title">${i.nombre}</div><div class="list-item-sub">${i.categoria||'Sin categoria'}${pt(i)}${esInvitado()?'':' · PPG/U: $'+Number(i.ppu).toFixed(2)}</div><div class="pct-bar"><div class="pct-fill" style="width:${pr}%;background:${bc}"></div></div></div><div class="list-item-right"><span style="font-weight:700">${i.stock} u</span><span class="badge badge-${cls}">${lbl}</span></div></div>`
    }).join('')}</div>`
}

window.modalVerInsumo=async function(id){
  const {data:i}=await sb.from('insumos').select('*').eq('id',id).single()
  if(!i)return
  const inf=esIlimitado(i);const [cls,lbl,pct]=estadoInsumo(i.stock,i.stock_minimo)
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">🧪 ${i.nombre}</div>
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:16px">${inf?'<span class="badge badge-purple">Ilimitado</span>':'<span class="badge badge-'+cls+'">'+lbl+'</span>'}</div>
    <div class="card" style="margin-bottom:14px">
      <div class="list-item" style="cursor:default"><span style="color:var(--muted)">Categoría</span><strong>${i.categoria||'Sin categoría'}</strong></div>
      <div class="list-item" style="cursor:default"><span style="color:var(--muted)">Stock</span><strong>${inf?'Ilimitado':i.stock+' u'}</strong></div>
    </div>
    <div style="font-size:12px;color:var(--muted)">👁 Solo lectura. Iniciá sesión desde Opciones para modificar.</div>`)
}
window.modalNuevoInsumo=async function(){
  const provs=await provLista()
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">🧪 Nuevo insumo</div>
    <div class="form-group"><label class="form-label">Nombre *</label><input class="form-input" id="i-nom" placeholder="Ej: Acido Citrico"></div>
    <div class="form-group"><label class="form-label">Tipo</label>
      <select class="form-select" id="i-tipo">
        <option value="insumo">Insumo (materia prima)</option>
        <option value="envase">Envase</option>
        <option value="etiqueta">Etiqueta</option>
        <option value="otro">Otro (tapas, precintos, etc.)</option>
      </select>
    </div>
    <div class="form-group"><label class="form-label">Categoria</label><input class="form-input" id="i-cat" placeholder="Ej: Acidos, Solventes..."></div>
    ${provSelectHtml('i-prov','',provs)}
    <div style="background:rgba(160,120,247,.08);border:1px solid rgba(160,120,247,.3);border-radius:8px;padding:12px;margin-bottom:14px;font-size:12px;color:var(--label)">
      💡 Si dejás volumen, precio y stock en 0 se guarda como <strong style="color:#a078f7">Ilimitado</strong> (ej: agua de red)
    </div>
    <div class="grid-2">
      <div class="form-group"><label class="form-label">Volumen de compra</label><input class="form-input" id="i-vol" type="number" placeholder="Ej: 5000" oninput="calcPPUI()"></div>
      <div class="form-group"><label class="form-label">Precio total ($)</label><input class="form-input" id="i-precio" type="number" placeholder="Ej: 5000" oninput="calcPPUI()"></div>
    </div>
    <div id="i-ppuprev" style="color:var(--accent2);font-size:13px;font-weight:600;margin-bottom:14px"></div>
    <div class="form-group"><label class="form-label">Stock inicial</label><input class="form-input" id="i-stock" type="number" placeholder="0" value="0"></div>
    <div class="form-group"><label class="form-label">Stock mínimo <span style="color:var(--muted);font-size:12px">(alerta cuando llegue a este valor)</span></label><input class="form-input" id="i-minimo" type="number" placeholder="0" value="0"></div>
    <button class="btn btn-primary" onclick="guardarInsumo()">Guardar insumo</button>`)
}
window.calcPPUI=function(){const vol=parseFloat(document.getElementById('i-vol')?.value)||0;const precio=parseFloat(document.getElementById('i-precio')?.value)||0;const p=document.getElementById('i-ppuprev');if(p&&vol&&precio)p.textContent='PPG/U calculado: $'+(precio/vol).toFixed(2);else if(p)p.textContent=''}
window.guardarInsumo=async function(){
  const nom=v('i-nom');if(!nom){toast('error','El nombre es obligatorio');return}
  const tipo=v('i-tipo')||'insumo'
  const vol=n('i-vol'),precio=n('i-precio'),stock=n('i-stock'),minimo=n('i-minimo')
  const ppu=vol&&precio?Number((precio/vol).toFixed(2)):0
  const fila={nombre:nom,categoria:v('i-cat'),tipo,stock,stock_minimo:minimo,volumen_compra:vol,ppu,precio_compra:precio}
  const pr=await provAsegurar(v('i-prov'));if(!pr.ok)return
  const prov=pr.id
  let {error}=await sb.from('insumos').insert(prov?{...fila,proveedor_id:prov}:fila)
  if(error&&prov&&/proveedor_id/.test(error.message||'')){
    toast('warn','Falta correr el SQL de proveedores: el insumo se guarda sin proveedor')
    ;({error}=await sb.from('insumos').insert(fila))
  }
  if(error){toast('error','Error: '+error.message);return}
  cacheInvalidate('insumos');toast('success',(vol===0&&precio===0&&stock===0)?'Insumo ilimitado guardado':'Insumo guardado ✅')
  cerrarModal();renderInsumos()
}
window.modalEditarInsumo=async function(id){
  const [{data:i},provs]=await Promise.all([sb.from('insumos').select('*').eq('id',id).single(),provLista()])
  const inf=esIlimitado(i);const [cls,lbl,pct]=estadoInsumo(i.stock,i.stock_minimo)
  const tipoActual=i.tipo&&i.tipo!=='formula'?i.tipo:'insumo'
  const _badgeHtml=inf?'<span class="badge badge-purple">Ilimitado</span><span style="font-size:13px;color:var(--muted)">Sin stock ni costo</span>':'<span class="badge badge-'+cls+'">'+lbl+'</span><span style="font-size:13px;color:var(--muted)">'+i.stock+' u · '+Math.round(pct)+'% del volumen</span>'
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">✏️ ${i.nombre}</div>
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:16px">
      ${_badgeHtml}
    </div>
    <div class="form-group"><label class="form-label">Nombre</label><input class="form-input" id="ei-nom" value="${i.nombre}"></div>
    <div class="form-group"><label class="form-label">Tipo</label>
      <select class="form-select" id="ei-tipo">
        <option value="insumo" ${tipoActual==='insumo'?'selected':''}>Insumo (materia prima)</option>
        <option value="envase" ${tipoActual==='envase'?'selected':''}>Envase</option>
        <option value="etiqueta" ${tipoActual==='etiqueta'?'selected':''}>Etiqueta</option>
        <option value="otro" ${tipoActual==='otro'?'selected':''}>Otro (tapas, precintos, etc.)</option>
      </select>
    </div>
    <div class="form-group"><label class="form-label">Categoria</label><input class="form-input" id="ei-cat" value="${i.categoria||''}"></div>
    ${provSelectHtml('ei-prov',i.proveedor_id,provs)}
    <div class="form-group"><label class="form-label">Stock actual (u)</label><input class="form-input" id="ei-stock" type="number" value="${i.stock}"></div>
    <div class="grid-2">
      <div class="form-group"><label class="form-label">Volumen de compra</label><input class="form-input" id="ei-vol" type="number" value="${i.volumen_compra||0}" oninput="calcPPUEdit()"></div>
      <div class="form-group"><label class="form-label">Precio total ($)</label><input class="form-input" id="ei-precio" type="number" value="${i.precio_compra||0}" oninput="calcPPUEdit()"></div>
    </div>
    <div class="form-group"><label class="form-label">Stock mínimo <span style="color:var(--muted);font-size:12px">(alerta cuando llegue a este valor)</span></label><input class="form-input" id="ei-minimo" type="number" value="${i.stock_minimo||0}"></div>
    <div class="form-group"><label class="form-label">PPG/U <span style="color:var(--muted);font-size:12px">(se recalcula solo, o editalo manual)</span></label><input class="form-input" id="ei-ppu" type="number" value="${i.ppu}" step="0.01"></div>
    <div class="btn-row">
      <button class="btn btn-primary" onclick="actualizarInsumo('${id}')">Guardar cambios</button>
      <button class="btn btn-danger btn-sm" style="flex:0.4" onclick="eliminarInsumo('${id}')">🗑</button>
    </div>`)
}
window.calcPPUEdit=function(){const vol=parseFloat(document.getElementById('ei-vol')?.value)||0;const precio=parseFloat(document.getElementById('ei-precio')?.value)||0;if(vol&&precio)document.getElementById('ei-ppu').value=(precio/vol).toFixed(2)}

