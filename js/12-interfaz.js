//@@ QuimArts · Interfaz: modales y avisos (toast)
//@@ (archivo 12-interfaz.js: se carga en orden, comparte el ámbito global con los demás)
function renderMas(){
  const items=[{icon:'🛒',label:'Compras',page:'compras'},{icon:'📦',label:'Inventario',page:'inventario'},{icon:'👥',label:'Clientes',page:'clientes'},{icon:'📈',label:'Reportes',page:'reportes'}]
  document.getElementById('content').innerHTML='<div class="card">'+items.map(o=>'<div class="list-item" onclick="navegar(\''+o.page+'\')"><div class="list-item-title">'+o.icon+' '+o.label+'</div><span style="color:var(--accent);font-size:18px">›</span></div>').join('')+'</div>'
}

function abrirModal(html){document.getElementById('modal-content').innerHTML=html;document.getElementById('modal-overlay').classList.add('open')}
window.cerrarModal=function(e){if(!e||e.target===document.getElementById('modal-overlay'))document.getElementById('modal-overlay').classList.remove('open')}
window.toast=function(tipo,msg){const iconos={success:'✅',error:'❌',warn:'⚠️',info:'ℹ️'};const wrap=document.getElementById('toast-wrap');const t=document.createElement('div');t.className='toast '+tipo;t.innerHTML='<span style="font-size:16px">'+(iconos[tipo]||'ℹ️')+'</span><span style="font-size:13px">'+msg+'</span>';wrap.appendChild(t);setTimeout(()=>t.remove(),3500)}

