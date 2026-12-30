//@@ QuimArts · Catálogo PDF (general y de un producto)
//@@ (archivo 13-catalogo-pdf.js: se carga en orden, comparte el ámbito global con los demás)
// ── CATÁLOGO PDF ──────────────────────────────────────────
// Paleta de colores del sistema (ver :root en el <style>)
const PDF_BG     = [15, 17, 23]     // --bg
const PDF_CARD   = [30, 35, 52]     // --card
const PDF_BORDE  = [42, 48, 72]     // --border
const PDF_AZUL   = [79, 142, 247]   // --accent
const PDF_VERDE  = [56, 217, 169]   // --accent2
const PDF_TEXTO  = [232, 236, 245]  // --text
const PDF_MUTED  = [155, 168, 196]  // --muted
const PDF_BLANCO = [255, 255, 255]

window.generarCatalogoPDF = async function() {
  toast('info', 'Generando catálogo...')
  let prods = cacheGet('productos')
  if (!prods) {
    const r = await sb.from('productos').select('id,nombre,precio_venta,categoria,categoria_general,descripcion').eq('activo', true).order('nombre')
    prods = r.data || []
  }
  if (!prods.length) { toast('warn', 'No hay productos cargados'); return }

  // Cargar variedades de todos los productos que las tengan
  const ids = prods.map(p => p.id)
  const { data: variedades } = await sb.from('producto_variedades').select('producto_id,nombre,stock').in('producto_id', ids).order('nombre')
  const varMap = {}
  variedades?.forEach(v => { if (!varMap[v.producto_id]) varMap[v.producto_id] = []; varMap[v.producto_id].push(v) })

  const { jsPDF } = window.jspdf
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = 210, M = 18, colW = (W - M * 2)

  let y = 0
  let primeraPagina = true

  function fondoPagina() {
    doc.setFillColor(...PDF_BG)
    doc.rect(0, 0, W, 297, 'F')
  }

  function headerPortada() {
    fondoPagina()
    doc.setFontSize(30).setFont('helvetica', 'bold')
    const _t1 = 'Quim', _t2 = "Art's"
    const _w1 = doc.getTextWidth(_t1), _w2 = doc.getTextWidth(_t2)
    const _startX = W / 2 - (_w1 + _w2) / 2
    doc.setTextColor(...PDF_AZUL)
    doc.text(_t1, _startX, 30)
    doc.setTextColor(...PDF_VERDE)
    doc.text(_t2, _startX + _w1, 30)
    doc.setFontSize(11).setFont('helvetica', 'normal').setTextColor(...PDF_MUTED)
    doc.text('Clean, Fragance & Cosmética', W / 2, 38, { align: 'center' })
    doc.setDrawColor(...PDF_BORDE)
    doc.setLineWidth(0.3)
    doc.line(W / 2 - 30, 45, W / 2 + 30, 45)
    doc.setFontSize(14).setFont('helvetica', 'bold').setTextColor(...PDF_TEXTO)
    doc.text('Conoce nuestros productos', W / 2, 57, { align: 'center' })
    y = 72
  }

  function headerSimple() {
    fondoPagina()
    doc.setFillColor(...PDF_CARD)
    doc.rect(0, 0, W, 20, 'F')
    doc.setFontSize(13).setFont('helvetica', 'bold')
    doc.setTextColor(...PDF_AZUL)
    doc.text('Quim', M, 13)
    const _wQuimS = doc.getTextWidth('Quim')
    doc.setTextColor(...PDF_VERDE)
    doc.text("Art's", M + _wQuimS, 13)
    const fecha = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    doc.setFontSize(9).setFont('helvetica', 'normal').setTextColor(...PDF_MUTED)
    doc.text(fecha, W - M, 13, { align: 'right' })
    y = 30
  }

  function nuevaPagina() {
    if (y > 0) doc.addPage()
    if (primeraPagina) { headerPortada(); primeraPagina = false }
    else headerSimple()
  }

  nuevaPagina()

  // Agrupar: Categoría → Marca / Subcategoría. Mientras ningún producto tenga categoría se agrupa solo por marca, como antes.
  const SIN = 'Sin categoría'
  const hayCg = prods.some(p => p.categoria_general)
  const gmap = {}
  prods.forEach(p => { const cg = hayCg ? (p.categoria_general || SIN) : ''; const m = p.categoria || SIN; const k = cg + '\u0000' + m; (gmap[k] = gmap[k] || { cg, m, items: [] }).items.push(p) })
  const ord = (a, b) => a === SIN ? 1 : b === SIN ? -1 : a.localeCompare(b)
  const bloques = Object.values(gmap).sort((a, b) => ord(a.cg, b.cg) || ord(a.m, b.m))
  let cgPrev = null

  bloques.forEach(bl => {
    if (y + 20 > 280) nuevaPagina()
    // Categoría: barra azul, texto verde (solo cuando cambia)
    if (hayCg && bl.cg !== cgPrev) {
      doc.setFillColor(...PDF_AZUL)
      doc.rect(M, y - 3, colW, 10, 'F')
      doc.setFontSize(11).setFont('helvetica', 'bold').setTextColor(...PDF_VERDE)
      doc.text(bl.cg.toUpperCase(), M + 4, y + 4)
      y += 14
      cgPrev = bl.cg
    }
    if (hayCg) {
      // Marca / Subcategoría dentro de la categoría: solo texto
      doc.setFontSize(9).setFont('helvetica', 'bold').setTextColor(...PDF_VERDE)
      doc.text(bl.m, M + 2, y + 2)
      y += 8
    } else {
      // Sin categorías cargadas: barra por marca, igual que antes
      doc.setFillColor(...PDF_AZUL)
      doc.rect(M, y - 3, colW, 10, 'F')
      doc.setFontSize(10).setFont('helvetica', 'bold').setTextColor(...PDF_VERDE)
      doc.text(bl.m.toUpperCase(), M + 4, y + 4)
      y += 12
    }

    bl.items.forEach((p, idx) => {
      const vars = varMap[p.id] || []
      const varLinea = vars.map(v => v.nombre).join('  •  ')
      const precioTxt = '$' + Number(p.precio_venta).toFixed(2)
      doc.setFontSize(11).setFont('helvetica', 'bold')
      const anchoPrecio = doc.getTextWidth(precioTxt) + 6
      // Primera línea del nombre deja lugar al precio; el resto usa todo el ancho
      const nameLines = doc.splitTextToSize(p.nombre, colW - 8 - anchoPrecio)
      doc.setFontSize(8)
      const descLines = p.descripcion ? doc.splitTextToSize(p.descripcion, colW - 8) : []
      const descAltura = descLines.length ? descLines.length * 4 + 2 : 0
      doc.setFontSize(9)
      const varLines = varLinea ? doc.splitTextToSize(varLinea, colW - 8) : []
      const varAltura = varLines.length ? varLines.length * 5 + 3 : 0
      const nombreAltura = (nameLines.length - 1) * 6
      const alturaFila = 12 + nombreAltura + descAltura + varAltura
      if (y + alturaFila > 280) nuevaPagina()

      // Fondo del producto: grises oscuros del sistema
      doc.setFillColor(...PDF_CARD)
      doc.roundedRect(M, y - 5, colW, alturaFila, 2, 2, 'F')

      // Nombre (puede ocupar varias líneas) y precio en verde
      doc.setFontSize(11).setFont('helvetica', 'bold').setTextColor(...PDF_VERDE)
      nameLines.forEach((line, li) => doc.text(line, M + 4, y + 1 + li * 6))
      doc.text(precioTxt, W - M - 4, y + 1, { align: 'right' })
      y += 7 + nombreAltura

      if (descLines.length) {
        doc.setFontSize(8).setFont('helvetica', 'italic').setTextColor(...PDF_MUTED)
        descLines.forEach(line => { doc.text(line, M + 4, y); y += 4 })
        y += 1
      }

      // Variedades en blanco, una al lado de la otra separadas por •
      if (varLines.length) {
        doc.setFontSize(9).setFont('helvetica', 'normal').setTextColor(...PDF_BLANCO)
        varLines.forEach(line => { doc.text(line, M + 4, y); y += 5 })
        y += 2
      } else {
        y += 4
      }

      y += 4
    })
    y += 4 // espacio entre categorías
  })

  // Footer en última página
  doc.setFontSize(8).setFont('helvetica', 'italic').setTextColor(...PDF_MUTED)
  doc.text("QuimArt's · Clean, Fragance & Cosmética", W / 2, 290, { align: 'center' })

  doc.save('catalogo-quimarts.pdf')
  toast('success', 'Catálogo descargado ✅')
}

// ── CATÁLOGO PDF DE UN SOLO PRODUCTO ─────────────────────
window.generarCatalogoProductoPDF = async function(id) {
  toast('info', 'Generando catálogo...')
  const [{ data: p }, { data: variedades }] = await Promise.all([
    sb.from('productos').select('id,nombre,precio_venta,categoria,categoria_general,descripcion').eq('id', id).single(),
    sb.from('producto_variedades').select('nombre,stock').eq('producto_id', id).order('nombre')
  ])
  if (!p) { toast('error', 'No se pudo cargar el producto'); return }

  const { jsPDF } = window.jspdf
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = 210, M = 18, colW = (W - M * 2)

  // Fondo oscuro
  doc.setFillColor(...PDF_BG)
  doc.rect(0, 0, W, 297, 'F')

  // Header de marca
  doc.setFontSize(30).setFont('helvetica', 'bold')
  const _pt1 = 'Quim', _pt2 = "Art's"
  const _pw1 = doc.getTextWidth(_pt1), _pw2 = doc.getTextWidth(_pt2)
  const _pStartX = W / 2 - (_pw1 + _pw2) / 2
  doc.setTextColor(...PDF_AZUL)
  doc.text(_pt1, _pStartX, 30)
  doc.setTextColor(...PDF_VERDE)
  doc.text(_pt2, _pStartX + _pw1, 30)
  doc.setFontSize(11).setFont('helvetica', 'normal').setTextColor(...PDF_MUTED)
  doc.text('Clean, Fragance & Cosmética', W / 2, 38, { align: 'center' })
  doc.setDrawColor(...PDF_BORDE)
  doc.setLineWidth(0.3)
  doc.line(W / 2 - 30, 43, W / 2 + 30, 43)

  let y = 60

  // Categoría (barra azul, texto verde)
  if (p.categoria || p.categoria_general) {
    doc.setFillColor(...PDF_AZUL)
    doc.rect(M, y - 3, colW, 10, 'F')
    doc.setFontSize(10).setFont('helvetica', 'bold').setTextColor(...PDF_VERDE)
    const tCab = [p.categoria_general, p.categoria].filter(Boolean).join(' · ').toUpperCase()
    if (doc.getTextWidth(tCab) > colW - 8) doc.setFontSize(7)   // texto largo: letra más chica para que entre en la barra
    doc.text(tCab, M + 4, y + 4)
    y += 16
  }

  // Tarjeta del producto
  const vars = variedades || []
  const varLinea = vars.map(v => v.nombre).join('  •  ')
  const precioTxt = '$' + Number(p.precio_venta).toFixed(2)
  doc.setFontSize(18).setFont('helvetica', 'bold')
  const anchoPrecio = doc.getTextWidth(precioTxt) + 10
  const nameLines = doc.splitTextToSize(p.nombre, colW - 16 - anchoPrecio)
  doc.setFontSize(10)
  const descLines = p.descripcion ? doc.splitTextToSize(p.descripcion, colW - 12) : []
  doc.setFontSize(11)
  const varLines = varLinea ? doc.splitTextToSize(varLinea, colW - 12) : []
  const nombreAltura = (nameLines.length - 1) * 8
  const alturaCard = 20 + nombreAltura + (descLines.length ? descLines.length * 5 + 6 : 0) + (varLines.length ? varLines.length * 6 + 12 : 0)

  doc.setFillColor(...PDF_CARD)
  doc.roundedRect(M, y, colW, alturaCard, 3, 3, 'F')
  let cy = y + 14

  doc.setFontSize(18).setFont('helvetica', 'bold').setTextColor(...PDF_VERDE)
  nameLines.forEach((line, li) => doc.text(line, M + 8, cy + li * 8))
  doc.setFontSize(16).setFont('helvetica', 'bold').setTextColor(...PDF_VERDE)
  doc.text(precioTxt, W - M - 8, cy, { align: 'right' })
  cy += 8 + nombreAltura

  if (descLines.length) {
    doc.setFontSize(10).setFont('helvetica', 'italic').setTextColor(...PDF_MUTED)
    descLines.forEach(line => { doc.text(line, M + 8, cy); cy += 5 })
    cy += 3
  }

  if (varLines.length) {
    doc.setFontSize(9).setFont('helvetica', 'bold').setTextColor(...PDF_TEXTO)
    doc.text('VARIEDADES', M + 8, cy)
    cy += 6
    doc.setFontSize(11).setFont('helvetica', 'normal').setTextColor(...PDF_BLANCO)
    varLines.forEach(line => { doc.text(line, M + 8, cy); cy += 6 })
  }

  // Footer
  doc.setFontSize(8).setFont('helvetica', 'italic').setTextColor(...PDF_MUTED)
  doc.text("QuimArt's · Clean, Fragance & Cosmética", W / 2, 290, { align: 'center' })

  const nombreArchivo = 'catalogo-' + p.nombre.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '.pdf'
  doc.save(nombreArchivo)
  toast('success', 'Catálogo descargado ✅')
}

