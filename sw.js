// QuimArts · Service Worker v7
// Objetivo: que la app ABRA SIEMPRE, con o sin señal.
//  • La app (index.html, íconos, manifest) se guarda al instalar y se sirve desde el dispositivo si la red no responde en 3,5 s.
//    Con señal buena siempre baja la versión más nueva y la guarda para la próxima vez.
//  • Las librerías externas (PDF, Excel, Supabase, tipografías) se guardan al instalar y se renuevan en segundo plano.
//  • Los DATOS (Supabase) NO pasan por acá: los maneja la propia app con su copia local y su cola de cambios.
const VERSION = 'v14'
const SHELL = 'quimarts-app-' + VERSION
const LIBS = 'quimarts-libs-v2'
const SCOPE = self.registration.scope
const INDEX = new URL('./index.html', SCOPE).href

const APP_ARCHIVOS = ['./index.html', './manifest.json', './css/estilos.css?v=14', './js/pwa.js?v=14',
  './js/00-offline.js?v=14',
  './js/01-nucleo.js?v=14',
  './js/02-dashboard.js?v=14',
  './js/03-insumos.js?v=14',
  './js/04-proveedores.js?v=14',
  './js/05-insumos-excel.js?v=14',
  './js/06-formulas.js?v=14',
  './js/07-inventario-productos.js?v=14',
  './js/08-compras.js?v=14',
  './js/09-ventas.js?v=14',
  './js/10-clientes.js?v=14',
  './js/11-reportes.js?v=14',
  './js/12-interfaz.js?v=14',
  './js/13-catalogo-pdf.js?v=14',
  './js/14-anulaciones-ediciones.js?v=14',
  './js/15-eliminaciones.js?v=14',
  './js/16-tiempo-real.js?v=14',
  './js/17-seguridad.js?v=14',
  './js/18-usuarios.js?v=14',
  './js/19-sincronizacion-app.js?v=14',
  './js/20-opciones.js?v=14',
  './js/21-retomar.js?v=14',
  './js/22-permisos.js?v=14',
  './js/23-arranque.js?v=14',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './favicon-32.png']
const LIBRERIAS = [
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'
]
const FUENTES_CSS = 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap'

const esperar = ms => new Promise(r => setTimeout(r, ms))

async function guardarLibreria(cache, url) {
  try {
    const r = await fetch(url, { mode: 'cors' })
    if (r && r.ok) { await cache.put(url, r); return true }
  } catch (e) {}
  try {                                   // si el sitio no manda CORS, se guarda igual como respuesta "opaca"
    const r = await fetch(url, { mode: 'no-cors' })
    if (r) { await cache.put(url, r); return true }
  } catch (e) {}
  return false
}

async function guardarFuentes(cache) {
  try {
    const r = await fetch(FUENTES_CSS, { mode: 'cors' })
    if (!r.ok) return
    const css = await r.clone().text()
    await cache.put(FUENTES_CSS, r)
    const urls = [...new Set([...css.matchAll(/url\(([^)]+)\)/g)].map(m => m[1].replace(/['"]/g, '')))]
    await Promise.all(urls.map(u => guardarLibreria(cache, u)))
  } catch (e) {}
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const app = await caches.open(SHELL)
    await Promise.all(APP_ARCHIVOS.map(a => app.add(new Request(new URL(a, SCOPE).href, { cache: 'reload' }))))   // si falta algo, la instalación se reintenta sola
    const libs = await caches.open(LIBS)
    await Promise.all([...LIBRERIAS.map(u => guardarLibreria(libs, u)), guardarFuentes(libs)])
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keep = new Set([SHELL, LIBS])
    for (const k of await caches.keys()) if (!keep.has(k)) await caches.delete(k)
    await self.clients.claim()
  })())
})

self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting() })

// Abrir la app: red primero (3,5 s) y si no, la copia guardada
async function navegacion(e) {
  const cache = await caches.open(SHELL)
  const red = fetch(e.request, { cache: 'no-store' }).then(async r => {
    if (r && r.ok) {
      let guardar = r.clone()
      if (r.redirected) guardar = new Response(await r.clone().blob(), { status: 200, headers: r.headers })
      await cache.put(INDEX, guardar)
    }
    return r
  })
  e.waitUntil(red.catch(() => {}))
  const guardada = await cache.match(INDEX, { ignoreSearch: true })
  if (!guardada) { try { const r = await red; if (r) return r } catch (err) {} return new Response('<h1>Sin conexión</h1><p>Abrí la app una vez con internet para instalarla.</p>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }) }
  try {
    const r = await Promise.race([red, esperar(3500).then(() => null)])
    if (r && r.ok) { if (r.redirected) return (await cache.match(INDEX)) || guardada; return r }
  } catch (err) {}
  return guardada
}

// Archivos de la app y librerías: se sirve lo guardado y se actualiza en segundo plano
async function recurso(e, url) {
  const propio = url.origin === self.location.origin
  const cache = await caches.open(propio ? SHELL : LIBS)
  const guardado = await cache.match(e.request, { ignoreVary: true })
  const red = fetch(e.request).then(r => { if (r && (r.ok || r.type === 'opaque')) cache.put(e.request, r.clone()); return r }).catch(() => null)
  if (guardado) { e.waitUntil(red); return guardado }
  const r = await red
  return r || new Response('', { status: 504 })
}

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return
  if (/(^|\.)supabase\.(co|in)$/.test(url.hostname)) return          // los datos los maneja la app
  if (req.mode === 'navigate') { e.respondWith(navegacion(e)); return }
  e.respondWith(recurso(e, url))
})
