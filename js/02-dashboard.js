//@@ QuimArts · Pantalla de inicio (Dashboard)
//@@ (archivo 02-dashboard.js: se carga en orden, comparte el ámbito global con los demás)
function renderDashboardInvitado(){
  document.getElementById('content').innerHTML=`
    <div class="big-btn-grid">
      <button class="big-btn primary" disabled tabindex="-1" aria-hidden="true" style="visibility:hidden"><div class="big-icon">💰</div><div class="big-label">Vender</div></button>
      <button class="big-btn success" onclick="navegar('inventario')"><div class="big-icon">📦</div><div class="big-label">Inventario</div></button>
    </div>
    <div class="card">
      <div class="card-header" onclick="toast('warn','Iniciá sesión para ver las alertas');abrirOpciones()" style="cursor:pointer;user-select:none">
        <span class="card-title">🔔 Alertas</span>
        <span class="badge badge-green">🔒 Iniciá sesión</span>
      </div>
    </div>`
}
async function renderDashboard(){
  if(esInvitado()){renderDashboardInvitado();return}   // sin sesión: sin consultas, solo Inventario y alertas bloqueadas
  const [{data:ins},{data:prods},{data:vendeuda}]=await Promise.all([
    sb.from('insumos').select('id,stock,stock_minimo,volumen_compra,nombre,ppu').eq('activo',true),
    sb.from('productos').select('stock,stock_minimo,nombre').eq('activo',true),
    sb.from('ventas').select('id,cliente_libre,saldo_pendiente,clientes(nombre,apellido)').eq('estado_pago','debe'),
    isSuperUser()?Promise.race([usrSincronizar().catch(()=>{}),new Promise(r=>setTimeout(r,2500))]):null
  ])
  const insConMin=ins?.filter(i=>!esIlimitado(i)&&i.stock_minimo>0)||[]
  const insCrit=insConMin.filter(i=>i.stock<=0)
  const insBaj=insConMin.filter(i=>i.stock>0&&i.stock<=i.stock_minimo)
  const insMed=insConMin.filter(i=>i.stock>i.stock_minimo&&i.stock<=i.stock_minimo*2)
  const pCrit=prods?.filter(p=>p.stock===0)||[]
  const pBaj=prods?.filter(p=>p.stock_minimo>0&&p.stock>0&&p.stock<=p.stock_minimo)||[]
  const omitidas=localStorage.getItem('alertas_omitidas')
  const totOmitidas=omitidas==='indefinido'?parseInt(localStorage.getItem('alertas_tot_omitidas')||'-1'):-1
  const tot=insCrit.length+insBaj.length+insMed.length+pCrit.length+pBaj.length+(vendeuda?.length||0)
  // Si hay más alertas que cuando se omitió, resetear omisión
  if(omitidas==='indefinido'&&tot>totOmitidas){localStorage.removeItem('alertas_omitidas');localStorage.removeItem('alertas_tot_omitidas')}
  if(omitidas!=='indefinido')localStorage.setItem('alertas_tot_omitidas',tot)
  const alertasOmitidas=localStorage.getItem('alertas_omitidas')==='indefinido'
  document.getElementById('content').innerHTML=`
    ${pendientesHtml()}
    <div class="big-btn-grid">
      <button class="big-btn primary" onclick="navegar('ventas')"><div class="big-icon">💰</div><div class="big-label">Vender</div></button>
      <button class="big-btn success" onclick="navegar('inventario')"><div class="big-icon">📦</div><div class="big-label">Inventario</div></button>
    </div>
    <div class="card">
      <div class="card-header" onclick="toggleAlertas()" style="cursor:pointer;user-select:none">
        <span class="card-title">🔔 Alertas</span>
        <div style="display:flex;align-items:center;gap:8px">
          ${tot>0&&!alertasOmitidas?`<span class="badge badge-danger">${tot}</span>`:tot>0&&alertasOmitidas?'<span class="badge badge-green">Leídas</span>':'<span class="badge badge-green">Todo OK</span>'}
          <span id="alerta-chevron" style="color:var(--muted);font-size:12px;transition:transform .2s">▼</span>
        </div>
      </div>
      <div id="alertas-body" style="display:none">
      ${tot===0?'<div class="loading" style="padding:20px">Sin alertas por ahora 👍</div>':''}
      ${insCrit.length?`<div style="padding:10px 16px 4px;font-size:11px;color:var(--danger);font-weight:700;text-transform:uppercase">🔴 Sin stock</div>${insCrit.map(i=>`<div class="list-item" onclick="navegar('insumos')"><div class="list-item-left"><div class="list-item-title">${i.nombre}</div><div class="list-item-sub">Sin stock · Mín: ${i.stock_minimo} u</div></div><span class="badge badge-danger">Crítico</span></div>`).join('')}`:''}
      ${insBaj.length?`<div style="padding:10px 16px 4px;font-size:11px;color:var(--danger);font-weight:700;text-transform:uppercase">🟠 Insumos bajos</div>${insBaj.map(i=>`<div class="list-item" onclick="navegar('insumos')"><div class="list-item-left"><div class="list-item-title">${i.nombre}</div><div class="list-item-sub">${i.stock} u · Mín: ${i.stock_minimo} u</div></div><span class="badge badge-danger">Bajo</span></div>`).join('')}`:''}
      ${insMed.length?`<div style="padding:10px 16px 4px;font-size:11px;color:var(--warn);font-weight:700;text-transform:uppercase">🟡 Insumos medios</div>${insMed.map(i=>`<div class="list-item" onclick="navegar('insumos')"><div class="list-item-left"><div class="list-item-title">${i.nombre}</div><div class="list-item-sub">${i.stock} u · Mín: ${i.stock_minimo} u</div></div><span class="badge badge-warn">Medio</span></div>`).join('')}`:''}
      ${pCrit.length?`<div style="padding:10px 16px 4px;font-size:11px;color:var(--danger);font-weight:700;text-transform:uppercase">🔴 Productos sin stock</div>${pCrit.map(p=>`<div class="list-item" onclick="navegar('inventario')"><div class="list-item-left"><div class="list-item-title">${p.nombre}</div><div class="list-item-sub">Sin unidades</div></div><span class="badge badge-danger">Sin stock</span></div>`).join('')}`:''}
      ${pBaj.length?`<div style="padding:10px 16px 4px;font-size:11px;color:var(--warn);font-weight:700;text-transform:uppercase">🟡 Productos bajos</div>${pBaj.map(p=>`<div class="list-item" onclick="navegar('inventario')"><div class="list-item-left"><div class="list-item-title">${p.nombre}</div><div class="list-item-sub">Stock: ${p.stock} · Mín: ${p.stock_minimo}</div></div><span class="badge badge-warn">Bajo</span></div>`).join('')}`:''}
      ${tot>0?`<div style="padding:10px 16px 12px;display:flex;justify-content:flex-end"><button class="btn btn-ghost btn-sm" onclick="omitirAlertas(event)">✓ Marcar como leídas</button></div>`:''}
      </div>
      ${vendeuda?.length?`<div style="padding:10px 16px 4px;font-size:11px;color:var(--accent);font-weight:700;text-transform:uppercase">💳 Saldos pendientes</div>${vendeuda.map(vt=>{const cli=vt.clientes?`${vt.clientes.nombre} ${vt.clientes.apellido||''}`:(vt.cliente_libre||'Consumidor Final');return`<div class="list-item" onclick="modalComprobante('${vt.id}')"><div class="list-item-left"><div class="list-item-title">${cli}</div><div class="list-item-sub">Saldo pendiente</div></div><span style="font-weight:700;color:var(--danger)">$${Number(vt.saldo_pendiente).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}</span></div>`}).join('')}`:''}
    </div>`
  // Alertas siempre arrancan cerradas — el usuario las abre manualmente
}

