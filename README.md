# Libellus Studio

Herramientas PDF locales, organizador, impresión de folletos, conversiones, anotaciones, OCR y protección AES-256. Aplicación web instalable e independiente de Libellus.

**Versión:** 1.0.1 (mantenimiento y corrección de errores). La publicación depende de la validación completa de Chromium y WebKit, incluida la prueba de cifrado independiente.

[Documentación técnica, funciones y límites](README-STUDIO.md) · [Validación y despliegue](.github/workflows/studio-validation.yml)

Origen: `ArchaiosMagister/Libellus`, rama `feat/libellus-studio`, commit `a88077bf20db5caed4a3a64a3a827a87e7213e38`. Se conserva el motor original como dependencia local y sus pruebas; el workflow de Libellus no despliega desde este repositorio. Ajuste de la comprobación de versión de QPDF para WebAssembly.
