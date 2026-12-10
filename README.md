# Libellus Studio

Herramientas PDF locales, organizador, impresión de folletos, conversiones, anotaciones, OCR y protección AES-256. Aplicación web instalable e independiente de Libellus.

**Versión:** 1.1.0 (conversión local directa de DOCX a PDF y folleto A4, comparación de tres maquetaciones). La edición estable conserva su identidad PWA, todas las herramientas PDF y el motor de cifrado QPDF. [Abrir Libellus Studio](https://archaiosmagister.github.io/LibellusStudio/). La primera conversión descarga el motor original verificado; el resto funciona sin conexión. Si el navegador comparte almacenamiento con la antigua beta, reutiliza sus recursos sin descargar otra copia. La ruta beta sigue disponible para instalaciones existentes. La publicación depende de la validación completa de Chromium y WebKit sobre el artefacto estable exacto.

[Documentación técnica, funciones y límites](README-STUDIO.md) · [Validación y despliegue](.github/workflows/studio-validation.yml)

Origen: `ArchaiosMagister/Libellus`, rama `feat/libellus-studio`, commit `a88077bf20db5caed4a3a64a3a827a87e7213e38`. Se conserva el motor original como dependencia local y sus pruebas; el workflow histórico de Libellus se ha retirado y todas las validaciones y publicaciones corresponden a Libellus Studio. Ajuste de la comprobación de versión de QPDF para WebAssembly.
