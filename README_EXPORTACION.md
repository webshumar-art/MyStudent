# Exportación MyStudent Games: Hide & Seek

Este ZIP es un **overlay de código** para MyStudent, no una aplicación autónoma ni un despliegue. Se preparó sobre el commit base `d471b36958e125ba51e3990ec66c7f35e0c7ae19` (`d471b36`).

1. Haz una copia de seguridad de tu checkout MyStudent y confirma que corresponde a esa base (o compara el diff antes de aplicar).
2. Inspecciona primero el archivo (`unzip -l mystudent-games-hide-seek.zip`) y extrae el contenido desde la raíz del repositorio MyStudent para conservar las rutas relativas. La extracción sobrescribe archivos de integración y añade el módulo, pruebas, plan y SQL manual.
3. Revisa `src/modules/games/hideAndSeek/README.md` y el diff resultante antes de ejecutar el proyecto. Instala dependencias según `bun.lock` y verifica con `npm run lint`, `npm run test:games` y `npm run build`.

No contiene `node_modules`, builds, `.env`, tokens, claves ni datos. La migración `supabase/manual_migrations/202601010023_hide_and_seek_games.sql` va sólo en carpeta manual: **no está aplicada** y no debe moverse a migraciones automáticas. No se hizo commit/push ni despliegue.

Para jugar se requiere el backend MyStudent/Node con WebSocket habilitado, sesión Supabase existente y perfil en `profiles`. Las salas son efímeras en memoria de un proceso. El ZIP no incorpora una autenticación de invitados standalone ni hosting; la partida multi-dispositivo no se validó.