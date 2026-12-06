# MyStudent Games: Hide & Seek

Módulo 3D multijugador de tercera persona integrado en MyStudent. Comparte el protocolo, reglas y simulación entre cliente y servidor, y mantiene su WebSocket separado del canal general de MyStudent. Este paquete está pensado para añadirse a una copia del repositorio MyStudent; **todavía no es una aplicación independiente con autenticación propia**.

> **Estado:** corte jugable de MVP implementado y compilado. La lógica de salas y simulación está cubierta por pruebas automatizadas. No se ha validado una partida completa entre navegadores/dispositivos reales, un hosting público ni el despliegue. No presentar esos puntos como probados.

## Qué incluye

- Ruta del juego `/games/hide-and-seek` y entrada desde la navegación de MyStudent.
- Salas públicas y privadas, código de invitación, listado de salas públicas, unión manual, máximo de ocho plazas, estado «listo», salida y expulsión por anfitrión. La lista pública es un navegador de salas; no existe una cola de matchmaking automático.
- Reanudación de plazas desconectadas durante 30 segundos, con token de un solo uso que se rota al reanudar.
- Endpoint WSS dedicado `/ws/games/hide-and-seek`; no reemplaza `/ws`.
- Identidad basada en la sesión Supabase ya existente y lectura del perfil MyStudent en servidor. No se incluyen credenciales.
- Fases autoritativas: preparación de 35 s, búsqueda de 3 min y resultados. Los valores se ajustan en `src/games/hideAndSeek/config.ts`.
- Modo Hide & Seek y variante Prop Hunt; roles aleatorios, movimiento, salto, carrera, transformación en caja/barril/seto/estatua con cooldown, señuelo visual, camuflaje, rastreador aproximado, capturas y puntuación.
- Simulación de servidor a 20 Hz; el cliente predice el movimiento propio y suaviza/interpola jugadores remotos. El buscador sólo recibe la posición de escondidos dentro de alcance, cono visual y línea de visión; el servidor vuelve a validar las capturas.
- Escena 3D original generada proceduralmente con Three.js: patio/parque, pabellón, caseta, club, fuente, estanque, árboles, bancos, jardineras, vallas y objetos. Personajes y props también son geometría propia; no hay paquetes de modelos externos.
- Cámara de tercera persona con ratón, controles de teclado, HUD, temporizador, puntuaciones, resultados y retorno al lobby por el anfitrión. Selector de calidad baja/media/alta.
- Límites de tamaño y frecuencia de mensajes, validación de origen, heartbeat, límites de conexiones, colas y desconexiones. Las salas son estado en memoria de un único proceso.

## Controles de PC

Haz clic en la escena para capturar el ratón. Usa **WASD** para moverte, **ratón** para orientar la cámara, **Espacio** para saltar, **Shift** para correr, **Q** para cambiar/dejar la transformación, **1–4** para la habilidad indicada en el HUD y **clic izquierdo** para intentar capturar con el buscador. Los controles de cámara pueden depender del soporte del navegador a Pointer Lock.

## Límites conocidos

- No hay voz espacial, chat de voz, grabación ni almacenamiento de audio. Tampoco hay efectos de sonido del juego. El señuelo actual es un efecto visual autoritativo, no una fuente de audio.
- No hay selector de personaje, pelo, ropa, accesorios ni catálogo de cosméticos; los personajes son un modelo procedural común.
- La calidad se selecciona manualmente. No hay detección automática del equipo, ajuste de resolución independiente ni LOD formal.
- Las colisiones son un controlador propio sobre el plano X/Z con cajas lógicas del mapa y gravedad/salto vertical sencillo; no se usa Rapier, no hay escaleras ni navegación por varios pisos.
- Las transformaciones sustituyen el modelo al recibir el estado; no hay una transición visual avanzada de morph.
- El listado público y la unión están implementados; no hay asignación automática de matchmaking.
- Las salas, códigos y sesiones viven en memoria. Un reinicio del proceso las pierde; el estado no se comparte entre réplicas. El límite local es un proceso, no un sistema desplegado de alta disponibilidad.
- El cliente depende de MyStudent Auth y el servidor consulta la tabla existente `profiles`. No se ha creado el modo invitado independiente solicitado originalmente.
- No se ha probado la partida WSS con dos equipos, el cruce de NAT/firewalls, hosting externo, persistencia en Supabase ni compatibilidad de un proveedor. Hace falta un proceso Node persistente que permita WebSocket seguro (`wss://`) en el mismo origen/ruta. No se promete que el hosting actual sea gratuito o compatible.
- La migración 023 sólo define un futuro esquema de resultados; este código no escribe en esas tablas.

## Estructura del módulo

- `src/games/hideAndSeek/protocol.ts`: tipos, mensajes y validaciones de protocolo.
- `src/games/hideAndSeek/config.ts`: tiempos, velocidades, habilidades, distancias de visión y perfiles gráficos.
- `src/games/hideAndSeek/world.ts`: mapa lógico, spawns y colliders.
- `src/games/hideAndSeek/simulation.ts`: movimiento compartido, reglas autoritativas, privacidad de snapshots y resultados.
- `src/modules/games/hideAndSeek/HideAndSeekView.tsx`: lobby, conexión, HUD, resultados y acciones.
- `src/modules/games/hideAndSeek/client/GameScene.tsx`: escena Three.js, cámara, input y presentación.
- `src/services/games/hideAndSeek/RoomManager.ts`: salas, plazas, códigos y reanudación.
- `src/services/games/hideAndSeek/GameSessionManager.ts`: coordinación autoritativa de partidas.
- `src/services/games/hideAndSeek/websocket.ts`: autenticación, límites, ticks y endpoint aislado.
- `tests/games/hideAndSeek/`: pruebas de salas y simulación.
- `supabase/manual_migrations/202601010023_hide_and_seek_games.sql`: migración manual no aplicada.

## Ejecución local dentro de MyStudent

1. Aplica el ZIP sobre una copia compatible de MyStudent (ver «Exportación»). No lo extraigas sobre una copia con cambios no guardados sin revisar antes el diff.
2. Desde la raíz del repositorio, instala dependencias siguiendo el lockfile de Bun (`bun install --frozen-lockfile`) y crea `.env` a partir de `.env.example` con credenciales de desarrollo propias. Para el módulo se utilizan la autenticación Supabase y el perfil ya existentes; la conexión PostgreSQL la configura el proyecto anfitrión. Mantén todo secreto sólo en el servidor; nunca pongas `SUPABASE_SERVICE_ROLE_KEY` en variables `VITE_*`.
3. **No uses credenciales de producción para la primera ejecución local.** El arranque general de MyStudent puede ejecutar el migrador de la aplicación cuando detecta una base configurada. La migración Hide & Seek 023 permanece fuera de `supabase/migrations` y no debe aplicarse como parte de esta entrega.
4. Con dependencias y entorno de desarrollo preparados, ejecuta `npm run dev` (por defecto sirve en el puerto 3000; se respeta `PORT` si el hosting asigna otro) e inicia sesión en MyStudent. Abre `/games/hide-and-seek`.
5. Para validar sólo el código que no necesita servicios externos, ejecuta `npm run lint`, `npm run test:games` y `npm run build`.

Para probar desde otra red se necesita publicar por cuenta propia un único proceso Node con TLS/WSS, persistencia y WebSocket habilitado. La URL del navegador y el upgrade WSS deben llegar al mismo servicio. Crea una sala, comparte su código, únete desde el segundo cliente, marca a todos listos e inicia como anfitrión. **Ese recorrido de dos equipos todavía no se ha ejecutado ni se ha confirmado ningún hosting/gratuidad.**

## Integración y autenticación

El cliente obtiene el JWT de la sesión MyStudent y lo envía como primer mensaje del WebSocket; el JWT no va en la URL. El servidor lo verifica mediante el cliente Supabase de servidor, comprueba que el perfil no esté suspendido/bloqueado y obtiene el nombre del perfil. El WSS está unido al servidor HTTP Node existente, por lo que debe desplegarse junto al backend, no en un hosting estático aislado.

El directorio `src/games/hideAndSeek/` mantiene reglas y datos de dominio relativamente independientes. El adaptador actual de sala, autenticación y persistencia de identidad sí depende de MyStudent. Para reutilizarlo fuera de MyStudent hace falta implementar y probar otro adaptador de identidad (por ejemplo, cuentas temporales de desarrollo); aún no está incluido.

## Migración SQL 023

`supabase/manual_migrations/202601010023_hide_and_seek_games.sql` está guardada en la carpeta manual. **No se ha ejecutado ni se ha conectado a Supabase para aplicarla.** No mover a `supabase/migrations`: el migrador normal del servidor puede procesar migraciones automáticas. No hay persistencia de partidas finalizadas en el código actual.

## Validación de esta entrega

- `npm run lint`: correcto (TypeScript sin emitir archivos).
- `npm run test:games`: **16/16 pruebas** correctas (salas, reserva/reanudación, límites, movimiento, visión, obstáculos, habilidades y fases).
- `git diff --check`: correcto.
- `npm run build`: correcto; generó SPA y service worker. Vite avisa de chunks superiores a 500 kB: `index` 814.92 kB y `three.module` 584.27 kB sin comprimir. La escena del juego se carga bajo ruta lazy.
- Para poder hacer este build en la sesión se usó un enlace local de `node_modules/workbox-window` hacia la copia transitiva ya instalada; la dependencia directa quedó declarada en `package.json` y `bun.lock`. Bun no estaba instalado aquí, por lo que **una instalación limpia desde el lockfile no se verificó**.
- No se ejecutó una prueba end-to-end de autenticación/WebSocket con Supabase real, ni una partida multi-dispositivo, test de carga, test de hosting o despliegue.

## Exportación

El paquete ZIP contiene los archivos del módulo y los puntos de integración de MyStudent. Está preparado para aplicarse sobre la base `d471b36` indicada en el informe; no es una aplicación autónoma. No incluye `node_modules`, claves, tokens, credenciales ni datos. Revisa la lista y el diff antes de copiar los archivos sobre un repositorio distinto.