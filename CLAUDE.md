# QuimArts · guía rápida para Claude

ERP propio de una fábrica de limpieza, aromatización y cosmética. JavaScript puro (sin framework), Supabase como base,
jsPDF y SheetJS por CDN. Se publica en GitHub Pages (`/quimarts/`). Responder siempre en español, breve, sin pegar URLs.

## Estructura (leer `ESTRUCTURA.md` solo si hace falta)
- `index.html` solo tiene la pantalla y la lista de `<script src="js/NN-…js?v=N">`. Los módulos comparten el ámbito global y se cargan **en orden numérico**.
- `js/`: 00 offline · 01 núcleo (cliente Supabase, navegación, numeración) · 02 inicio · 03 insumos · 04 proveedores · 05 Excel de insumos · 06 fórmulas · 07 inventario y productos · 08 compras · 09 ventas · 10 clientes · 11 reportes · 12 interfaz (modal, toast) · 13 catálogo PDF · 14 anulaciones y ediciones · 15 eliminaciones · 16 tiempo real · 17 seguridad · 18 usuarios y sesión · 19 sincronización/instalación · 20 opciones · 21 retomar · 22 permisos · 23 arranque.
- Un cambio en un módulo → abrir solo ese archivo (y buscar con grep quién usa la función antes de cambiarla).
- `sb` es una fachada con copia local y cola de escritura (00-offline); `sbReal` es el cliente real.

## Publicar un cambio (siempre)
1. `node --check` de los archivos tocados.
2. Subir `?v=N` en `index.html` y `sw.js`, y `VERSION` en `sw.js` (cache `quimarts-app-vN`). Archivo nuevo o renombrado → anotarlo en `APP_ARCHIVOS` de `sw.js`.
3. Commit y `git push origin HEAD:main`. El repositorio se agrega a la sesión con `add_repo` (access push). El conector de GitHub no puede escribir.
4. Avisar al usuario: abrir la app con internet y cerrarla y abrirla de nuevo para tomar la versión nueva.

## Reglas del usuario
- **Nunca borrar datos de tablas.** Cambios de base solo aditivos (columnas nuevas, restricciones ampliadas), con `apply_migration`; proyecto `uqpsmzesmwnaubisuwlx`.
- No guardar contraseñas de usuarios en memoria ni en archivos. Seguridad solo del lado de la app: RLS está desactivado y el repo es público (riesgo conocido, decisión pendiente del usuario).
- Todo lo que se pueda hacer en la app debe tener permiso (`js/22-permisos.js`, catálogo `PERMISOS`). Al agregar una acción nueva: sumarla al catálogo y a su lista `f`.
- Sin sesión la app es de consulta (Inicio, Insumos, Inventario). El Administrador puede todo.
- Al terminar: decir en 1–2 líneas qué no se verificó o qué riesgo queda.

## Datos que conviene recordar
- `productos.categoria` se muestra como **Marca / Subcategoría** (guarda «Línea X: lema»). `productos.categoria_general` es la **Categoría**.
- `venta_items.tipo` ∈ producto / insumo / libre. Numeración de ventas: trigger `zz_ventas_asignar_numero`, formato `0001-00050`; anulada = marca fija «A».
- `usuarios.permisos` (jsonb) guarda solo las diferencias con el valor por defecto.

## Cómo probar sin la base real
Playwright (ya instalado) sirviendo la carpeta por HTTP local, interceptando `**/*supabase*/**` con datos de prueba y los CDN bloqueados. jsPDF real: `npm i jspdf@2.5.1` en una carpeta temporal y servir su `dist/jspdf.umd.min.js`. Probar PDFs con `pdftotext`. Nada de esto verifica el Supabase real: decirlo.
