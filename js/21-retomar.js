//@@ QuimArts · Retomar: si el celular cierra la app en segundo plano, al volver se sigue donde estaba
const RET_KEY='qa_retomar', RET_MAX=2*3600*1000
const RET_GLOBALES=['_cliCache','_cliSeleccionado','_comprobanteData','_costo','_editProductoId','_efInsOpts','_formulaActual','_insumosCache','_insumosCompra','_itemsOriginales','_motivoSel','_otroIdx','_planInsumos','_reporteData','_sugerido','_varIdx','_variedadesPorProducto','_variedadesTemp','_vitems']

// Copia del HTML con lo que el usuario escribió o eligió (innerHTML solo no lo conserva)
function retHtml(el){
  const c=el.cloneNode(true),copia=c.querySelectorAll('input,select,textarea')
  el.querySelectorAll('input,select,textarea').forEach((o,i)=>{
    const d=copia[i]
    if(o.tagName==='SELECT')[...d.options].forEach((op,j)=>op.toggleAttribute('selected',j===o.selectedIndex))
    else if(o.tagName==='TEXTAREA')d.textContent=o.value
    else if(o.type==='checkbox'||o.type==='radio')d.toggleAttribute('checked',o.checked)
    else if(o.type!=='file'&&o.type!=='password')d.setAttribute('value',o.value)
  })
  return c.innerHTML
}

function retGuardar(){
  try{
    const m=document.getElementById('modal-content')
    let modal=null
    // Los pedidos de contraseña y las acciones rápidas del Administrador no se retoman
    if(document.getElementById('modal-overlay').classList.contains('open')&&!m.querySelector('input[type=password]')&&!m.innerHTML.includes('_suAccion'))
      modal={html:retHtml(m),scroll:m.scrollTop,globales:Object.fromEntries(RET_GLOBALES.map(k=>[k,window[k]]))}
    const filtros=[...document.querySelectorAll('#content input[id]:not([type=password]):not([type=file]),#content select[id]')].filter(e=>e.value).map(e=>[e.id,e.value])
    localStorage.setItem(RET_KEY,JSON.stringify({t:Date.now(),uid:usuarioActual()?.id||null,pagina:_paginaActual,scroll:window.scrollY,filtros,modal}))
  }catch(e){}
}

// Lee y descarta: una foto vieja nunca se aplica dos veces (evita, p. ej., guardar una venta repetida)
function retLeer(){
  try{
    const s=JSON.parse(localStorage.getItem(RET_KEY));localStorage.removeItem(RET_KEY)
    return s&&Date.now()-s.t<RET_MAX&&s.uid===(usuarioActual()?.id||null)?s:null
  }catch(e){return null}
}

async function retomar(s){
  if(!paginaPermitida(s.pagina))return
  irA(s.pagina)
  // La página se dibuja de forma asíncrona: esperar a que desaparezca el esqueleto (máx. 3 s)
  const c=document.getElementById('content'),previo=c.innerHTML
  for(let i=0;i<30&&c.innerHTML===previo;i++)await new Promise(r=>setTimeout(r,100))
  s.filtros.forEach(([id,val])=>{const e=document.getElementById(id);if(e){e.value=val;e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))}})
  if(s.modal){
    Object.assign(window,s.modal.globales)
    abrirModal(s.modal.html)
    const guardar=document.getElementById('p-save-btn'),id=window._editProductoId
    if(guardar)guardar.onclick=id?()=>actualizarProducto(id):()=>guardarProducto()
    document.addEventListener('click',cerrarSearchselFuera)
    document.getElementById('modal-content').scrollTop=s.modal.scroll
  }
  window.scrollTo(0,s.scroll)
}

document.addEventListener('visibilitychange',()=>{
  if(document.hidden)retGuardar()
  else try{localStorage.removeItem(RET_KEY)}catch(e){}   // la app siguió viva: no hace falta
})
