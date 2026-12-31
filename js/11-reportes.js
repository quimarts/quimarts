//@@ QuimArts · Reportes y reportes PDF; pantalla "Más"
//@@ (archivo 11-reportes.js: se carga en orden, comparte el ámbito global con los demás)
function renderReportes(){
  const hoy=new Date().toISOString().split('T')[0]
  const primerDiaMes=new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString().split('T')[0]
  document.getElementById('content').innerHTML=`
    <div class="card" style="margin-bottom:16px">
      <div class="section-title" style="margin-bottom:12px">📈 Reportes</div>
      <div class="grid-2">
        <div class="form-group"><label class="form-label">Fecha desde</label><input class="form-input" id="rep-desde" type="date" value="${primerDiaMes}"></div>
        <div class="form-group"><label class="form-label">Fecha hasta</label><input class="form-input" id="rep-hasta" type="date" value="${hoy}"></div>
      </div>
      <button class="btn btn-primary" style="width:100%" onclick="generarReporte()">📊 Generar reporte</button>
    </div>
    <div id="rep-resultado"></div>`
}

window.generarReporte=async function(){
  const desde=document.getElementById('rep-desde').value
  const hasta=document.getElementById('rep-hasta').value
  if(!desde||!hasta){toast('error','Seleccioná ambas fechas');return}
  const desdeISO=new Date(desde+'T00:00:00').toISOString()
  const hastaISO=new Date(hasta+'T23:59:59').toISOString()
  document.getElementById('rep-resultado').innerHTML='<div class="loading">Cargando datos...</div>'

  // Traer todo en paralelo
  const [{data:ventas},{data:compras},{data:anulVentas},{data:anulCompras}]=await Promise.all([
    sb.from('ventas').select('*,clientes(nombre,apellido),venta_items(*)').gte('created_at',desdeISO).lte('created_at',hastaISO).neq('estado_pago','anulada').order('created_at'),
    sb.from('compras').select('*,insumos(nombre)').gte('created_at',desdeISO).lte('created_at',hastaISO).eq('estado','activa').order('created_at'),
    sb.from('ventas').select('*,clientes(nombre,apellido),venta_items(*)').gte('created_at',desdeISO).lte('created_at',hastaISO).eq('estado_pago','anulada').order('created_at'),
    sb.from('compras').select('*,insumos(nombre)').gte('created_at',desdeISO).lte('created_at',hastaISO).eq('estado','anulada').order('created_at')
  ])

  // Traer modificaciones de ventas del período
  const {data:audModif}=await sb.from('auditoria').select('*').eq('tipo','modificacion_venta').gte('created_at',desdeISO).lte('created_at',hastaISO).order('created_at')

  window._reporteData={ventas:ventas||[],compras:compras||[],anulVentas:anulVentas||[],anulCompras:anulCompras||[],audModif:audModif||[],desde,hasta}

  // Calcular totales de ventas
  let sumCosto=0,sumMO=0,sumGanancia=0,sumEnvasado=0,sumEnvase=0,sumEtiqueta=0,sumOtros=0,sumSugerido=0,sumVenta=0,sumDif=0,sumPagado=0,sumPendiente=0
  const ventasFlat=[]
  ;(ventas||[]).forEach(vt=>{
    const cli=vt.clientes?vt.clientes.nombre+' '+(vt.clientes.apellido||''):(vt.cliente_libre||'Consumidor Final')
    const fecha=new Date(vt.created_at).toLocaleDateString('es-AR')
    ;(vt.venta_items||[]).forEach(it=>{
      const costo=Number(it.costo_base||0)
      const mo=Number(it.mo_monto||0)
      const gan=Number(it.ganancia_monto||0)
      const env=Number(it.envasado_monto||0)
      const envase=Number(it.envase_costo||0)
      const etiq=Number(it.etiqueta_costo||0)
      const otros=Number(it.otros_costo||0)
      const sug=Number(it.precio_sugerido||0)*Number(it.cantidad||1)
      const venta=Number(it.subtotal||0)
      const dif=venta-sug
      sumCosto+=costo;sumMO+=mo;sumGanancia+=gan;sumEnvasado+=env
      sumEnvase+=envase;sumEtiqueta+=etiq;sumOtros+=otros
      sumSugerido+=sug;sumVenta+=venta;sumDif+=dif
      ventasFlat.push({fecha,cli,estado:vt.estado_pago,pagado:vt.monto_pagado||vt.total,pendiente:vt.saldo_pendiente||0,item:it.nombre_item,cant:it.cantidad,costo,mo,gan,env,envase,etiq,otros,sug,venta,dif})
    })
    sumPagado+=Number(vt.monto_pagado||vt.total||0)
    sumPendiente+=Number(vt.saldo_pendiente||0)
  })

  // Subtotales
  const subCostos=sumCosto+sumEnvase+sumEtiqueta+sumOtros
  const subGanancias=sumMO+sumGanancia+sumEnvasado+sumDif
  const subGeneral=subCostos+subGanancias
  const subIngreso=subGeneral-sumPendiente

  // Totales compras
  const sumCompras=(compras||[]).reduce((a,c)=>a+Number(c.monto_total||0),0)

  // Balance
  const balance=sumVenta-sumCompras

  // Renderizar resultado en pantalla (resumen)
  document.getElementById('rep-resultado').innerHTML=`
    <div class="card" style="margin-bottom:12px">
      <div class="section-title">Resumen del período ${desde.split('-').reverse().join('/')} al ${hasta.split('-').reverse().join('/')}</div>
      <div class="list-item" style="cursor:default"><span>Total ventas</span><strong style="color:var(--accent2)">$${sumVenta.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong></div>
      <div class="list-item" style="cursor:default"><span>Total compras</span><strong style="color:var(--danger)">$${sumCompras.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong></div>
      <div class="list-item" style="cursor:default;border-top:1px solid var(--border)"><strong>Balance</strong><strong style="color:${balance>=0?'var(--accent2)':'var(--danger)'};font-size:18px">$${balance.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong></div>
    </div>
    <div class="card" style="margin-bottom:12px">
      <div class="list-item" style="cursor:default"><span style="color:var(--muted)">Ventas (${ventasFlat.length} ítems)</span><span>${(ventas||[]).length} ventas</span></div>
      <div class="list-item" style="cursor:default"><span style="color:var(--muted)">Cobrado</span><span>$${sumPagado.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}</span></div>
      <div class="list-item" style="cursor:default"><span style="color:var(--muted)">Pendiente de cobro</span><span style="color:var(--danger)">$${sumPendiente.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}</span></div>
      <div class="list-item" style="cursor:default"><span style="color:var(--muted)">Compras del período</span><span>${(compras||[]).length} compras</span></div>
      <div class="list-item" style="cursor:default"><span style="color:var(--muted)">Ventas anuladas</span><span>${(anulVentas||[]).length}</span></div>
      <div class="list-item" style="cursor:default"><span style="color:var(--muted)">Compras anuladas</span><span>${(anulCompras||[]).length}</span></div>
    </div>
    <button class="btn btn-primary" style="width:100%" onclick="generarReportePDF()">📄 Descargar reporte PDF completo</button>`
}

window.generarReportePDF=async function(){
  const {ventas,compras,anulVentas,anulCompras,audModif,desde,hasta}=window._reporteData
  if(!ventas){toast('error','Generá el reporte primero');return}
  toast('info','Generando PDF...')
  const {jsPDF}=window.jspdf
  const doc=new jsPDF({unit:'mm',format:'a4',orientation:'landscape'})
  const W=297,H=210,M=10
  const NEGRO=[0,0,0],GRIS=[100,100,100],GRIS_CLARO=[200,200,200],FONDO_HEADER=[230,230,230],FONDO_GRUPO=[245,245,245],ROJO=[180,0,0],VERDE=[0,120,60]

  let pag=1
  function nuevaPagina(titulo=''){
    if(pag>1)doc.addPage()
    doc.setFillColor(255,255,255);doc.rect(0,0,W,H,'F')
    // Header de página
    doc.setFillColor(...FONDO_HEADER);doc.rect(0,0,W,14,'F')
    doc.setFontSize(9).setFont('helvetica','bold').setTextColor(...NEGRO)
    doc.text('QuimArts — Reporte General',M,9)
    doc.setFont('helvetica','normal').setTextColor(...GRIS)
    doc.text('Período: '+desde.split('-').reverse().join('/')+' al '+hasta.split('-').reverse().join('/'),M+70,9)
    if(titulo)doc.text(titulo,W/2,9,{align:'center'})
    doc.text('Pág. '+pag,W-M,9,{align:'right'})
    doc.setDrawColor(...GRIS_CLARO);doc.setLineWidth(0.3);doc.line(0,14,W,14)
    pag++;return 20
  }

  function fmtM(n){return'$'+(Number(n)||0).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}
  function fmtF(iso){return iso?new Date(iso).toLocaleDateString('es-AR'):'—'}
  function txt(t,maxW){if(!t)return'';const s=String(t);return doc.getTextWidth(s)>maxW?s.substring(0,Math.floor(maxW/doc.getTextWidth(s)*s.length)-2)+'..':s}

  // ── ENCABEZADO DE TABLA ───────────────────────────────────
  function drawTableHeader(y,cols){
    doc.setFillColor(...FONDO_HEADER);doc.rect(M,y,W-M*2,6,'F')
    doc.setFontSize(6).setFont('helvetica','bold').setTextColor(...NEGRO)
    cols.forEach(c=>{
      if(c.align==='right')doc.text(c.label,c.x+c.w,y+4,{align:'right'})
      else doc.text(c.label,c.x+1,y+4)
    })
    return y+7
  }
  function drawRow(y,cols,data,fondo){
    if(fondo){doc.setFillColor(...fondo);doc.rect(M,y,W-M*2,6,'F')}
    doc.setFontSize(6).setFont('helvetica','normal').setTextColor(...NEGRO)
    cols.forEach((c,i)=>{
      const val=data[i]===undefined||data[i]===null?'':String(data[i])
      if(c.align==='right')doc.text(txt(val,c.w-1),c.x+c.w,y+4,{align:'right'})
      else doc.text(txt(val,c.w-2),c.x+1,y+4)
    })
    doc.setDrawColor(...GRIS_CLARO);doc.setLineWidth(0.1);doc.line(M,y+6,W-M,y+6)
    return y+6
  }
  function drawTotalRow(y,cols,data){
    doc.setFillColor(...FONDO_HEADER);doc.rect(M,y,W-M*2,7,'F')
    doc.setFontSize(6.5).setFont('helvetica','bold').setTextColor(...NEGRO)
    cols.forEach((c,i)=>{
      const val=data[i]===undefined||data[i]===null?'':String(data[i])
      if(c.align==='right')doc.text(val,c.x+c.w,y+5,{align:'right'})
      else doc.text(val,c.x+1,y+5)
    })
    return y+8
  }

  // ════════════════════════════════════════════════════════
  // SECCIÓN 1: REPORTE DE VENTAS
  // ════════════════════════════════════════════════════════
  let y=nuevaPagina('REPORTE DE VENTAS')

  // Columnas ventas — landscape A4 = 277mm útiles
  const colsV=(()=>{
    const defs=[['FECHA',15],['N°',20],['CLIENTE',22],['OPERADOR',16],['ESTADO',12],['PAGADO',15,1],['PENDIENTE',15,1],['PRODUCTO',28],['CANT',8,1],['COSTO',15,1],['MO',11,1],['GANANCIA',15,1],['ENVASADO',15,1],['ENVASE',13,1],['ETIQUETA',13,1],['OTROS',11,1],['SUGERIDO',16,1],['VENTA',17,1]]
    let x=M;return defs.map(([label,w,r])=>{const c={label,x,w};if(r)c.align='right';x+=w;return c})
  })()  // termina en M+277 (277 mm útiles)

  y=drawTableHeader(y,colsV)

  let sumCosto=0,sumMO=0,sumGan=0,sumEnv=0,sumEnvase=0,sumEtiq=0,sumOtros=0,sumSug=0,sumVenta=0,sumPag=0,sumPend=0

  let ventaAnteriorId=null
  ;(ventas||[]).forEach(vt=>{
    const cli=vt.clientes?vt.clientes.nombre+' '+(vt.clientes.apellido||''):(vt.cliente_libre||'Consumidor Final')
    const fecha=fmtF(vt.created_at)
    const esNuevaVenta=vt.id!==ventaAnteriorId
    ;(vt.venta_items||[]).forEach((it,itIdx)=>{
      if(y>195){doc.addPage();doc.setFillColor(255,255,255);doc.rect(0,0,W,H,'F');doc.setFillColor(...FONDO_HEADER);doc.rect(0,0,W,14,'F');doc.setFontSize(9).setFont('helvetica','bold').setTextColor(...NEGRO).text('QuimArts — Reporte de Ventas (cont.)',M,9);doc.text('Pág. '+pag,W-M,9,{align:'right'});doc.setDrawColor(...GRIS_CLARO).setLineWidth(0.3).line(0,14,W,14);pag++;y=drawTableHeader(20,colsV)}
      const costo=Number(it.costo_base||0);const mo=Number(it.mo_monto||0);const gan=Number(it.ganancia_monto||0)
      const envasado=Number(it.envasado_monto||0);const envase=Number(it.envase_costo||0)
      const etiq=Number(it.etiqueta_costo||0);const otros=Number(it.otros_costo||0)
      const sug=Number(it.precio_sugerido||0)*Number(it.cantidad||1)
      const venta=Number(it.subtotal||0)
      sumCosto+=costo;sumMO+=mo;sumGan+=gan;sumEnv+=envasado;sumEnvase+=envase;sumEtiq+=etiq;sumOtros+=otros;sumSug+=sug;sumVenta+=venta
      const fondo=esNuevaVenta&&itIdx===0?null:[245,245,250]
      y=drawRow(y,colsV,[
        itIdx===0?fecha:'',
        itIdx===0?fmtVentaRow(vt):'',
        itIdx===0?txt(cli,20):'',
        itIdx===0?txt(nombreOp(vt.operador)||'—',14):'',
        itIdx===0?vt.estado_pago:'',
        itIdx===0?fmtM(vt.monto_pagado||vt.total):'',
        itIdx===0?fmtM(vt.saldo_pendiente||0):'',
        txt(it.nombre_item,26),
        it.cantidad,
        fmtM(costo),fmtM(mo),fmtM(gan),fmtM(envasado),fmtM(envase),fmtM(etiq),fmtM(otros),fmtM(sug),fmtM(venta)
      ],fondo)
      ventaAnteriorId=vt.id
    })
    sumPag+=Number(vt.monto_pagado||vt.total||0);sumPend+=Number(vt.saldo_pendiente||0)
  })

  // Fila totales ventas
  y=drawTotalRow(y,colsV,['TOTALES','','','','',fmtM(sumPag),fmtM(sumPend),'','',fmtM(sumCosto),fmtM(sumMO),fmtM(sumGan),fmtM(sumEnv),fmtM(sumEnvase),fmtM(sumEtiq),fmtM(sumOtros),fmtM(sumSug),fmtM(sumVenta)])
  y+=4

  // Subtotales ventas
  const subCostos=sumCosto+sumEnvase+sumEtiq+sumOtros
  const subGanancias=sumMO+sumGan+sumEnv+(sumVenta-sumSug)
  const subGeneral=subCostos+subGanancias
  const subIngreso=subGeneral-sumPend

  if(y>165)y=nuevaPagina('SUBTOTALES DE VENTAS')
  doc.setFontSize(8).setFont('helvetica','bold').setTextColor(...NEGRO)
  doc.text('SUBTOTALES',M,y+5);y+=8
  const subtabs=[
    ['Subtotal costos (costo+envase+etiqueta+otros)',fmtM(subCostos)],
    ['Subtotal ganancias (MO+ganancia+envasado+diferencia cobrada)',fmtM(subGanancias)],
    ['Subtotal general (costos + ganancias)',fmtM(subGeneral)],
    ['Subtotal ingreso real (general - pendiente de cobro)',fmtM(subIngreso)],
  ]
  subtabs.forEach(([label,val])=>{
    doc.setFontSize(7).setFont('helvetica','normal').setTextColor(...NEGRO)
    doc.text(label,M+2,y+4)
    doc.setFont('helvetica','bold')
    doc.text(val,W-M,y+4,{align:'right'})
    doc.setFillColor(...FONDO_GRUPO);doc.rect(M,y,W-M*2,6,'F')
    doc.setFontSize(7).setFont('helvetica','normal').setTextColor(...NEGRO).text(label,M+2,y+4)
    doc.setFont('helvetica','bold').text(val,W-M,y+4,{align:'right'})
    doc.setDrawColor(...GRIS_CLARO).setLineWidth(0.1).line(M,y+6,W-M,y+6)
    y+=7
  })

  // ════════════════════════════════════════════════════════
  // SECCIÓN 2: REPORTE DE COMPRAS
  // ════════════════════════════════════════════════════════
  y+=6
  if(y>160)y=nuevaPagina('REPORTE DE COMPRAS')
  else{doc.setFontSize(10).setFont('helvetica','bold').setTextColor(...NEGRO).text('REPORTE DE COMPRAS',M,y+6);y+=10}

  const colsC=[
    {label:'FECHA',x:M,w:22},
    {label:'DESCRIPCIÓN / INSUMO',x:M+22,w:54},
    {label:'TIPO',x:M+76,w:22},
    {label:'CATEGORÍA',x:M+98,w:30},
    {label:'PROVEEDOR',x:M+128,w:34},
    {label:'OPERADOR',x:M+162,w:24},
    {label:'CANTIDAD',x:M+186,w:22,align:'right'},
    {label:'PPG/U',x:M+208,w:22,align:'right'},
    {label:'MONTO TOTAL',x:M+230,w:25,align:'right'},
    {label:'ESTADO',x:M+255,w:22},
  ]
  y=drawTableHeader(y,colsC)
  let sumCompras=0
  ;(compras||[]).forEach(c=>{
    if(y>195){doc.addPage();doc.setFillColor(255,255,255).rect(0,0,W,H,'F');doc.setFillColor(...FONDO_HEADER).rect(0,0,W,14,'F');doc.setFontSize(9).setFont('helvetica','bold').setTextColor(...NEGRO).text('QuimArts — Reporte de Compras (cont.)',M,9).text('Pág. '+pag,W-M,9,{align:'right'});pag++;y=drawTableHeader(20,colsC)}
    const monto=Number(c.monto_total||0)
    sumCompras+=monto
    y=drawRow(y,colsC,[
      fmtF(c.created_at),
      txt(c.tipo==='insumo'?(c.insumos?.nombre||'Insumo'):(c.descripcion||'—'),52),
      c.tipo,
      txt(c.categoria_otro||'—',28),
      txt(c.proveedor||'—',32),
      txt(nombreOp(c.operador)||'—',22),
      c.tipo==='insumo'?(c.cantidad||'—'):'—',
      c.tipo==='insumo'?fmtM(c.ppu_nuevo):'—',
      fmtM(monto),
      c.estado||'activa'
    ])
  })
  y=drawTotalRow(y,colsC,['TOTAL COMPRAS','','','','','','','',fmtM(sumCompras),''])
  y+=6

  // Balance final
  const balance=sumVenta-sumCompras
  if(y>175)y=nuevaPagina('BALANCE FINAL')
  doc.setFillColor(NEGRO[0],NEGRO[1],NEGRO[2]);doc.rect(M,y,W-M*2,12,'F')
  doc.setFontSize(10).setFont('helvetica','bold').setTextColor(255,255,255)
  doc.text('BALANCE DEL PERÍODO: Total ventas - Total compras',M+4,y+8)
  doc.setTextColor(balance>=0?150:255,balance>=0?255:100,balance>=0?150:100)
  doc.text(fmtM(balance),W-M-4,y+8,{align:'right'})
  y+=18

  // ════════════════════════════════════════════════════════
  // SECCIÓN 3: ANULACIONES Y MODIFICACIONES
  // ════════════════════════════════════════════════════════
  const tieneAnul=(anulVentas||[]).length>0||(anulCompras||[]).length>0||(audModif||[]).length>0
  if(tieneAnul){
    y+=4
    if(y>170)y=nuevaPagina('ANULACIONES Y MODIFICACIONES')
    else{doc.setFontSize(10).setFont('helvetica','bold').setTextColor(...NEGRO).text('ANULACIONES Y MODIFICACIONES',M,y+6);y+=10}

    // Ventas anuladas
    if((anulVentas||[]).length>0){
      doc.setFontSize(8).setFont('helvetica','bold').setTextColor(...ROJO).text('Ventas anuladas',M,y+4);y+=7
      const colsAV=[{label:'FECHA',x:M,w:20},{label:'N°',x:M+20,w:24},{label:'CLIENTE',x:M+44,w:36},{label:'TOTAL',x:M+80,w:22,align:'right'},{label:'FECHA ANULACIÓN',x:M+102,w:28},{label:'OPERADOR',x:M+130,w:26},{label:'MOTIVO',x:M+156,w:W-M*2-156}]
      y=drawTableHeader(y,colsAV)
      anulVentas.forEach(vt=>{
        if(y>195){doc.addPage();pag++;y=drawTableHeader(20,colsAV)}
        const cli=vt.clientes?vt.clientes.nombre+' '+(vt.clientes.apellido||''):(vt.cliente_libre||'Consumidor Final')
        y=drawRow(y,colsAV,[fmtF(vt.created_at),fmtVentaRow(vt),txt(cli,34),fmtM(vt.total),fmtF(vt.anulada_at),txt(nombreOp(vt.anulada_por||vt.operador)||'—',24),txt(vt.motivo_anulacion||'—',W-M*2-158)])
      })
      y+=4
    }

    // Compras anuladas
    if((anulCompras||[]).length>0){
      if(y>175)y=nuevaPagina()
      doc.setFontSize(8).setFont('helvetica','bold').setTextColor(...ROJO).text('Compras anuladas',M,y+4);y+=7
      const colsAC=[{label:'FECHA',x:M,w:22},{label:'INSUMO/DESCRIPCIÓN',x:M+22,w:50},{label:'MONTO',x:M+72,w:22,align:'right'},{label:'FECHA ANULACIÓN',x:M+94,w:28},{label:'OPERADOR',x:M+122,w:26},{label:'MOTIVO',x:M+148,w:W-M*2-148}]
      y=drawTableHeader(y,colsAC)
      anulCompras.forEach(c=>{
        if(y>195){doc.addPage();pag++;y=drawTableHeader(20,colsAC)}
        y=drawRow(y,colsAC,[fmtF(c.created_at),txt(c.tipo==='insumo'?(c.insumos?.nombre||'Insumo'):(c.descripcion||'—'),49),fmtM(c.monto_total),fmtF(c.anulada_at),txt(nombreOp(c.anulada_por||c.operador)||'—',24),txt(c.motivo_anulacion||'—',W-M*2-150)])
      })
      y+=4
    }

    // Modificaciones de ventas
    if((audModif||[]).length>0){
      if(y>175)y=nuevaPagina()
      doc.setFontSize(8).setFont('helvetica','bold').setTextColor(...GRIS).text('Modificaciones de ventas',M,y+4);y+=7
      const colsMod=[{label:'FECHA MOD.',x:M,w:26},{label:'DESCRIPCIÓN',x:M+26,w:60},{label:'OPERADOR',x:M+86,w:26},{label:'MOTIVO',x:M+112,w:W-M*2-112}]
      y=drawTableHeader(y,colsMod)
      audModif.forEach(a=>{
        if(y>195){doc.addPage();pag++;y=drawTableHeader(20,colsMod)}
        y=drawRow(y,colsMod,[fmtF(a.created_at),txt(a.descripcion||'—',59),txt(nombreOp(a.operador)||'—',24),txt(a.motivo||'—',W-M*2-114)])
      })
    }
  }

  // Pie de última página
  doc.setFontSize(7).setFont('helvetica','italic').setTextColor(...GRIS)
  doc.text('Reporte generado el '+new Date().toLocaleDateString('es-AR')+' — QuimArts',W/2,H-5,{align:'center'})

  doc.save('reporte-quimarts-'+desde+'-'+hasta+'.pdf')
  toast('success','Reporte PDF generado ✅')
}
