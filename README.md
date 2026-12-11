# Libellus Studio

Herramientas PDF locales, organizador, impresión de folletos, conversiones, anotaciones, OCR y protección AES-256. Aplicación web instalable e independiente de Libellus.

**Versión:** 1.1.0 (conversión local directa de DOCX a PDF y folleto A4, comparación de tres maquetaciones). La edición estable conserva su identidad PWA, todas las herramientas PDF y el motor de cifrado QPDF. [Abrir Libellus Studio](https://archaiosmagister.github.io/LibellusStudio/). La primera conversión descarga el motor original verificado; el resto funciona sin conexión. Si el navegador comparte almacenamiento con la antigua beta, reutiliza sus recursos sin descargar otra copia. La ruta beta sigue disponible para instalaciones existentes. La publicación depende de la validación completa de Chromium y WebKit sobre el artefacto estable exacto.

[Documentación técnica, funciones y límites](README-STUDIO.md) · [Validación y despliegue](.github/workflows/studio-validation.yml)

Origen: `ArchaiosMagister/Libellus`, rama `feat/libellus-studio`, commit `a88077bf20db5caed4a3a64a3a827a87e7213e38`. Se conserva el motor original como dependencia local y sus pruebas; el workflow de Libellus no despliega desde este repositorio. Ajuste de la comprobación de versión de QPDF para WebAssembly.


## Segunda fase de Cristal

La interfaz opcional de Studio incorpora tarjetas de herramientas con relieve, hasta dos tarjetas con material óptico real, reflejo táctil, entrada breve mediante el muelle original y hasta seis lentes visibles en cabecera, herramientas fijas y grupos de opciones. Contornos con recorte propio e inerte en selectores de PDF y Word, incluyendo los modos del editor visual (máximo cinco visibles). Se conservan los estados aria-checked/aria-pressed y el select autoritativo, foco y navegación por teclado. Selectores nativos con halo, un único pomo de interruptor sobre el gradiente ya existente, relieve en paneles y apertura visual de acordeones seguros y avisos no críticos.

La textura del shader se genera de forma procedural con el tema y el color de acento elegido. Nunca se toma una instantánea del DOM, archivos, miniaturas, datos de los documentos, contraseñas ni anotaciones. Los rellenos y tintas nativos permanecen y la opacidad queda limitada por una cota de contraste de 4,5:1. Se mantiene la suspensión de la capa durante procesamiento, reducción de movimiento, escritura, vistas ampliadas y diálogos; no se anima el arrastre de páginas, el recorte, el lienzo de anotación ni la geometría del visor. No se animan exportaciones, confirmaciones, operaciones destructivas ni avisos de error. Clásico sigue siendo reversible y los recursos son locales.

La compilación conserva los motores PDF y Word, cachés, seguridad y exportaciones sin cambios. La auditoría conserva el PDF ficticio de tres páginas, comprueba controles nativos, teclado, geometría móvil, ausencia de lienzos en páginas y exportación con tres páginas. La nueva capa se valida antes de publicación.
