# Acustika

Cliente de escritorio ultraligero en **Rust + Tauri v2 + WebView2** para YouTube Music con sesión real de Google, interfaz visual optimizada, letras sincronizadas, **Modo Inmersivo**, bloqueo de anuncios y **Control Móvil Wi-Fi (PWA + QR)**.

Creado por **Diego ([@0117DIEGO0117](https://github.com/0117DIEGO0117))**.

---

## Características

- **Base nativa en Rust (`Tauri v2` + `Edge WebView2`):** binario compacto e instalador Setup liviano (~`2.5 MiB`), sin duplicar Chromium ni Node.js en tiempo de ejecución.
- **Cuenta real de Google:** navegación directa sobre `https://music.youtube.com` con cookies nativas del sistema y apertura de enlaces externos en el navegador predeterminado.
- **Efectos visuales y reproductor:**
  - **Vista Liquid Stage (`Shift + L`):** interfaz flotante para el reproductor principal con barra superior e inferior estilo cápsula *Liquid Glass*, reloj *wireframe*, carrusel 3D interactivo, letra cinética enfocada y selector con materiales **Liquid Glass**, **Water** (ondas y caústicas interactivas) y **Fluido**, además de 14 temas de color.
  - Color dinámico extraído de la portada (`albumColorTheme`) aplicado al fondo y barra de progreso.
  - Resplandor ambiente (`ambientMode`), barra de navegación difuminada y reproductor translúcido.
  - Selector **Canción / Video** y selector de calidad directamente en el reproductor.
  - Ocultado de botones de *Upgrade* / *Me gusta*, mini reloj en barra superior y bandeja del sistema (*Tray*) opcional.
- **Audio FX y reproducción inteligente:**
  - **Ecualizador de 5 bandas** con presets (*Plano*, *Graves +*, *Pop*, *Rock*, *Voz clara*, *Modo noche*) y **Compresor dinámico** vía Web Audio.
  - **Crossfade** configurable, **Saltar silencios**, **Saltar canciones que no me gustan**, **Desactivar autoplay**, **Picture-in-Picture**, notificaciones de pista y selector de salida de audio.
- **Opciones de escritorio y menú clásico opcional:**
  - Barra de menú superior ocultable (**Complementos · Opciones · Ver · Navegación · Acerca de**), **Siempre al frente**, zoom (`Ctrl + +` / `-` / `0`), pantalla completa (`F11`), página de inicio personalizada, reanudar última canción al abrir e iniciar automáticamente con Windows.
- **Bloqueador de anuncios integrado:** filtrado en respuestas JSON/fetch/XHR y salto automático en DOM.
- **Letras sincronizadas + Modo Inmersivo (`Shift + F`):**
  - Resolución de letras desde Rust (`reqwest`, sin bloqueos CORS) usando **YouTube Music**, **LRCLib** y **LyricsGenius**.
  - Pestaña de letra sincronizada en el reproductor y vista inmersiva configurable (vinilo giratorio, romanización, alineación y atenuación oscura).
- **Control remoto desde el celular (iPhone & Android):**
  - Servidor local **Axum + WebSocket** (`puerto 26540`) servido directamente como PWA instalable.
  - Emparejamiento mediante **QR + PIN de 6 dígitos + JWT HS256**.
  - Búsqueda, exploración de biblioteca/playlists, gestión de cola, volumen, letras y alternado de Modo Inmersivo.
  - Reglas automáticas de Windows Defender Firewall desde el instalador NSIS y diagnóstico/autorización UAC desde el modal QR.
- **Discord Rich Presence & API local:** configuración de App ID propio desde *Configuración Acustika* y endpoint local en `127.0.0.1:9863`.

---

## Estructura del proyecto

```text
acustika/
├── bridge/                     # Frontend inyectado en WebView2 (TypeScript + SolidJS)
│   ├── config/defaults.ts      # Valores iniciales y metadatos de la app
│   ├── core/                   # IPC Tauri, adblocker, puente reproductor y parsers YTM
│   ├── features/               # Vista Liquid Stage, Modo Inmersivo, letras, temas y modales
│   ├── utils/                  # Parser LRC, extracción de paleta y romanización
│   └── main.tsx                # Punto de entrada y ciclo de vida en WebView2
├── src-tauri/                  # Backend nativo en Rust
│   ├── src/
│   │   ├── lib.rs              # Ventana principal, WebView2, bandeja del sistema y navegación
│   │   ├── commands.rs         # Comandos IPC expuestos al puente TypeScript
│   │   ├── config.rs           # Esquema tipado y persistencia JSON (%APPDATA%)
│   │   ├── lyrics.rs           # Clientes HTTP YTMusic / LRCLib / LyricsGenius
│   │   ├── mobile_remote.rs    # Servidor Axum + WebSocket, JWT, QR SVG y selector LAN
│   │   ├── firewall.rs         # Diagnóstico y elevación UAC para Firewall de Windows
│   │   └── discord.rs          # Cliente named-pipe para Discord Rich Presence
│   ├── web/mobile-app.html     # Interfaz PWA servida al teléfono
│   ├── capabilities/           # Permisos ACL estrictos para https://music.youtube.com/*
│   └── nsis/hooks.nsh          # Hooks del instalador Windows (reglas de Firewall)
└── brand/                      # Logotipo vectorial y fuente PNG de iconos
```

---

## Desarrollo y compilación (Windows)

### Requisitos

- [Node.js](https://nodejs.org/) >= 20 y `pnpm`
- [Rust](https://www.rust-lang.org/tools/install) (`stable-x86_64-pc-windows-msvc`)
- Visual Studio 2022 Build Tools (carga **Desarrollo para el escritorio con C++**)
- Microsoft Edge WebView2 Runtime (incluido en Windows 10/11)

### Comandos

```bash
# Instalar dependencias JS y generar el puente WebView
pnpm install
pnpm build:bridge

# Verificar tipos TypeScript del puente
pnpm typecheck

# Formatear y auditar Rust
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings

# Ejecutar tests unitarios en Rust
cargo test --manifest-path src-tauri/Cargo.toml

# Iniciar en modo desarrollo
pnpm dev

# Compilar binario + instalador Windows Setup (.exe)
pnpm build
```

El instalador final se genera en `src-tauri/target/release/bundle/nsis/`.

---

## Próximas mejoras planificadas

- Atajos multimedia globales y notificaciones nativas al cambiar de pista.
- Actualizador automático integrado para nuevas versiones desde GitHub Releases.
- Más temas visuales y controles avanzados de ecualización/audio.

---

## Créditos y licencia

- **Autor:** Diego ([@0117DIEGO0117](https://github.com/0117DIEGO0117))
- **Licencia:** [MIT](./LICENSE)
