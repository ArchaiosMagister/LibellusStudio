# Word a folleto — rama experimental

- A4 vertical: cambia exclusivamente las propiedades de página OOXML a A5, con márgenes opcionalmente adaptados; el tamaño de letra, los estilos, las tablas, las imágenes y los otros miembros ZIP no se modifican. Las tablas de ancho fijo y saltos deben revisarse en el PDF.
- A5 vertical: conserva los bytes exactos del original.
- Otros tamaños, horizontal y secciones mixtas/implícitas: elección explícita. El modo proporcional convierte el PDF a A5 sin rasterizar antes de imponer.
- Se rechazan archivos excesivos, XML inválido, macros y edición de documentos firmados.
- El PDF de lectura debe tener todas sus páginas en A5 vertical (salvo reducción explícita); el motor existente verifica la imposición y los blancos. No se toca el espacio de trabajo de PDF.
- La interfaz normal ofrece el flujo local DOCX preparado → exportación en Word/Pages/LibreOffice → importación del PDF de lectura → dos PDF descargables.
- Existe un adaptador experimental para @matbee/libreoffice-converter 2.7.2. Un build de laboratorio puede suministrar LIBELLUS_WORD_DIR apuntando al paquete npm exacto con sus binarios y licencia. El motor solo se habilita con crossOriginIsolated y SharedArrayBuffer. Se sirve del mismo origen, no se precarga ni se promete funcionamiento offline del motor pesado. GitHub Pages no aporta por defecto las cabeceras COOP/COEP; no se cambia el service worker estable para forzarlas.
- Pendiente antes de publicar la conversión automática: verificar procedencia/licencias completas del runtime, hosting con COOP/COEP sin afectar a la PWA, descarga y caché bajo demanda, cancelación y memoria real (especialmente iPad), fuente Palatino autorizada y fixtures DOCX complejos de alta fidelidad. La ruta experimental no se activa en el build estándar.
