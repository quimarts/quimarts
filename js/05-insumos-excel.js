//@@ QuimArts · Insumos: descarga y carga masiva por Excel (solo Administrador)
//@@ (archivo 05-insumos-excel.js: se carga en orden, comparte el ámbito global con los demás)
// ── CARGA / DESCARGA MASIVA DE INSUMOS (solo Administrador) ──────────────
const INS_TIPOS_OK=['insumo','envase','etiqueta','otro']
const INS_ALIAS={
  'id':'id',
  'nombre':'nombre','insumo':'nombre','producto':'nombre','articulo':'nombre','descripcion':'nombre',
  'tipo':'tipo',
  'categoria':'categoria','rubro':'categoria',
  'stock':'stock','stock actual':'stock',
  'stock minimo':'stock_minimo','minimo':'stock_minimo',
  'volumen de compra':'volumen_compra','volumen':'volumen_compra','presentacion':'volumen_compra',
  'precio total':'precio_compra','precio de compra':'precio_compra','precio compra':'precio_compra','precio':'precio_compra','costo':'precio_compra','precio lista':'precio_compra',
  'ppu':'ppu','ppg u':'ppu','precio por unidad':'ppu','precio unitario':'ppu'
}
function insEsc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function insNorm(s){return String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function insFmt(x){return Number(x||0).toLocaleString('es-AR',{maximumFractionDigits:2})}
function insRound2(x){return Number(Number(x).toFixed(2))}
// Devuelve {blank:true} | {val:Number} | {err:true}. Acepta "$ 1.234,56", "1234.5", "1,5", etc.
function insParseNum(x){
  if(x===null||x===undefined)return {blank:true}
  if(typeof x==='number')return isFinite(x)?{val:x}:{err:true}
  let s=String(x).trim().replace(/[$\s]/g,'')
  if(s==='')return {blank:true}
  if(s.includes(',')&&s.includes('.')){
    s=s.lastIndexOf(',')>s.lastIndexOf('.')?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'')
  }else if(s.includes(',')){s=s.replace(',','.')}
  else if(/^\d{1,3}(\.\d{3})+$/.test(s)){s=s.replace(/\./g,'')}
  const nn=Number(s)
  return isFinite(nn)?{val:nn}:{err:true}
}

window.descargarInsumosExcel=async function(){
  if(!isSuperUser()){toast('error','Requiere Administrador');return}
  if(typeof XLSX==='undefined'){toast('error','No se cargó la librería de Excel. Revisá la conexión y recargá la página.');return}
  toast('info','Preparando Excel…')
  const {data,error}=await sb.from('insumos').select('*').eq('activo',true).order('nombre')
  if(error){toast('error','No se pudieron leer los insumos');return}
  const lista=data||[]
  const provsX=await provLista()
  const tieneFecha=lista.some(i=>i.created_at)
  const cols=['Nombre','Tipo','Categoría','Proveedor','Stock','Stock mínimo','Volumen de compra','Precio total ($)','PPU ($)','Valor de stock ($)','Estado']
  if(tieneFecha)cols.push('Fecha de alta')
  cols.push('ID')
  const rows=lista.map(i=>{
    const ilim=esIlimitado(i)
    const r={
      'Nombre':i.nombre,'Tipo':i.tipo||'insumo','Categoría':i.categoria||'','Proveedor':provNombre(i.proveedor_id,provsX),
      'Stock':Number(i.stock)||0,'Stock mínimo':Number(i.stock_minimo)||0,
      'Volumen de compra':Number(i.volumen_compra)||0,'Precio total ($)':Number(i.precio_compra)||0,'PPU ($)':Number(i.ppu)||0,
      'Valor de stock ($)':ilim?0:insRound2((Number(i.stock)||0)*(Number(i.ppu)||0)),
      'Estado':ilim?'Ilimitado':estadoInsumo(i.stock,i.stock_minimo)[1]
    }
    if(tieneFecha)r['Fecha de alta']=i.created_at?new Date(i.created_at).toLocaleDateString('es-AR'):''
    r['ID']=i.id
    return r
  })
  const ws=XLSX.utils.json_to_sheet(rows,{header:cols})
  ws['!cols']=cols.map(c=>({wch:c==='Nombre'?34:c==='ID'?38:c==='Categoría'?18:16}))
  // PPU y Valor de stock salen como FÓRMULAS: al cambiar Volumen o Precio en Excel se recalculan solos
  const L=c=>XLSX.utils.encode_col(cols.indexOf(c))
  const cStock=L('Stock'),cVol=L('Volumen de compra'),cPrec=L('Precio total ($)'),cPpu=L('PPU ($)'),cVal=L('Valor de stock ($)')
  lista.forEach((i,k)=>{
    const n=k+2,r=rows[k],ilim=esIlimitado(i)
    const aPpu=cPpu+n,aVal=cVal+n
    if(i.tipo!=='formula'&&!ilim){   // las fórmulas de producción (costo sale de la receta) y los ilimitados quedan como número fijo
      ws[aPpu]={t:'n',v:r['PPU ($)'],f:`IF(AND(${cVol}${n}>0,${cPrec}${n}>0),ROUND(${cPrec}${n}/${cVol}${n},2),${r['PPU ($)']})`,z:'#,##0.00'}
      ws[aVal]={t:'n',v:r['Valor de stock ($)'],f:`ROUND(${cStock}${n}*${cPpu}${n},2)`,z:'#,##0.00'}
    }else{
      if(ws[aPpu])ws[aPpu].z='#,##0.00'
      if(ws[aVal])ws[aVal].z='#,##0.00'
    }
    if(ws[cPrec+n])ws[cPrec+n].z='#,##0.00'
  })
  const ayuda=[
    ['CÓMO USAR ESTE ARCHIVO PARA CARGAR / ACTUALIZAR INSUMOS'],
    [''],
    ['1. Editá la hoja "Insumos" o pegá ahí la lista de tu proveedor. Las columnas se reconocen por su nombre (el orden no importa).'],
    ['2. Cada fila se empareja con un insumo existente por ID o, si no tiene ID, por Nombre. Si el nombre no existe, se crea un insumo nuevo.'],
    ['3. Una celda vacía significa "no modificar ese dato". Podés cargar solo Nombre y Precio total, por ejemplo.'],
    ['4. La columna PPU y la de Valor de stock son FÓRMULAS: si cambiás Volumen de compra, Precio total o Stock en Excel, se recalculan solas (PPU = Precio ÷ Volumen). Al cargar el archivo, la app lee ese valor ya recalculado. Si cargás solo el precio, se usa el volumen que el insumo ya tenga.'],
    ['5. Tipos válidos: insumo, envase, etiqueta, otro. Los insumos tipo "formula" solo aceptan cambios de Stock, Stock mínimo y Categoría: su costo sale de la fórmula.'],
    ['6. Las columnas Proveedor, Valor de stock, Estado y Fecha de alta son informativas: se ignoran al cargar (el proveedor se cambia desde el insumo en la app). Si en una fila querés fijar el PPU a mano, borrale el Volumen o el Precio total (así la fórmula no manda). Si guardás el archivo con otro programa que no recalcula, los PPU pueden quedar con el valor viejo.'],
    ['7. Los insumos que no aparecen en el archivo no se tocan ni se borran.'],
    ['8. Antes de aplicar nada, la app muestra una vista previa con todos los cambios para que los confirmes.']
  ]
  const wa=XLSX.utils.aoa_to_sheet(ayuda)
  wa['!cols']=[{wch:140}]
  const wb=XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb,ws,'Insumos')
  XLSX.utils.book_append_sheet(wb,wa,'Instrucciones')
  const fecha=new Date().toLocaleDateString('en-CA')
  XLSX.writeFile(wb,'insumos-quimarts-'+fecha+'.xlsx')
  toast('success',lista.length+' insumos descargados ✅')
}

async function insTraerTodos(){
  const out=[];const PAG=1000
  for(let desde=0;;desde+=PAG){
    const {data,error}=await sb.from('insumos').select('*').order('id').range(desde,desde+PAG-1)
    if(error)throw error
    out.push(...(data||[]))
    if(!data||data.length<PAG)break
  }
  return out
}

window.cargarInsumosExcel=async function(input){
  const file=input?.files?.[0]
  if(input)input.value=''
  if(!file)return
  if(!isSuperUser()){toast('error','Requiere Administrador');return}
  if(typeof XLSX==='undefined'){toast('error','No se cargó la librería de Excel. Revisá la conexión y recargá la página.');return}
  toast('info','Leyendo archivo…')
  let filas
  try{
    const wb=XLSX.read(await file.arrayBuffer(),{type:'array'})
    const hoja=wb.SheetNames.find(s=>insNorm(s)==='insumos')||wb.SheetNames[0]
    filas=XLSX.utils.sheet_to_json(wb.Sheets[hoja],{defval:null,raw:true})
  }catch(e){toast('error','No se pudo leer el archivo. ¿Es un Excel (.xlsx) o CSV?');return}
  if(!filas.length){toast('warn','El archivo no tiene filas');return}
  // Mapear encabezados → campos
  const mapa={}
  filas.forEach(f=>Object.keys(f).forEach(k=>{if(!(k in mapa)){const campo=INS_ALIAS[insNorm(k)];if(campo)mapa[k]=campo}}))
  const campoKey=c=>Object.keys(mapa).find(k=>mapa[k]===c)
  if(!campoKey('nombre')){toast('error','No encontré la columna "Nombre" en el archivo');return}
  let todos
  try{todos=await insTraerTodos()}catch(e){toast('error','No se pudieron leer los insumos actuales');return}
  const porId=new Map(todos.map(i=>[String(i.id),i]))
  const porNombre=new Map()
  todos.forEach(i=>{const k=insNorm(i.nombre);(porNombre.get(k)||porNombre.set(k,[]).get(k)).push(i)})
  const elegir=lista=>lista.find(i=>i.activo&&i.tipo!=='formula')||lista.find(i=>i.activo)||lista[0]

  const plan={archivo:file.name,actualizar:[],nuevos:[],sinCambios:0,errores:[]}
  const vistos=new Map()
  filas.forEach((f,idx)=>{
    const fila=idx+2 // la fila 1 del Excel son los encabezados
    const g=c=>{const k=campoKey(c);return k?f[k]:null}
    const nombre=String(g('nombre')??'').trim()
    const hayAlgo=Object.values(f).some(v=>v!==null&&String(v).trim()!=='')
    if(!hayAlgo)return
    if(!nombre){plan.errores.push({fila,msg:'Fila sin nombre'});return}
    const num={}
    for(const c of ['stock','stock_minimo','volumen_compra','precio_compra','ppu']){
      const r=insParseNum(g(c))
      if(r.err){plan.errores.push({fila,nombre,msg:'Valor no numérico en '+c.replace('_',' ')});return}
      if(r.val!==undefined&&r.val<0){plan.errores.push({fila,nombre,msg:'Valor negativo en '+c.replace('_',' ')});return}
      num[c]=r.val // undefined si estaba vacío
    }
    const idRaw=String(g('id')??'').trim()
    let ex=idRaw?porId.get(idRaw):null
    if(!ex){const l=porNombre.get(insNorm(nombre));if(l)ex=elegir(l)}
    const clave=ex?'e:'+ex.id:'n:'+insNorm(nombre)
    if(vistos.has(clave)){plan.errores.push({fila,nombre,msg:'Repetido en el archivo (ya figura en la fila '+vistos.get(clave)+')'});return}
    vistos.set(clave,fila)
    // Tipo
    let tipo
    const tRaw=insNorm(g('tipo'))
    if(tRaw){if(INS_TIPOS_OK.includes(tRaw))tipo=tRaw}
    const cat=g('categoria')!==null&&String(g('categoria')).trim()!==''?String(g('categoria')).trim():undefined
    const avisos=[]
    if(tRaw&&!tipo&&tRaw!=='formula')avisos.push('Tipo "'+tRaw+'" no válido: se ignora')

    if(ex){
      const esFormula=ex.tipo==='formula'
      const patch={},antes={}
      const set=(campo,val)=>{patch[campo]=val;antes[campo]=ex[campo]}
      if(!ex.activo)set('activo',true)
      if(!esFormula&&nombre!==ex.nombre&&idRaw&&String(ex.id)===idRaw)set('nombre',nombre)
      if(tipo&&!esFormula&&tipo!==(ex.tipo||'insumo'))set('tipo',tipo)
      if(cat!==undefined&&cat!==(ex.categoria||''))set('categoria',cat)
      if(num.stock!==undefined&&num.stock!==Number(ex.stock))set('stock',num.stock)
      if(num.stock_minimo!==undefined&&num.stock_minimo!==Number(ex.stock_minimo||0))set('stock_minimo',num.stock_minimo)
      if(!esFormula){
        const volProv=num.volumen_compra!==undefined,precProv=num.precio_compra!==undefined,ppuProv=num.ppu!==undefined
        const vol=volProv?num.volumen_compra:Number(ex.volumen_compra)||0
        const prec=precProv?num.precio_compra:Number(ex.precio_compra)||0
        if(volProv&&vol!==Number(ex.volumen_compra||0))set('volumen_compra',vol)
        if(precProv&&prec!==Number(ex.precio_compra||0))set('precio_compra',prec)
        let nuevoPpu
        if(volProv||precProv){
          if(vol>0&&prec>0)nuevoPpu=insRound2(prec/vol)
          else if(ppuProv)nuevoPpu=insRound2(num.ppu)
          else if(volProv&&precProv)nuevoPpu=0
          else avisos.push('No se pudo calcular el PPU (falta volumen o precio): queda el anterior')
        }else if(ppuProv)nuevoPpu=insRound2(num.ppu)
        if(nuevoPpu!==undefined&&nuevoPpu!==insRound2(ex.ppu||0))set('ppu',nuevoPpu)
      }else if(num.volumen_compra!==undefined||num.precio_compra!==undefined||num.ppu!==undefined){
        avisos.push('Es una fórmula: su costo se calcula solo, se ignoran precio/volumen/PPU')
      }
      if(Object.keys(patch).length)plan.actualizar.push({id:ex.id,nombre:ex.nombre,patch,antes,avisos,fila,tocaPpu:'ppu' in patch})
      else plan.sinCambios++
    }else{
      const vol=num.volumen_compra||0,prec=num.precio_compra||0
      let ppu=vol>0&&prec>0?insRound2(prec/vol):(num.ppu!==undefined?insRound2(num.ppu):0)
      const rec={nombre,tipo:tipo||'insumo',categoria:cat||'',stock:num.stock||0,stock_minimo:num.stock_minimo||0,volumen_compra:vol,precio_compra:prec,ppu,activo:true}
      if(!vol&&!prec&&!rec.stock)avisos.push('Sin volumen, precio ni stock: se cargará como Ilimitado')
      plan.nuevos.push({nombre,rec,avisos,fila})
    }
  })
  window._planInsumos=plan
  mostrarPreviaInsumos()
}

function mostrarPreviaInsumos(){
  const plan=window._planInsumos;if(!plan)return
  const ETQ={nombre:'Nombre',tipo:'Tipo',categoria:'Cat.',stock:'Stock',stock_minimo:'Mín.',volumen_compra:'Vol.',precio_compra:'Precio $',ppu:'PPU $',activo:'Reactivar'}
  const val=(c,x)=>['stock','stock_minimo','volumen_compra','precio_compra','ppu'].includes(c)?insFmt(x):insEsc(x===''||x==null?'—':x)
  const det=u=>Object.keys(u.patch).map(c=>c==='activo'?'♻️ se reactiva (estaba eliminado)':ETQ[c]+' '+val(c,u.antes[c])+' → <b>'+val(c,u.patch[c])+'</b>').join(' · ')
  const MAX=40
  const chip=(n,t,color)=>`<div style="flex:1;text-align:center;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:8px 4px"><div style="font-size:18px;font-weight:700;color:${color}">${n}</div><div style="font-size:11px;color:var(--muted)">${t}</div></div>`
  const item=(tit,sub,warn)=>`<div class="list-item" style="cursor:default"><div class="list-item-left"><div class="list-item-title">${tit}</div><div class="list-item-sub" style="white-space:normal">${sub}${warn&&warn.length?'<div style="color:var(--warn);margin-top:2px">⚠️ '+warn.map(insEsc).join(' · ')+'</div>':''}</div></div></div>`
  const nada=!plan.actualizar.length&&!plan.nuevos.length
  abrirModal(`<button class="modal-close" onclick="cerrarModal()">✕</button>
    <div class="modal-title">📥 Vista previa de la carga</div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:12px;word-break:break-all">Archivo: ${insEsc(plan.archivo)}</div>
    <div style="display:flex;gap:6px;margin-bottom:14px">
      ${chip(plan.actualizar.length,'Se actualizan','var(--accent2)')}
      ${chip(plan.nuevos.length,'Nuevos','var(--accent)')}
      ${chip(plan.sinCambios,'Sin cambios','var(--muted)')}
      ${chip(plan.errores.length,'Con error',plan.errores.length?'var(--danger)':'var(--muted)')}
    </div>
    ${plan.actualizar.length?`<div class="section-title">Se actualizan</div><div class="card" style="margin-bottom:14px">${plan.actualizar.slice(0,MAX).map(u=>item(insEsc(u.nombre),det(u),u.avisos)).join('')}${plan.actualizar.length>MAX?`<div class="list-item" style="cursor:default;color:var(--muted)">… y ${plan.actualizar.length-MAX} más</div>`:''}</div>`:''}
    ${plan.nuevos.length?`<div class="section-title">Insumos nuevos</div>
      <label style="display:flex;gap:8px;align-items:center;font-size:13px;margin-bottom:8px"><input type="checkbox" id="ins-crear-nuevos" checked> Crear los ${plan.nuevos.length} insumos nuevos</label>
      <div class="card" style="margin-bottom:14px">${plan.nuevos.slice(0,MAX).map(x=>item(insEsc(x.nombre),'Vol. '+insFmt(x.rec.volumen_compra)+' · Precio $'+insFmt(x.rec.precio_compra)+' · PPU $'+insFmt(x.rec.ppu)+' · Stock '+insFmt(x.rec.stock),x.avisos)).join('')}${plan.nuevos.length>MAX?`<div class="list-item" style="cursor:default;color:var(--muted)">… y ${plan.nuevos.length-MAX} más</div>`:''}</div>
      <div style="font-size:12px;color:var(--muted);margin:-6px 0 14px">Revisá que ningún "nuevo" sea en realidad un insumo existente con el nombre escrito distinto.</div>`:''}
    ${plan.errores.length?`<div class="section-title" style="color:var(--danger)">Filas con error (no se cargan)</div><div class="card" style="margin-bottom:14px">${plan.errores.slice(0,MAX).map(e=>item('Fila '+e.fila+(e.nombre?' · '+insEsc(e.nombre):''),insEsc(e.msg))).join('')}${plan.errores.length>MAX?`<div class="list-item" style="cursor:default;color:var(--muted)">… y ${plan.errores.length-MAX} más</div>`:''}</div>`:''}
    ${nada?'<div style="text-align:center;color:var(--muted);padding:16px 0">No hay nada para aplicar.</div>':''}
    <div class="btn-row">
      ${nada?'':'<button class="btn btn-primary" id="ins-aplicar" onclick="aplicarCargaInsumos()">Aplicar cambios</button>'}
      <button class="btn btn-ghost" onclick="cerrarModal()">${nada?'Cerrar':'Cancelar'}</button>
    </div>`)
}

window.aplicarCargaInsumos=async function(){
  if(!isSuperUser()){toast('error','Requiere Administrador');return}
  const plan=window._planInsumos;if(!plan)return
  const crear=document.getElementById('ins-crear-nuevos')?document.getElementById('ins-crear-nuevos').checked:true
  const btn=document.getElementById('ins-aplicar');if(btn){btn.disabled=true;btn.textContent='Aplicando…'}
  window._planInsumos=null // evita doble aplicación
  const fallos=[],ppuIds=[]
  let actualizados=0,creados=0
  const lote=8
  for(let i=0;i<plan.actualizar.length;i+=lote){
    await Promise.all(plan.actualizar.slice(i,i+lote).map(async u=>{
      const {error}=await sb.from('insumos').update(u.patch).eq('id',u.id)
      if(error)fallos.push(u.nombre+': '+error.message)
      else{actualizados++;if(u.tocaPpu)ppuIds.push(u.id)}
    }))
  }
  if(crear&&plan.nuevos.length){
    const {data,error}=await sb.from('insumos').insert(plan.nuevos.map(x=>x.rec)).select('id')
    if(error)fallos.push('Alta de insumos nuevos: '+error.message)
    else creados=(data||[]).length
  }
  await auditar({tipo:'carga_masiva_insumos',descripcion:'Carga desde Excel ('+plan.archivo+'): '+actualizados+' actualizados, '+creados+' nuevos',motivo:'Administrador'})
  cacheInvalidate('insumos')
  cerrarModal();renderInsumos()
  if(fallos.length)toast('warn',actualizados+' actualizados, '+creados+' nuevos. Fallaron '+fallos.length+': '+fallos[0])
  else toast('success',actualizados+' actualizados · '+creados+' nuevos ✅'+(ppuIds.length?' — recalculando fórmulas… ⏳':''))
  if(ppuIds.length){
    recalcularCascada(ppuIds).then(finCascada)
  }
}

