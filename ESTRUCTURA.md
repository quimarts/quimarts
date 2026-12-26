# QuimArts · estructura

- `index.html` — solo la estructura de la pantalla y la lista de archivos que se cargan.
- `css/estilos.css` — todos los estilos.
- `js/` — un archivo por módulo, **se cargan en el orden del número** (comparten todo entre sí):
  00 offline · 01 núcleo · 02 dashboard · 03 insumos · 04 proveedores · 05 insumos Excel · 06 fórmulas ·
  07 inventario y productos · 08 compras · 09 ventas · 10 clientes · 11 reportes · 12 interfaz ·
  13 catálogo PDF · 14 anulaciones y ediciones · 15 eliminaciones · 16 tiempo real · 17 seguridad ·
  18 usuarios · 19 sincronización/instalación · 20 opciones · 22 permisos · 23 arranque.
- `sw.js` — guarda la app para usarla sin conexión. **Si agregás o renombrás un archivo, hay que anotarlo en `APP_ARCHIVOS` de `sw.js`.**
- Al publicar un cambio: subir `?v=10` → `?v=11` en `index.html` (y en `sw.js`, junto con `VERSION`) para que los celulares tomen los archivos nuevos.
