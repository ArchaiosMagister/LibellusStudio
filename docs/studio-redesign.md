# Rediseño de los espacios de trabajo de Studio

Base: 9bf9f970a93a6190a2acdfdf476240f915fcb735 (1.1.2). Rama de trabajo independiente; no publicar hasta superar la auditoría.

## Primera intervención
- Mantener todos los IDs de los controles y las opciones y valores nativos del HTML. No cambiar motores de documento, exportación, seguridad, OCR ni Word.
- Compactar paneles, grupos, espaciado y tipografía; conservar color personalizable, negro OLED y zonas seguras iOS.
- Interruptores con checkbox nativo para opciones binarias; conservar checkboxes de selección de páginas e idiomas.
- 17 selectores estáticos se presentan como grupos de opciones visibles; sincronizar valor, teclado, desactivación, Word y restauraciones programáticas. El desplegable nativo sigue siendo la fuente de verdad.
- Mantener las advertencias de pérdida de texto, orden de escaneos y adaptación de documentos. Reducir las instrucciones redundantes de cabecera.

## Inventario funcional y siguiente intervención
| Modalidad | Controles/operaciones a conservar |
|---|---|
| Organizar/unir | Importación PDF/imágenes, inserción, selección por intervalo/origen/paridad, rotación, duplicar/eliminar/blanco, reordenación, historial, miniaturas, exportación |
| Extraer/dividir | Ámbito, selección, intervalo, grupos, paridad, exportaciones |
| Intercalar | Ámbito, anversos, inversión y giro, aplicar/guardar |
| Imposición | Cuatro operaciones, entrada y corte, papel, cuadernillos, márgenes, separación, contraportada, marcas, RTL, reversos, compensación, prueba, calibración, perfiles, tres vistas, exportación |
| Word | Motor, archivo, tres adaptaciones, tres márgenes, comparación, fuentes locales, alternativas manuales, avisos de seguridad, revisión, exportación y cancelación |
| Anotar | Diez herramientas, color, opacidad, grosor, relleno, texto/fuente, imagen, selección, historial, navegación, zoom, pantalla completa |
| Recortar/redimensionar/marca | Ámbito, márgenes, formato/orientación/medidas, texto/color/tamaño/opacidad/ángulo, vista, aplicar/restaurar/exportar |
| Numerar | Activación, portada, fuente, vista, exportación |
| Imágenes a PDF | Papel, orientación, resolución, margen, organización y exportación |
| PDF a imágenes/comprimir/grises | Ámbito, PNG/JPG, resolución/calidad, dos métodos de compresión, niveles, avisos y exportación |
| Extraer texto/imágenes | Ámbito y exportación |
| OCR | Ámbito, salida, resolución, distribución, idiomas, omitir texto existente, cancelar, resultados |
| Metadatos/marcadores/proteger | Copiar/editar/eliminar propiedades, marcadores editables, contraseña/confirmación/ámbito, disponibilidad del motor y exportación |

Pendiente: distribución documento-ajustes por herramienta y anchura, simplificación de importación/exportación, recorrido completo de estados y avisos, pruebas visuales en 320/390/820/1024/1366 px, iPad Split View, modos claro/OLED y WebKit/Chromium. Comparar resultados PDF con la base y comprobar Word, actualización PWA y offline. No tratar una inspección estática como una validación de navegador.


## Segunda intervención
- Distribución documento/ajustes en edición, imposición, numeración y anotación; miniaturas junto a comandos de organización/selección en pantallas de al menos 900 px. En estrechas se mantiene el orden de lectura, sin barras superpuestas.
- DOCX: ajustes y acciones de conversión juntos, resultados en panel independiente; no mostrar cajas de resultados vacías en móvil.
- Ocho grupos de opciones adicionales (papel, miniaturas, vista de imposición, prueba parcial y OCR), preservando valores y sincronización con perfiles, preferencias y navegación.
- Corrección de la prueba visual del interruptor; pruebas de teclado, posición de paneles a 1024/390 px, actualización de perfiles y desbordamiento.
- Inspección estática: mismos IDs y misma secuencia de controles nativos, equilibrio de contenedores HTML y CSS, selectores de prueba actualizados. La ejecución integral de navegador todavía está pendiente.

- Refinamiento: prioridad CSS de los resultados Word y de los campos de medidas; ancho útil máximo de 1440 px. Añadidas comprobaciones Word a 1024 y 390 px. Compilación sintáctica aislada de los tres módulos JS modificados y prueba simulada de los 25 grupos (selección, eventos, teclado, bloqueo y restauración); esto no sustituye la prueba Chromium/WebKit integral.


## Tercera intervención
- Etiquetas y ayuda condensadas, sin suprimir advertencias de seguridad, compatibilidad, rasterización, OCR o revisión de Word.
- Cuatro grupos de selección adicionales: resolución de imágenes, resolución de conversión y operaciones del modo combinado. Total: 29.
- Contraportada y marcas de pliegue a mano; opciones dependientes de operación intactas. Reducir numeración redundante, botones de cancelación inactivos y resúmenes de exportación sin ajustes.
- Cambiar de selección a todas las páginas contrae las miniaturas en las herramientas que no requieren selección. Se pueden volver a abrir.
- Word identifica el archivo cargado y esconde los controles de adaptación hasta que exista un documento. La recuperación manual y las fuentes siguen accesibles.
- Avisos en flujo normal, sin superposición: confirmaciones no esenciales desaparecen a los 5 s; errores/advertencias se mantienen hasta cerrar o reemplazar. La disponibilidad de actualización sigue indicada por el botón Recargar.
- Pruebas de navegador adaptadas a los nuevos controles, comprobación del estado de selección y de los avisos; sintaxis JS y máquina de estados de avisos verificadas de forma aislada. No se ha ejecutado aún la suite real.


## Cuarta intervención: táctil y accesibilidad
- Botones de navegación por página y grupo compactos, con nombre accesible y área mínima de 44 px. Los diez instrumentos de anotación mantienen icono y etiqueta; cinco columnas en móvil, encabezado contextual de la herramienta activa. Interruptores nativos identificados como tales; selección de páginas e idiomas sigue siendo checkbox.
- No se reescriben estados ARIA/disabled si no cambian. Confirmaciones no esenciales no se retiran mientras hay un puntero activo dentro del espacio PDF.
- Ocultar el pie de exportación vacío de herramientas directas antes de cargar un documento, sin retirar compatibilidad cuando se carga.
- Añadida matriz de pruebas con un PDF real: 390, 600, 1024 px en OLED y 390 px en claro, para las 20 rutas PDF disponibles (excluye protección si el motor no está disponible). Comprobar área táctil, desbordamiento, estado y foco de radios, conservación del documento y paneles ajenos. Los recorridos de generación existentes no se sustituyen.
- Sintaxis de módulos y contrato de controles verificados estáticamente. La comprobación de navegadores se realiza en PR independiente, sin publicar.


## Corrección y prevalidación local antes del siguiente envío
- Fallo original de Chromium en OCR: «Valenciano/catalán» desbordaba su casilla. Se detectó también, sin otro lanzamiento de CI, que el botón «Guardar marcador» se comprimía y recortaba en 320/360 px.
- La etiqueta de cada una de las 20 casillas e interruptores tiene ahora un elemento de texto flexible, con ajuste de línea independiente de la casilla. El OCR utiliza columnas adaptables de 180 px y conserva dos columnas en móvil. Los tres botones de marcadores tienen una base flexible y pueden pasar de fila.
- Se recuperó la compilación satisfactoria de main (9bf9f970a93a6190a2acdfdf476240f915fcb735) y se reconstruyeron los cinco archivos de ejecución de esta PR; sus SHA de blob coincidieron con el commit fallido 183a4816ec8ff4b5cd049b355a4b8f2d6091c836. La copia local ejecutó el HTML y CSS reales y los módulos de la aplicación mediante carga en memoria (sin navegación de red ni service worker; PDF.js en hilo principal).
- Chromium local: primera matriz de 1092 configuraciones recogió ambos problemas de distribución; después de corregirlos, 1092 configuraciones con puntero normal y 1092 con puntero táctil, sin problemas; 20 recorridos funcionales y 128 comprobaciones de distribución con vistas previas reales, sin errores JavaScript. Entre ellos, importación, selección, teclado, reorganización, impresión, edición, anotación, perfiles, marcadores, metadatos, conversión, extracción, numeración y DOCX preparado.
- Se amplía la prueba permanente de desbordamiento a botones y casillas, y la matriz con PDF cargado a 320/360/700/900 px además de las resoluciones anteriores. No se suprime ninguna aserción.
- Antes de cada envío: recuperar o compilar el candidato, ejecutar localmente las pruebas y todos los caminos afectados, reunir todos los fallos, corregirlos juntos y repetir la batería; usar CI como confirmación final. Si el entorno impide alguna prueba, documentar exactamente cuál. La prueba local en memoria no acredita WebKit, instalación/actualización PWA, ejecución del trabajador OCR/QPDF o conversión directa de Word (paquete externo no disponible).
