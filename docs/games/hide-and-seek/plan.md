# MyStudent Games: Hide & Seek — plan y estado de entrega

## Dirección y arquitectura

Módulo multijugador 3D de tercera persona, español y PC, integrado en MyStudent. Combina escondite tradicional y Prop Hunt en el mismo flujo. Dominio/protocolo y simulación compartidos viven en `src/games/hideAndSeek/`; React y Three.js en `src/modules/games/hideAndSeek/`; salas y autoridad de partida en `src/services/games/hideAndSeek/`; pruebas en `tests/games/hideAndSeek/`. La ruta es `/games/hide-and-seek`, y el WSS de juego es `/ws/games/hide-and-seek`, separado de `/ws`.

El servidor gobierna plazas, roles, fase, tiempo, movimiento validado, habilidades, capturas y resultados. Las salas y sesiones están en memoria en un único proceso Node. La identidad actual sí utiliza Auth y perfiles MyStudent; el núcleo del juego es reusable por separado, pero el adaptador independiente con cuentas invitadas aún no se implementó.

## Fases

| Fase | Estado | Alcance real |
|---|---|---|
| 1. Arquitectura | Implementada | Arquitectura, límites de privacidad, carpetas y plan documentados. El módulo se integra en MyStudent; aún no tiene adaptador autónomo de identidad. |
| 2. Salas y sincronización | Implementada en código; E2E pendiente | Salas públicas/privadas, lista pública con unión manual, invitación, máximo 8, listo, expulsión, host, reconexión con reserva 30 s, límites WSS y snapshots a 20 Hz. No es matchmaking automático ni se probó entre equipos por Internet. |
| 3. Movimiento y cámara | Implementada con física simplificada | Cámara tercera persona, ratón, movimiento relativo, predicción propia, interpolación remota, salto/gravedad, colisiones 2D X/Z y límites. No usa Rapier ni soporta desniveles/escaleras. |
| 4. Mapa y personajes | Implementada proceduralmente | Patio de MyStudent con pabellón, caseta, club, estanque/fuente, caminos, vallas, árboles, bancos, jardineras y props. Personaje cartoon y props se construyen con geometría Three.js original; sin modelos rigged externos ni selector cosmético. |
| 5. Mecánicas | Implementadas y cubiertas en simulación | Roles aleatorios, 35 s de escondite, 3 min de búsqueda, transformación con cooldown, sprint, señuelo visual, camuflaje, rastreador de banda/distancia, captura autoritativa, puntuación y resultados. |
| 6. Interfaz/audio/voz | Parcial | Lobby, HUD, fase/temporizador, rol, habilidades, puntuaciones, errores, resultados y controles en español. No hay voz espacial, chat de voz, SFX ni almacenamiento de audio. |
| 7. Personalización/ajustes | Parcial | Selector manual de calidad baja/media/alta. No hay selector de personaje, peinado, ropa, accesorios, audio ni ajuste de resolución/adaptación automática. |
| 8. Optimización/pruebas | Parcial, validación local | 16 pruebas automatizadas, TypeScript, diff y build pasan. Quedan pruebas de varios navegadores/equipos, carga, instalación limpia y hosting. Vite advierte de chunks mayores de 500 kB. |
| 9. Entrega/documentación | Preparada, falta validación externa | README actualizado, migración manual guardada, informe y ZIP de overlay. No hay despliegue, persistencia de resultados ni conexión remota comprobada. |

## Configuración actual

Reglas centrales: preparación 35 000 ms, búsqueda 180 000 ms, simulación/snapshots 50 ms, máximo 8 jugadores, radio de captura 2,15, detección base 24, camuflaje 12 y semicono de visión 0,78 radianes. El rastreador sólo entrega dirección aproximada y banda NEAR/MID/FAR. Ver `src/games/hideAndSeek/config.ts`.

## Validaciones ejecutadas

- `npm run lint`: correcto.
- `npm run test:games`: 16 pruebas correctas.
- `git diff --check`: correcto.
- `npm run build`: correcto, genera distribución y service worker; warning de chunks >500 kB (index 814,92 kB y Three.js 584,27 kB sin comprimir).
- Se confirmó que los 46 colliders revisados no contienen los puntos de spawn.
- El build local dependió de un symlink a `workbox-window` ya presente transitivamente en `node_modules/.pnpm`; se agregó como dependencia directa y se actualizó `bun.lock`. Bun no estaba disponible para probar una restauración limpia desde lockfile.

No se ejecutó Supabase SQL, no se leyeron ni cambiaron datos/configuración reales, no se realizó prueba con dos clientes reales, no se comprobó el proveedor de hosting, y no hubo despliegue, commit ni push.

## Pendientes explícitos

1. Ejecutar prueba E2E autenticada con dos o más clientes, incluido WSS a través del proxy/hosting elegido.
2. Confirmar instalación limpia con Bun sobre un clon de la base, y resolver o reducir la advertencia de bundle si es necesario.
3. Decidir/implementar modo invitado autónomo, cosméticos reales, ajustes de audio y voz espacial; voz requiere diseño de privacidad, señalización y evaluación de NAT/relay.
4. Diseñar persistencia sólo cuando se autorice la migración 023 y el servidor pueda escribir resultados con credenciales de servidor.
5. Desplegar únicamente con autorización y después de confirmar que el hosting mantiene proceso Node, conexiones WebSocket, límites y coste.

## Restricciones que siguen vigentes

La migración `supabase/manual_migrations/202601010023_hide_and_seek_games.sql` es manual y **no se aplicó**. No moverla a migraciones automáticas. No ejecutar sobre Supabase, desplegar/publicar, ni hacer commit/push sin autorización adicional.