# Solis Console

Consola web de salón para **Smart TV** controlada desde los **móviles** mediante código QR y WebSockets en tiempo real.

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=1E1B2E)
![Node.js](https://img.shields.io/badge/Node.js-Express_5-339933?style=flat-square&logo=node.js&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?style=flat-square&logo=socket.io&logoColor=white)
![HTML5 Canvas](https://img.shields.io/badge/HTML5-Canvas_2D-E34F26?style=flat-square&logo=html5&logoColor=white)

<!-- Añade aquí tu captura o GIF de la TV y el móvil -->

---

## Qué resuelve

**Solis Console** convierte cualquier navegador de Smart TV en una consola multijugador local sin cables, mandos dedicados ni instalación en los teléfonos:

- **Origen único (`:3000`)**: Express sirve la aplicación web compilada y comparte el servidor HTTP con Socket.IO.
- **Emparejamiento instantáneo por QR**: Al abrir la TV aparece un código de sala de 4 letras y un QR generado dinámicamente con la IP de la red local (o el host público si se expone mediante túnel HTTPS).
- **Menú principal en cuadrícula 3×3**: Hub navegable desde el móvil del jugador 1 con 9 ranuras de cartucho preparadas para crecer sin tocar la infraestructura de salas.
- **Autoridad en el servidor**: Toda la lógica de partidas, colisiones, temporizadores y reparto de roles privados corre en Node.js para evitar trampas y desincronizaciones.

---

## Catálogo de juegos incluidos (3 juegos completos + 6 ranuras expansibles)

| Casilla | Juego | Jugadores | Mando móvil | Resumen |
| :---: | :--- | :---: | :--- | :--- |
| `01` | **Solis Arena** | 1–4 (con bots IA) | Doble joystick en horizontal | PvP Arena Brawler *top-down* con 4 armas, curaciones, tormenta y 5 mapas aleatorios. |
| `02` | **El Impostor** | 3–20 | Vertical (privado) | Juego social de palabra secreta para jugar hablando en persona, reparto privado por socket sin filtrar roles y control de rondas desde el anfitrión. |
| `03` | **Solis Golf** | 1–8 (con bots IA) | *Slingshot* en vertical | Minigolf 2D por turnos con física autoritativa de sub-pasos, cámara *following*, 30 hoyos (Fácil → Difícil) y Cajas Misteriosas con ruleta de 16 modificadores. |

### 1. Solis Arena
Brawler de supervivencia *top-down* con rotación de mapas tipo *bag* (no se repite el mismo mapa dos rondas seguidas), cajas destructibles, arbustos, 4 armas diferenciadas, curaciones y tormenta que cierra la arena. El servidor simula la partida a **40 Hz** y la TV interpola el renderizado en Canvas 2D.

- **5 mapas incluidos**: *Cañón Terracota*, *Jardín Laberinto*, *Atolón Turquesa*, *Ruinas del Templo* y *Taller Solar*.

### 2. El Impostor
Juego social diseñado para la sobremesa y el salón: cada jugador consulta su rol y palabra secreta directamente en su móvil. El servidor envía los datos sensibles únicamente al `socket.id` de cada jugador mediante un evento privado (`impostor:private`), evitando que ningún rol se filtre en el *broadcast* público de la TV.

- **Control de sala**: El anfitrión gestiona la configuración, el inicio de rondas, el paso de fase y la revancha sin desconectar al grupo.

### 3. Solis Golf
Minigolf 2D por turnos pensado para hasta 8 jugadores (humanos o bots IA). La simulación física dedicada corre en el servidor a **60 Hz con 6 sub-pasos** por *tick* para resolver colisiones precisas contra muros, obstáculos y hoyo.

- **Experiencia TV + móvil**: Cámara suave que sigue la bola activa (*following*), control táctil tipo *slingshot* en vertical desde el móvil, **30 hoyos** progresivos (Fácil → Difícil) y **Cajas Misteriosas** con ruleta de **16 modificadores** que alteran cada tiro o ronda.

---

## Arquitectura técnica

Monorepo en TypeScript dividido en tres paquetes lógicos servidos desde un **origen único en el puerto `:3000`**:

```text
SolisConsole/
├── shared/                     # Contratos compartidos (protocolo, tipos, mapas, hoyos, palabras)
│   ├── protocol.ts             # Eventos tipados Socket.IO (Cliente <-> Servidor)
│   └── games/
│       ├── registry.ts         # Catálogo central 3×3 (ranuras 01–09)
│       ├── brawler/            # Mapas de Solis Arena
│       ├── impostor/           # Tipos y banco de palabras
│       └── golf/               # 30 hoyos, validación y 16 modificadores
│
├── server/src/                 # Backend autoritativo (Node.js + Express 5 + Socket.IO)
│   ├── index.ts                # Servidor HTTP único (:3000), autodetección LAN y bucles de tick
│   ├── rooms.ts                # Gestión de salas, QR, P1–PN y reconexión
│   ├── simulation.ts           # Simulación autoritativa de Solis Arena (40 Hz)
│   └── games/
│       ├── types.ts            # Interfaces GameModule / IGameSession
│       ├── index.ts            # Mapa de módulos de juego registrados
│       ├── brawler/            # Adaptador de Solis Arena
│       ├── impostor/           # Estado y reparto privado por socket (impostor:private)
│       └── golf/               # Física autoritativa (60 Hz × 6 sub-pasos), IA y modificadores
│
└── client/src/                 # Frontend React 19 + Vite + HTML5 Canvas 2D
    ├── lib/socket.ts           # Cliente Socket.IO tipado
    ├── engine/                 # Renderizador 2D, audio Web Audio API y controles táctiles
    ├── views/                  # Shell TV, Hub 3×3, Welcome QR y mandos base
    └── games/
        ├── impostor/           # Vistas TV/mando + miniatura del hub
        └── golf/               # Canvas, cámara following, raycast, mando slingshot
```

### Flujo de sincronización en tiempo real

```text
  [ Móviles (Mandos táctiles) ]
        │  inputs / acciones / slingshot (WebSocket)
        ▼
  [ Servidor Node.js + Socket.IO :3000 ]
        │  • Simulación autoritativa (40 Hz Arena / 60 Hz × 6 Golf)
        │  • Reparto privado por socket (El Impostor -> impostor:private)
        │  • Estado público de sala y snapshots de juego
        ▼
  [ Smart TV (React + HTML5 Canvas 2D) ]
        │  • Renderizado e interpolación a 60 fps + cámara following
        │  • Sin lógica crítica en el cliente
```

---

## Instalación y cómo jugar en tu Smart TV

### Requisitos
- **Node.js 20+** (probado con TypeScript 5.8 y Vite 6).
- La **Smart TV**, el **PC/servidor** y los **móviles** conectados a la misma red Wi-Fi.

### Pasos

```bash
# 1. Instalar dependencias
npm install

# 2. Verificar tipos y compilar cliente + servidor
npm run build

# 3. Arrancar el servidor de producción en :3000
npm run start
```

Para desarrollo con recarga en vivo en el mismo puerto:

```bash
npm run dev
```

### Abrir en la Smart TV (red local)
1. Al arrancar, el servidor detecta automáticamente tu IP de red local e imprime la URL lista para usar (por ejemplo `http://192.168.1.45:3000`).
2. Abre `http://TU_IP_LOCAL:3000` en el navegador de la Smart TV.
3. Escanea el código QR con los móviles: se unirán automáticamente a la sala y el primer jugador (`P1`) controlará el menú `3×3`.

> **Nota sobre túnel HTTPS (`cloudflared`):** En red local Wi-Fi **no necesitas túnel HTTPS** para jugar. Usa `cloudflared tunnel --url http://localhost:3000` únicamente cuando quieras compartir la sala con jugadores fuera de tu red local, o si el navegador de algún dispositivo restringe APIs que exijan contexto seguro (HTTPS).

---

## Cómo añadir un nuevo juego (ranuras `04–09`)

El hub `3×3` está desacoplado de cada juego mediante [`shared/games/registry.ts`](shared/games/registry.ts). Para convertir una casilla `Próximamente` en un juego jugable:

1. **Declara la casilla en [`shared/games/registry.ts`](shared/games/registry.ts)** cambiando `status: 'coming_soon'` por `'playable'`, con su `id`, `title`, `subtitle`, rango de jugadores y color de acento:

   ```ts
   {
     slotIndex: 3, // Casilla 04
     id: 'mi-juego',
     code: '04',
     status: 'playable',
     title: 'Mi Juego',
     subtitle: '2–4 J · Descripción breve',
     minPlayers: 2,
     maxPlayers: 4,
     supportsBots: false,
     accentColor: '#2979FF',
     controllerLayout: 'dual-stick',
     badgeText: '2–4 JUGADORES',
   }
   ```

2. **Implementa la sesión autoritativa en el servidor** (`server/src/games/mi-juego/index.ts`) siguiendo las interfaces `GameModule` / `IGameSession` de [`server/src/games/types.ts`](server/src/games/types.ts), y regístrala en [`server/src/games/index.ts`](server/src/games/index.ts).

3. **Crea las vistas de TV y mando** en `client/src/games/mi-juego/` y conéctalas en:
   - [`client/src/views/TvShell.tsx`](client/src/views/TvShell.tsx) (vista principal en la Smart TV).
   - [`client/src/views/controller/ControllerView.tsx`](client/src/views/controller/ControllerView.tsx) (mando táctil en el móvil).

El emparejamiento por QR, el código de sala, la navegación del menú `3×3` y el regreso al hub se reutilizan automáticamente.

---

## Licencia

Distribuido bajo licencia **MIT**. Consulta el archivo [LICENSE](LICENSE) para más detalles.
