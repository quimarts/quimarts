//@@ QuimArts · Actualización en vivo (Supabase Realtime)
//@@ (archivo 16-tiempo-real.js: se carga en orden, comparte el ámbito global con los demás)
// Escucha cambios en tablas críticas y refresca la vista activa
const _realtimeTables = ['insumos','productos','ventas','formula_componentes']
_realtimeTables.forEach(tabla => {
  sb.channel(`rt-${tabla}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: tabla }, () => {
      cacheInvalidate(tabla)
      // Refrescar solo si el usuario está viendo esa sección relevante
      const mapa = {
        insumos: ['insumos','dashboard'],
        productos: ['inventario','dashboard'],
        ventas: ['ventas','dashboard'],
        formula_componentes: ['formulas']
      }
      if (mapa[tabla]?.includes(_paginaActual)) {
        renderPagina(_paginaActual)
      }
    })
    .subscribe()
})



