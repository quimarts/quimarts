//@@ QuimArts · Proveedores: módulo y campo "elegir o crear" para insumos y compras
//@@ (archivo 04-proveedores.js: se carga en orden, comparte el ámbito global con los demás)
// ── PROVEEDORES ──────────────────────────────────────────
// Tabla "proveedores" (nombre, dirección, teléfono, web, notas). Los insumos apuntan a un proveedor con insumos.proveedor_id.
async function provLista(forzar){
  let d=forzar?null:cacheGet('proveedores')
  if(!d){
    const r=await sb.from('proveedores').select('*').order('nombre')
    window._provError=r.error?(r.error.message||'error'):null
    d=r.error?[]:(r.data||[])
    cacheSet('proveedores',d)
  }
  return d
}
function provNombre(id,lista){const p=(lista||[]).find(x=>x.id===id);return p?p.nombre:''}
// Campo de proveedor "escribir o elegir": sugiere los existentes y, si se escribe uno nuevo, se crea al guardar
function provSelectHtml(id,sel,provs){
  return `<div class="form-group"><label class="form-label">Proveedor <span style="color:var(--muted);font-size:12px">(elegí uno o escribí uno nuevo: se crea solo)</span></label>
    <input class="form-input" id="${id}" list="${id}-dl" value="${escHtml(provNombre(sel,provs))}" placeholder="Opcional" autocomplete="off">
    <datalist id="${id}-dl">${provs.map(p=>`<option value="${escHtml(p.nombre)}">`).join('')}</datalist></div>`
}
// Devuelve el proveedor con ese nombre; si no existe lo crea (solo el nombre, el resto se completa después en el módulo Proveedores)
async function provAsegurar(texto){
  const nombre=String(texto||'').trim().replace(/\s+/g,' ')
  if(!nombre)return {ok:true,id:null,nombre:''}
  let lista=await provLista()
  let p=lista.find(x=>x.nombre.trim().toLowerCase()===nombre.toLowerCase())
  if(p)return {ok:true,id:p.id,nombre:p.nombre}
  lista=await provLista(true)                       // por si otro dispositivo lo creó hace un momento
  p=lista.find(x=>x.nombre.trim().toLowerCase()===nombre.toLowerCase())
  if(p)return {ok:true,id:p.id,nombre:p.nombre}
  const r=await insConOp('proveedores',{nombre},true)
  if(r.error||!r.data){
    toast('error',/proveedores/.test(r.error?.message||'')&&/relation|does not exist|schema cache/.test(r.error?.message||'')?'Falta crear la tabla de proveedores (SQL de proveedores)':'No se pudo crear el proveedor: '+(r.error?.message||''))
    return {ok:false}
  }
  await auditar({tipo:'alta_proveedor',referencia_id:r.data.id,descripcion:'Proveedor "'+nombre+'" creado desde '+(_paginaActual||'un formulario')})
  cacheInvalidate('proveedores')
  toast('success','Proveedor "'+nombre+'" creado — completá sus datos en Proveedores')
  return {ok:true,id:r.data.id,nombre,creado:true}
}
// Solo enlaces http/https (evita "javascript:" en el campo web)
function webSegura(u){
  u=String(u||'').trim();if(!u)return ''
  if(!/^https?:\/\//i.test(u))u='https://'+u
  try{const x=new URL(u);return /^https?:$/.test(x.protocol)?x.href:''}catch(e){return ''}
}
function telSeguro(t){return String(t||'').replace(/[^0-9+]/g,'')}

async function renderProveedores(){
  const c=document.getElementById('content');c.innerHTML=skeleton(4)
  const [lista,{data:ins}]=await Promise.all([provLista(true),sb.from('insumos').select('id,proveedor_id').eq('activo',true)])
  const cant={};(ins||[]).forEach(i=>{if(i.proveedor_id)cant[i.proveedor_id]=(cant[i.proveedor_id]||0)+1})
  const falta=window._provError&&/proveedor/i.test(window._provError)
  document.getElementById('content').innerHTML=`
    ${falta?'<div style="background:rgba(245,166,35,.08);border:1px solid rgba(245,166,35,.3);border-radius:8px;padding:12px;margin-bottom:14px;font-size:13px;color:var(--warn)">⚠️ Falta crear la tabla de proveedores en Supabase. Corré el SQL de proveedores (SQL Editor → Run) y recargá.</div>':''}
    <button class="btn btn-primary" style="margin-bottom:16px" onclick="modalProveedor()">+ Nuevo proveedor</button>
    <div class="card">${!lista.length?'<div class="loading">Sin proveedores cargados</div>':lista.map(p=>{
      const n=cant[p.id]||0
      const sub=[p.telefono,n+' insumo'+(n===1?'':'s')].filter(Boolean).map(escHtml).join(' · ')
      return `<div class="list-item" onclick="modalVerProveedor('${p.id}')"><div class="list-item-left"><div class="list-item-title">${escHtml(p.nombre)}</div><div class="list-item-sub">${sub}</div></div><div class="list-item-right"><span style="color:var(--muted)">›</span></div></div>`
    }).join('')}</div>`
}

window.modalVerProveedor=async function(id){
  const [{data:p},{data:ins}]=await Promise.all([
    sb.from('proveedores').select('*').eq('id',id).single(),
    sb.from('insumos').select('id,nombre,ppu,tipo,volumen_compra,precio_compra').eq('activo',true).eq('proveedor_id',id).order('nombre')
  ])
  if(!p){toast('error','No se encontró el proveedor');return}
  const web=webSegura(p.web),tel=telSeguro(p.telefono)
  const fila=(k,val)=>val?`<div class="list-item" style="cursor:default;align-items:flex-start"><span style="color:var(--muted);flex-shrink:0;margin-right:12px">${k}</span><span style="text-align:right;word-break:break-word">${val}</span></div>`:''
  const lista=ins||[]
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">🏭 ${escHtml(p.nombre)}</div>
    <div class="card" style="margin-bottom:14px">
      ${fila('Dirección',escHtml(p.direccion))}
      ${fila('Teléfono',p.telefono?(tel?`<a href="tel:${tel}" style="color:var(--accent)">${escHtml(p.telefono)}</a>`:escHtml(p.telefono)):'')}
      ${fila('Web',p.web?(web?`<a href="${escHtml(web)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">${escHtml(p.web)}</a>`:escHtml(p.web)):'')}
      ${!(p.direccion||p.telefono||p.web)?'<div class="loading" style="padding:14px">Sin datos de contacto</div>':''}
    </div>
    ${p.notas?`<div class="section-title">Notas</div><div class="card" style="margin-bottom:14px"><div style="padding:12px 16px;font-size:13px;white-space:pre-wrap;word-break:break-word">${escHtml(p.notas)}</div></div>`:''}
    <div class="section-title">Insumos de este proveedor (${lista.length})</div>
    <div class="card" style="margin-bottom:14px">${lista.length?lista.map(i=>`<div class="list-item" style="cursor:default"><div class="list-item-left"><div class="list-item-title">${escHtml(i.nombre)}</div></div><div class="list-item-right"><span style="font-weight:700">${esIlimitado(i)?'—':'$'+Number(i.ppu||0).toFixed(2)}</span><span style="font-size:11px;color:var(--muted)">PPG/U</span></div></div>`).join(''):'<div class="loading" style="padding:14px">Ningún insumo asignado todavía. Elegilo desde el insumo, en el campo Proveedor.</div>'}</div>
    <div class="btn-row">
      <button class="btn btn-primary" onclick="modalProveedor('${p.id}')">✏️ Editar</button>
      <button class="btn btn-danger btn-sm" style="flex:0.4" onclick="eliminarProveedor('${p.id}')">🗑</button>
    </div>`)
}

window.modalNuevoProveedor=function(){modalProveedor()}
window.modalProveedor=async function(id){
  let p={nombre:'',direccion:'',telefono:'',web:'',notas:''}
  if(id){const r=await sb.from('proveedores').select('*').eq('id',id).single();if(!r.data){toast('error','No se encontró el proveedor');return};p=r.data}
  const a=x=>escHtml(x||'')
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">${id?'✏️ Editar proveedor':'🏭 Nuevo proveedor'}</div>
    <div class="form-group"><label class="form-label">Nombre o razón social *</label><input class="form-input" id="pv-nom" maxlength="120" value="${a(p.nombre)}" placeholder="Ej: Droguería Central S.R.L."></div>
    <div class="form-group"><label class="form-label">Dirección</label><input class="form-input" id="pv-dir" maxlength="200" value="${a(p.direccion)}"></div>
    <div class="grid-2">
      <div class="form-group"><label class="form-label">Teléfono</label><input class="form-input" id="pv-tel" type="tel" maxlength="40" value="${a(p.telefono)}"></div>
      <div class="form-group"><label class="form-label">Web</label><input class="form-input" id="pv-web" maxlength="200" autocapitalize="off" value="${a(p.web)}" placeholder="www..."></div>
    </div>
    <div class="form-group"><label class="form-label">Notas</label><textarea class="form-input" id="pv-notas" rows="4" maxlength="2000" placeholder="Condiciones de pago, días de entrega, contacto, mínimo de compra…">${a(p.notas)}</textarea></div>
    <button class="btn btn-primary" onclick="guardarProveedor(${id?`'${id}'`:'null'})">Guardar proveedor</button>`)
}
window.guardarProveedor=async function(id){
  const nombre=v('pv-nom');if(!nombre){toast('error','El nombre es obligatorio');return}
  const fila={nombre,direccion:v('pv-dir')||null,telefono:v('pv-tel')||null,web:v('pv-web')||null,notas:v('pv-notas')||null}
  const lista=await provLista(true)
  if(lista.some(x=>x.id!==id&&x.nombre.trim().toLowerCase()===nombre.toLowerCase())){toast('error','Ya existe un proveedor con ese nombre');return}
  let error
  if(id){
    ;({error}=await sb.from('proveedores').update({...fila,updated_at:new Date().toISOString()}).eq('id',id))
  }else{
    ;({error}=await insConOp('proveedores',fila))
  }
  if(error){toast('error',error.code==='23505'?'Ya existe un proveedor con ese nombre':'No se pudo guardar: '+error.message);return}
  await auditar({tipo:id?'modificacion_proveedor':'alta_proveedor',referencia_id:id||null,descripcion:'Proveedor "'+nombre+'" '+(id?'modificado':'creado')})
  cacheInvalidate('proveedores','insumos')
  toast('success','Proveedor guardado ✅')
  cerrarModal();if(_paginaActual==='proveedores')renderProveedores()
}
window.eliminarProveedor=function(id){
  pedirConfirmacionSegura({
    titulo:'🗑 Eliminar proveedor',
    descripcion:'Se borra el proveedor. Los insumos que lo tenían quedan "sin proveedor"; no se borra ningún insumo ni compra.',
    etiquetaMotivo:'Motivo',
    onConfirm:async(motivo)=>{
      const r1=await sb.from('insumos').update({proveedor_id:null}).eq('proveedor_id',id)
      if(r1.error&&!/proveedor_id/.test(r1.error.message||'')){toast('error','No se pudo eliminar: '+r1.error.message);return}
      const {error}=await sb.from('proveedores').delete().eq('id',id)
      if(error){toast('error','No se pudo eliminar: '+error.message);return}
      await auditar({tipo:'eliminacion',referencia_id:id,descripcion:'Proveedor eliminado',motivo})
      cacheInvalidate('proveedores','insumos')
      toast('warn','Proveedor eliminado 🗑')
      cerrarModal();if(_paginaActual==='proveedores')renderProveedores()
    }
  })
}

