//@@ QuimArts · Capa offline: copia local (IndexedDB), cola de cambios y sincronización; envuelve a supabase-js
//@@ (archivo 00-offline.js: se carga en orden, comparte el ámbito global con los demás)
// ── CAPA OFFLINE ──────────────────────────────────────────────
// Funciona así:
//  • Con conexión: todo va directo a Supabase como siempre. En segundo plano se mantiene una COPIA LOCAL (IndexedDB) de las tablas.
//  • Sin conexión (o con señal tan mala que no responde): las lecturas salen de la copia local y las escrituras
//    (ventas, compras, stock, etc.) se aplican a la copia local y quedan en una COLA que se envía sola al volver la conexión.
//  • Al sincronizar: los registros creados sin conexión reciben su ID real, el stock se envía como DIFERENCIA
//    (para no pisar cambios que hizo otro dispositivo) y al final se vuelve a bajar todo para quedar al día.
function crearCapaOffline(sbReal, SUPA_URL, SUPA_KEY) {
  const DB_NAME = 'quimarts_offline_v1'
  const TABLAS = ['insumos','productos','producto_variedades','producto_otros','formulas','formula_componentes','ventas','venta_items','compras','clientes','proveedores','producciones_producto','producciones_formula','configuracion','auditoria']
  const SIN_REPLICA = new Set(['usuarios'])            // las cuentas tienen su propio manejo local
  const FILTROS = new Set(['eq','neq','gt','gte','lt','lte','like','ilike','is','in','not'])
  const TABLAS_STOCK = new Set(['insumos','productos','producto_variedades'])
  const LECT_MS = 6000
  const ETIQ = { ventas:'venta', venta_items:'ítems de venta', compras:'compra', insumos:'insumo', productos:'producto', producto_variedades:'variedad de producto', producto_otros:'extras de producto', formulas:'fórmula', formula_componentes:'componentes de fórmula', clientes:'cliente', proveedores:'proveedor', producciones_producto:'producción de producto', producciones_formula:'producción de fórmula', configuracion:'configuración', auditoria:'registro de auditoría' }
  const VERBO = { insert:'Alta de', update:'Cambio en', delete:'Baja de', upsert:'Guardado de' }

  const S = { net: true, listo: false, cola: [], falla: [], mapa: {}, meta: { ultimaSync: null }, avisos: [], sincronizando: false, tablas: {}, sondeo: null }
  const RED = { red: true }

  // ── almacenamiento (IndexedDB; si no hay, memoria) ──
  const idb = { db: null, mem: {} }
  function idbAbrir() {
    return new Promise(res => {
      try {
        const r = indexedDB.open(DB_NAME, 1)
        r.onupgradeneeded = () => r.result.createObjectStore('kv')
        r.onsuccess = () => { idb.db = r.result; res(true) }
        r.onerror = () => res(false); r.onblocked = () => res(false)
      } catch (e) { res(false) }
    })
  }
  function idbGet(k) {
    return new Promise(res => {
      if (!idb.db) return res(idb.mem[k])
      try { const q = idb.db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined) } catch (e) { res(idb.mem[k]) }
    })
  }
  function idbSet(k, val) {
    return new Promise(res => {
      if (!idb.db) { idb.mem[k] = val; return res() }
      try {
        const tx = idb.db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(val, k)
        tx.oncomplete = () => res(); tx.onerror = () => { idb.mem[k] = val; res() }; tx.onabort = () => { idb.mem[k] = val; res() }
      } catch (e) { idb.mem[k] = val; res() }
    })
  }
  const guardarCola = () => Promise.all([idbSet('cola', S.cola), idbSet('falla', S.falla), idbSet('mapa', S.mapa)])
  const guardarMeta = () => idbSet('meta', S.meta)
  async function getTabla(t) { if (S.tablas[t]) return S.tablas[t]; const d = await idbGet('t:' + t); if (Array.isArray(d)) { S.tablas[t] = d; return d } return null }
  async function setTabla(t, rows) { S.tablas[t] = rows; await idbSet('t:' + t, rows) }

  // ── utilidades ──
  const uid = () => 'tmp-' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2))
  const esTmp = x => typeof x === 'string' && x.startsWith('tmp-')
  const clon = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x))
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  function esErrRed(e) { const m = String((e && e.message) || e || ''); return /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|internet connection|timeout_lectura/i.test(m) }
  function tipoOp(q) { for (const [m] of q.ops) if (m === 'insert' || m === 'update' || m === 'delete' || m === 'upsert') return m; return 'select' }
  const aviso = (tipo, msg) => { try { toast(tipo, msg) } catch (e) {} }
  function emitir() { try { pintarBadge() } catch (e) {} try { window.dispatchEvent(new CustomEvent('qa-offline')) } catch (e) {} }

  // ── conectividad ──
  async function probar(ms) {
    try { if (typeof navigator !== 'undefined' && navigator.onLine === false) return false } catch (e) {}
    try {
      const c = new AbortController(); const t = setTimeout(() => c.abort(), ms || 3000)
      const r = await fetch(SUPA_URL + '/rest/v1/', { headers: { apikey: SUPA_KEY }, signal: c.signal, cache: 'no-store' })
      clearTimeout(t); return r.status < 500
    } catch (e) { return false }
  }
  function marcarSinRed() {
    if (S.net) { S.net = false; emitir(); aviso('warn', 'Sin conexión: seguís trabajando con los datos guardados. Los cambios se envían solos cuando vuelva la señal.') }
    iniciarSondeo()
  }
  function iniciarSondeo() {
    if (S.sondeo) return
    S.sondeo = setInterval(async () => { if (await probar(4000)) recuperar() }, 8000)
  }
  function recuperar() {
    if (S.sondeo) { clearInterval(S.sondeo); S.sondeo = null }
    if (!S.net) { S.net = true; emitir(); aviso('info', 'Conexión recuperada') }
    sincronizar()
  }

  // ── ejecución: red primero, copia local como respaldo ──
  const reales = (q) => q.ops.reduce((b, [m, a]) => b[m](...a), sbReal.from(q.t))
  function conTimeout(p, ms) {
    return new Promise((res, rej) => { const t = setTimeout(() => rej({ message: 'timeout_lectura' }), ms); Promise.resolve(p).then(v => { clearTimeout(t); res(v) }, e => { clearTimeout(t); rej(e) }) })
  }
  async function ejecutar(q) {
    const tipo = tipoOp(q)
    if (SIN_REPLICA.has(q.t)) {
      if (!S.net) return { data: null, error: { message: 'TypeError: Failed to fetch (sin conexión)' }, status: 0 }
      return reales(q)
    }
    if (S.net) {
      try {
        const r = await (tipo === 'select' ? conTimeout(reales(q), LECT_MS) : reales(q))
        if (r && r.error && esErrRed(r.error)) throw r.error
        if (tipo !== 'select') repullLuego(q.t)
        return r
      } catch (e) {
        if (!esErrRed(e)) throw e
        marcarSinRed()
      }
    }
    return local(q, tipo)
  }
  const pendientesRepull = new Set(); let timerRepull = null
  function repullLuego(t) {
    if (!TABLAS.includes(t)) return
    pendientesRepull.add(t)
    clearTimeout(timerRepull)
    timerRepull = setTimeout(() => { const l = [...pendientesRepull]; pendientesRepull.clear(); if (S.net && !S.cola.length && !S.sincronizando) bajar(l) }, 2500)
  }

  // ── motor de consultas sobre la copia local ──
  function cmp(a, b) {
    if (typeof a === 'string' && typeof b === 'string' && /^\d{4}-\d\d-\d\d/.test(a) && /^\d{4}-\d\d-\d\d/.test(b)) { const x = Date.parse(a), y = Date.parse(b); return x < y ? -1 : x > y ? 1 : 0 }
    const na = Number(a), nb = Number(b)
    if (a !== '' && b !== '' && !isNaN(na) && !isNaN(nb) && typeof a !== 'boolean') return na < nb ? -1 : na > nb ? 1 : 0
    const sa = String(a), sb2 = String(b); return sa < sb2 ? -1 : sa > sb2 ? 1 : 0
  }
  const eq = (a, b) => a != null && b != null && String(a) === String(b)
  function like(val, pat, ci) {
    if (val == null) return false
    const re = new RegExp('^' + String(pat).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '%').replace(/%/g, '.*').replace(/_/g, '.') + '$', ci ? 'i' : '')
    return re.test(String(val))
  }
  function cumple(r, m, a) {
    const [col, x, y] = a, v = r[col]
    switch (m) {
      case 'eq': return eq(v, x)
      case 'neq': return v != null && x != null && String(v) !== String(x)
      case 'gt': return v != null && x != null && cmp(v, x) > 0
      case 'gte': return v != null && x != null && cmp(v, x) >= 0
      case 'lt': return v != null && x != null && cmp(v, x) < 0
      case 'lte': return v != null && x != null && cmp(v, x) <= 0
      case 'in': return (x || []).some(z => eq(v, z))
      case 'is': return x === null ? v == null : v === x
      case 'like': return like(v, x, false)
      case 'ilike': return like(v, x, true)
      case 'not': return !cumple(r, x, [col, y])
    }
    throw new Error('Filtro no soportado sin conexión: ' + m)
  }
  const filtrar = (rows, filtros) => rows.filter(r => filtros.every(([m, a]) => cumple(r, m, a)))
  function ordenar(rows, ords) {
    if (!ords.length) return rows
    return rows.slice().sort((x, y) => {
      for (const [col, o] of ords) {
        const asc = !(o && o.ascending === false); const a = x[col], b = y[col]
        if (a == null || b == null) {
          if (a == null && b == null) continue
          const nf = o && o.nullsFirst !== undefined ? o.nullsFirst : !asc
          return a == null ? (nf ? -1 : 1) : (nf ? 1 : -1)
        }
        const c = cmp(a, b); if (c) return asc ? c : -c
      }
      return 0
    })
  }
  function partes(s) {
    const out = []; let d = 0, cur = ''
    for (const ch of s) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = '' } else cur += ch }
    if (cur.trim()) out.push(cur.trim()); return out
  }
  const singular = t => t.replace(/s$/, '')
  async function proyectar(row, cols, base) {
    if (!cols || cols === '*') return clon(row)
    const out = {}; let todo = false
    for (const p of partes(cols)) {
      if (p === '*') { todo = true; Object.assign(out, clon(row)); continue }
      const m = /^(?:(\w+):)?(\w+)(?:!(\w+))?\((.*)\)$/s.exec(p)
      if (!m) { if (!todo) out[p] = row[p] === undefined ? null : clon(row[p]); continue }
      const alias = m[1] || m[2], tabla = m[2], hint = m[3], inner = m[4]
      const rel = await getTabla(tabla)
      if (!rel) { out[alias] = null; continue }
      const fk = hint && (hint in row) ? hint : ((singular(tabla) + '_id') in row ? singular(tabla) + '_id' : null)
      if (fk) {
        const o = rel.find(r => eq(r.id, row[fk]))
        out[alias] = o ? await proyectar(o, inner, tabla) : null
      } else {
        const fkh = singular(base) + '_id'
        const lista = rel.filter(r => eq(r[fkh], row.id))
        out[alias] = []; for (const r of lista) out[alias].push(await proyectar(r, inner, tabla))
      }
    }
    return out
  }
  const sinDatos = () => ({ data: null, error: { message: 'Todavía no hay datos guardados en este dispositivo. Conectate una vez a internet para descargarlos.' }, status: 0 })

  async function local(q, tipo) {
    try {
      if (q.noLocal) return { data: null, error: { message: 'Esta consulta no está disponible sin conexión' }, status: 0 }
      const rows = await getTabla(q.t)
      if (!rows) return sinDatos()
      const filtros = q.ops.filter(([m]) => FILTROS.has(m))
      const ords = q.ops.filter(([m]) => m === 'order').map(([, a]) => [a[0], a[1]])
      const lim = q.ops.find(([m]) => m === 'limit'), rng = q.ops.find(([m]) => m === 'range')
      const single = q.ops.some(([m]) => m === 'single'), maybe = q.ops.some(([m]) => m === 'maybeSingle')
      const sels = q.ops.filter(([m]) => m === 'select')
      const cols = sels.length ? (sels[sels.length - 1][1][0] || '*') : '*'
      const retSel = tipo !== 'select' && sels.length > 0
      let afectadas = null

      if (tipo === 'select') afectadas = ordenar(filtrar(rows, filtros), ords)
      else afectadas = await escribirLocal(q, tipo, rows, filtros)
      if (afectadas && afectadas.error) return afectadas

      if (tipo === 'select' || retSel) {
        if (rng) afectadas = afectadas.slice(rng[1][0], rng[1][1] + 1)
        else if (lim) afectadas = afectadas.slice(0, lim[1][0])
        const proy = []; for (const r of afectadas) proy.push(await proyectar(r, cols, q.t))
        if (single) { if (proy.length !== 1) return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, status: 406 }; return { data: proy[0], error: null, status: 200 } }
        if (maybe) { if (proy.length > 1) return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, status: 406 }; return { data: proy[0] || null, error: null, status: 200 } }
        return { data: proy, error: null, status: 200 }
      }
      return { data: null, error: null, status: tipo === 'insert' ? 201 : 204 }
    } catch (e) {
      return { data: null, error: { message: String(e.message || e) }, status: 0 }
    }
  }

  // Escribe sobre la copia local y deja la operación en la cola. Devuelve las filas afectadas.
  async function escribirLocal(q, tipo, rows, filtros) {
    const payload = q.ops.find(([m]) => m === tipo)[1][0]
    const opts = q.ops.find(([m]) => m === tipo)[1][1] || {}
    const op = { uid: uid(), t: q.t, op: tipo, filtros: clon(filtros), opts: clon(opts), ts: Date.now() }
    let afectadas = []
    if (tipo === 'insert' || tipo === 'upsert') {
      const lista = Array.isArray(payload) ? payload : [payload]
      op.payload = clon(payload); op.tmpIds = []; op.numeroProv = []
      const tieneActivo = rows.some(r => 'activo' in r)
      let maxNum = rows.length && q.t === 'ventas' ? Math.max(0, ...rows.filter(r => r.estado_pago !== 'anulada').map(r => Number(r.numero) || 0)) : 0
      for (const f of lista) {
        let existente = null
        if (tipo === 'upsert') {
          const claves = String(opts.onConflict || 'id').split(',').map(s => s.trim())
          existente = rows.find(r => claves.every(c => f[c] !== undefined && eq(r[c], f[c])))
        }
        if (existente) { Object.assign(existente, clon(f)); afectadas.push(existente); op.tmpIds.push(null); op.numeroProv.push(null); continue }
        const nueva = { id: uid(), created_at: new Date().toISOString(), ...(tieneActivo ? { activo: true } : {}), ...clon(f) }
        if (q.t === 'ventas' && nueva.numero == null) { nueva.numero = ++maxNum }
        if (esTmp(nueva.id)) { op.tmpIds.push(nueva.id) } else op.tmpIds.push(null)
        op.numeroProv.push(q.t === 'ventas' ? nueva.numero : null)
        rows.push(nueva); afectadas.push(nueva)
      }
    } else if (tipo === 'update') {
      op.payload = clon(payload)
      afectadas = filtrar(rows, filtros)
      op.ids = afectadas.map(r => r.id)
      if (TABLAS_STOCK.has(q.t) && payload && 'stock' in payload) op.bases = afectadas.map(r => ({ id: r.id, base: Number(r.stock) || 0 }))
      afectadas.forEach(r => Object.assign(r, clon(payload)))
    } else if (tipo === 'delete') {
      afectadas = filtrar(rows, filtros)
      const ids = new Set(afectadas.map(r => r.id)); op.ids = [...ids]
      S.tablas[q.t] = rows.filter(r => !ids.has(r.id)); rows = S.tablas[q.t]
    }
    op.desc = VERBO[tipo] + ' ' + (ETIQ[q.t] || q.t) + (tipo !== 'insert' && op.ids && op.ids.length > 1 ? ' (' + op.ids.length + ')' : '')
    S.cola.push(op)
    await Promise.all([setTabla(q.t, S.tablas[q.t] || rows), guardarCola()])
    emitir()
    return afectadas
  }

  // ── sincronización: cola → servidor, y después bajar todo ──
  function remapear(x) {
    if (typeof x === 'string') return esTmp(x) && S.mapa[x] !== undefined ? S.mapa[x] : x
    if (Array.isArray(x)) return x.map(remapear)
    if (x && typeof x === 'object') { const o = {}; for (const k in x) o[k] = remapear(x[k]); return o }
    return x
  }
  function tieneTmp(x) {
    if (typeof x === 'string') return esTmp(x)
    if (Array.isArray(x)) return x.some(tieneTmp)
    if (x && typeof x === 'object') return Object.values(x).some(tieneTmp)
    return false
  }
  function quitarColumna(p, col) {
    const q = Array.isArray(p) ? p : [p]; let hubo = false
    q.forEach(o => { if (o && typeof o === 'object' && col in o) { delete o[col]; hubo = true } })
    return hubo
  }
  async function enviar(op, payload, filtros) {
    const b = () => sbReal.from(op.t)
    if (op.op === 'insert') return b().insert(payload).select()
    if (op.op === 'upsert') return b().upsert(payload, op.opts && op.opts.onConflict ? { onConflict: op.opts.onConflict } : undefined).select()
    if (op.op === 'update') {
      if (op.bases && op.bases.length) {            // stock como diferencia respecto de lo que había al editar sin conexión
        for (const { id, base } of op.bases) {
          const s = await b().select('stock').eq('id', id).maybeSingle()
          if (s.error) return s
          if (!s.data) continue
          const nuevo = Math.round((Number(s.data.stock || 0) + (Number(payload.stock) - Number(base))) * 1e6) / 1e6
          const r = await b().update({ ...payload, stock: nuevo }).eq('id', id)
          if (r.error) return r
        }
        return { data: null, error: null }
      }
      let q = b().update(payload); for (const [m, a] of filtros) q = q[m](...a); return q
    }
    let q = b().delete(); for (const [m, a] of filtros) q = q[m](...a); return q
  }
  async function reenviar(op) {
    const payload = remapear(op.payload), filtros = remapear(op.filtros)
    const bases = op.bases ? remapear(op.bases) : null
    if (tieneTmp(payload) || tieneTmp(filtros) || (bases && tieneTmp(bases))) return 'Depende de un registro que no se pudo guardar antes'
    const o2 = { ...op, bases }
    for (let i = 0; i < 6; i++) {
      let r
      try { r = await enviar(o2, payload, filtros) } catch (e) { return esErrRed(e) ? RED : String(e.message || e) }
      if (!r.error) {
        if ((op.op === 'insert' || op.op === 'upsert') && Array.isArray(r.data)) {
          (op.tmpIds || []).forEach((tmp, k) => { if (tmp && r.data[k] && r.data[k].id !== undefined) S.mapa[tmp] = r.data[k].id })
          ;(op.numeroProv || []).forEach((n, k) => { if (n != null && r.data[k] && r.data[k].numero != null && Number(r.data[k].numero) !== Number(n)) S.avisos.push('La venta cargada sin conexión como N° ' + n + ' quedó registrada con el N° ' + r.data[k].numero) })
        }
        return 'ok'
      }
      if (esErrRed(r.error)) return RED
      const m = /Could not find the '([^']+)' column/.exec(r.error.message || '')
      if (m && quitarColumna(payload, m[1])) continue      // columna que aún no existe en la nube: se guarda sin ella
      return r.error.message || 'Error desconocido'
    }
    return 'No se pudo enviar'
  }
  async function bajar(tablas) {
    for (const t of tablas) {
      try {
        let rows = [], a = 0; const PAG = 1000
        for (;;) {
          let q = sbReal.from(t).select('*')
          if (t === 'auditoria') q = q.order('created_at', { ascending: false }); else if (t !== 'configuracion') q = q.order('id')
          let r = await q.range(a, a + PAG - 1)
          if (r.error && !esErrRed(r.error) && t !== 'configuracion') r = await sbReal.from(t).select('*').range(a, a + PAG - 1)
          if (r.error) { if (esErrRed(r.error)) throw RED; rows = null; break }
          rows.push(...(r.data || []))
          if ((r.data || []).length < PAG || (t === 'auditoria' && rows.length >= 3000)) break
          a += PAG
        }
        if (rows) await setTabla(t, rows)
      } catch (e) { if (e === RED || esErrRed(e)) { marcarSinRed(); return false } }
    }
    S.meta.ultimaSync = Date.now(); await guardarMeta()
    try { cacheInvalidate(null) } catch (e) {}
    emitir(); return true
  }
  async function sincronizar() {
    if (S.sincronizando) return
    S.sincronizando = true; emitir()
    try {
      if (!S.net) { if (!(await probar(4000))) return; recuperarSilencioso() }
      let enviados = 0
      while (S.cola.length) {
        const op = S.cola[0]
        const r = await reenviar(op)
        if (r === RED) { marcarSinRed(); break }
        S.cola.shift()
        if (r === 'ok') enviados++; else S.falla.push({ ...op, error: r })
        await guardarCola()
        emitir()
      }
      if (!S.cola.length) {
        const ok = await bajar(TABLAS)
        if (ok && enviados) aviso('success', 'Sincronizado ✅ ' + enviados + ' cambio' + (enviados === 1 ? '' : 's') + ' enviado' + (enviados === 1 ? '' : 's') + ' a la nube')
        while (S.avisos.length) aviso('warn', S.avisos.shift())
        if (S.falla.length) aviso('error', S.falla.length + ' cambio(s) no se pudieron sincronizar. Tocá el aviso de arriba para revisarlos.')
        if (!S.cola.length && Object.keys(S.mapa).length) { S.mapa = {}; await guardarCola() }
      }
    } finally { S.sincronizando = false; emitir() }
  }
  function recuperarSilencioso() { if (S.sondeo) { clearInterval(S.sondeo); S.sondeo = null } S.net = true; emitir() }

  // ── fachada con la misma forma que supabase-js ──
  const METODOS = ['select','insert','update','delete','upsert','eq','neq','gt','gte','lt','lte','like','ilike','is','in','not','or','order','limit','range','single','maybeSingle']
  class QB {
    constructor(t) { this.t = t; this.ops = []; this.noLocal = false }
    then(a, b) { return ejecutar(this).then(a, b) }
    catch(b) { return ejecutar(this).catch(b) }
    finally(f) { return ejecutar(this).finally(f) }
  }
  METODOS.forEach(m => { QB.prototype[m] = function (...a) { this.ops.push([m, a]); if (m === 'or') this.noLocal = true; return this } })
  const cliente = {
    from: t => new Proxy(new QB(t), { get(o, p, rcv) { if (p in o) return Reflect.get(o, p, rcv); if (typeof p === 'string') return (...a) => { o.ops.push([p, a]); o.noLocal = true; return rcv }; return undefined } }),
    channel: (...a) => sbReal.channel(...a),
    removeChannel: (...a) => sbReal.removeChannel(...a),
    rpc: (...a) => sbReal.rpc(...a),
    auth: sbReal.auth, storage: sbReal.storage
  }

  // ── indicador y API pública ──
  function pintarBadge() {
    const el = document.getElementById('net-badge'); if (!el) return
    const p = S.cola.length, f = S.falla.length
    let txt = ''
    if (f) txt = '⚠️ ' + f + ' sin sincronizar'
    else if (S.sincronizando) txt = '🔄 Sincronizando…'
    else if (!S.net) txt = '📴 Sin conexión' + (p ? ' · ' + p + ' pendiente' + (p === 1 ? '' : 's') : '')
    else if (p) txt = '⏳ ' + p + ' pendiente' + (p === 1 ? '' : 's')
    el.textContent = txt; el.style.display = txt ? '' : 'none'
    el.className = 'net-badge' + (f ? ' mal' : !S.net ? ' off' : '')
  }
  const api = {
    estado: () => ({ conectado: S.net, sincronizando: S.sincronizando, pendientes: S.cola.map(o => ({ uid: o.uid, desc: o.desc, ts: o.ts })), fallidas: S.falla.map(o => ({ uid: o.uid, desc: o.desc, ts: o.ts, error: o.error, payload: o.payload })), ultimaSync: S.meta.ultimaSync }),
    sincronizar: async () => { if (!S.net && !(await probar(4000))) { aviso('warn', 'Todavía no hay conexión'); return false } if (!S.net) recuperarSilencioso(); await sincronizar(); return true },
    descartar: async uidOp => { S.falla = S.falla.filter(o => o.uid !== uidOp); await guardarCola(); emitir() },
    reintentar: async uidOp => { const o = S.falla.find(x => x.uid === uidOp); if (!o) return; S.falla = S.falla.filter(x => x.uid !== uidOp); delete o.error; S.cola.push(o); await guardarCola(); emitir(); sincronizar() },
    probar, bajarTodo: async () => { if (!S.net && !(await probar(4000))) { aviso('warn', 'Sin conexión'); return false } S.net = true; return bajar(TABLAS) },
    _estadoInterno: S
  }
  api.listo = (async () => {
    await idbAbrir()
    S.cola = (await idbGet('cola')) || []; S.falla = (await idbGet('falla')) || []; S.mapa = (await idbGet('mapa')) || {}; S.meta = (await idbGet('meta')) || { ultimaSync: null }
    S.net = await probar(2500)
    if (!S.net) iniciarSondeo()
    S.listo = true; emitir()
    if (S.net) sincronizar()
    return S.net
  })()
  try {
    window.addEventListener('online', async () => { if (await probar(4000)) recuperar() })
    window.addEventListener('offline', () => marcarSinRed())
    document.addEventListener('visibilitychange', () => { if (!document.hidden && S.net && !S.cola.length && !S.sincronizando && Date.now() - (S.meta.ultimaSync || 0) > 300000) bajar(TABLAS) })
    setInterval(() => { if (S.net && !S.cola.length && !S.sincronizando && !document.hidden && Date.now() - (S.meta.ultimaSync || 0) > 600000) bajar(TABLAS) }, 60000)
  } catch (e) {}
  return { cliente, api }
}

