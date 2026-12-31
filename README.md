# Bot CNP — Cuerpo Nacional de Policía

Bot de Discord (Node.js + discord.js v14) para gestionar la academia de rol del **Cuerpo Nacional de Policía**: plantillas de acceso, vetos académicos, convocatorias de oposiciones, resultados, CK y registros de auditoría.

> [!NOTE]
> Este README solo documenta **nombres** de variables de entorno. No contiene tokens, IDs reales, contraseñas ni datos personales. El archivo `.env` y las bases de datos JSON están en `.gitignore`.

---

## Funcionalidades

### Plantillas de acceso
- Formulario `/enviar plantilla` con datos OOC y respuestas de PG, MG, BD y VDM.
- Evaluación automática de las respuestas mediante IA (`AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`) con alternativa local si la IA no está disponible.
- Publicación de la solicitud en el canal de registro con botones para **Reclamar** o **Retirar**.
- Flujo de revisión por instructores: aceptar, denegar con motivo o cancelar la reclamación.
- Aplicación automática de roles y apodo:
  - Aceptada: `PA | Nombre`, rol de plantilla aceptada y retirada de roles de denegada/sin plantilla.
  - Denegada: `PR 1/2 | Nombre` o `PR 2/2 | Nombre` según la escala e intentos.
- Detección de menores de 14 años: denegación automática y veto por edad OOC insuficiente.
- Historial de resoluciones por ID de reconocimiento (`ACE-XXXXXX` / `DEN-XXXXXX`) en el canal de registros.

### Vetos académicos
- `/veto academico` para aplicar un veto con motivo y duración (`7d`, `2h`, `30m`, `1w`, `1y` o indefinido).
- Tarjeta de confirmación con botones de autorizar, denegar o cancelar.
- Retirada manual por código, por motivo o desde el panel de veto.
- Retirada unificada de todos los roles de veto configurados (`rolveto_academico` y `vetoedadooc_insuficiente`), del mute y aviso al usuario.
- Caducidad automática de vetos (`vetoSweep`) y reimposición al reentrar al servidor.
- Detección de evasión de CK: restaura roles/apodo y publica una tarjeta con menú de duración del veto (o botón **No vetar**).
- Registro de todos los vetos y revocaciones en el canal de registros.

### Oposiciones y convocatorias
- `/oposicion solicitar`: pide una convocatoria (fecha y hora).
- Botones para que superiores acepten o denieguen la solicitud.
- Publicación de la convocatoria con imagen, menciones a roles implicados y reacciones de confirmación de asistencia.
- `/oposicion estado [código]` *(deshabilitado temporalmente en el registro de comandos; el código se conserva en `src/commands/estado.js` y se reactiva con `ESTADO_HABILITADO = true` en `src/commands/oposicion.js`)*: panel efímero de gestión (si no se pasa código, coge la convocatoria activa). Muestra estado, encargado, instructores asistentes y ausentes, opositores con su asistencia manual, resultado, nota y archivos. Incluye:
  - Selector «Poner nota o asistencia a un opositor»: abre un modal con asistencia (Asistió / No asistió / Sin marcar), resultado, nota en décimas, observaciones y hasta 5 archivos (PDF u otros; se bloquean comprimidos como .zip/.rar/.7z y ejecutables/scripts; máx. 15 MB cada uno).
  - Selector «Ver ficha»: tarjeta efímera con información, asistencia, nota y archivos descargables.
  - Botones «A cargo», «Instructores» (añadir asistentes, quitarlos, marcar y desmarcar no asistentes; solo candidatos con rol no añadidos), «Añadir opositor», «Ver archivos», «Descargar Excel» (hoja de cálculo .csv con asistentes, notas y archivos, disponible en cualquier estado) e iniciar/finalizar/cancelar/desactivar unirse/reenviar registro.
  - Todo se puede editar en cualquier momento (también con la convocatoria finalizada) sin tener que cerrarla; la asistencia es 100 % manual. Iniciar y finalizar responden al instante y dejan la lectura de reacciones/registro/limpieza en segundo plano.
- `/oposicion agregar`: agrega un opositor a la convocatoria en curso.
- `/oposicion resultado`: registra aprobado o suspendido (hasta 2/2), actualiza roles y lo refleja en la convocatoria en curso; lleva el control de suspendidas.
- Al finalizar (manual o automáticamente) se envía al canal de registros un resumen con el Excel (.csv) y los archivos adjuntos.
- `/oposicion ver`: listado paginado de oposiciones activas (solo superiores).
- `/oposicion eliminar`: elimina una oposición registrada (solo superiores).
- Cierre automático de convocatorias vencidas (`oposicionesSweep`).

### CK, roles y administración
- `/tramitar ck`: tramita el Character Kill de un usuario y actualiza roles/apodo.
- `/otorgar rol` y `/revocar rol`: gestionan roles de plantilla u oposición configurados.
- `!cambiarapodo @usuario <apodo>`: cambio de apodo por superiores/instructores.
- `!comandos`: envía por MD la lista de comandos disponibles.
- Logs de auditoría de comandos, acciones y errores en el canal de logs.
- Archivo mensual, respaldo/restauración opcional en un repositorio privado de GitHub y comprobación de actualizaciones.

---

## Comandos de barra

| Comando | Uso | Permisos |
|---|---|---|
| `/enviar plantilla` | Rellena y envía la plantilla de ingreso | Usuario sin plantilla aceptada, en el canal configurado |
| `/oposicion solicitar` | Solicita una convocatoria | Usuarios |
| `/oposicion estado` | Panel de gestión de una oposición (por código o la activa). Deshabilitado temporalmente | Solicitante, instructores o superiores |
| `/oposicion agregar` | Agrega un opositor a la convocatoria en curso | Solicitante, instructores o superiores |
| `/oposicion resultado` | Apunta aprobado/suspendido | Superiores |
| `/oposicion ver` | Lista oposiciones activas | Superiores |
| `/oposicion eliminar` | Borra una oposición | Superiores |
| `/veto academico` | Aplica un veto académico | Superiores |
| `/otorgar rol` | Concede un rol de plantilla/oposición | Superiores |
| `/revocar rol` | Retira un rol de plantilla/oposición | Superiores |
| `/tramitar ck` | Tramita el CK de un usuario | Superiores |

### Comandos por prefijo (`!`)
- `!cambiarapodo @usuario <apodo>`
- `!comandos`

---

## Componentes interactivos

- **Botones:** reclamar y retirar plantilla; autorizar/denegar/cancelar/retirar vetos; no vetar evasión; aceptar/denegar solicitudes de oposición; iniciar/finalizar/cancelar convocatoria; descargar lista; activar/desactivar inscripciones; unirse a convocatoria; paginación de oposiciones.
- **Menús de selección:** decisión sobre plantilla reclamada, duración del veto por evasión.
- **Modales:** motivo de denegación, confirmación de retirada, retiro de veto con código/motivo, revocación con nuevo veto, duración personalizada de veto y cancelación de oposición con motivo.
- **Sugerencia de oposición:** modal para proponer cambios o incidencias sobre una convocatoria.

---

## Permisos y seguridad

- Comprobaciones de permisos **fail-closed**: si el rol necesario no está configurado en el servidor, la acción se deniega.
- El dueño del bot (`duenio_delbot`) y la cuenta opcional `userid_noafc` tienen acceso administrativo.
- Los roles se resuelven por servidor (`envGuild`): el `.env` define el servidor de pruebas y `GUILD_PRINCIPAL`/`PRINCIPAL` los equivalentes del servidor principal.
- Las menciones están limitadas con `allowedMentions` para evitar pings masivos accidentales.
- Los canales y miembros se consultan con manejo de errores para no dejar acciones a medias.
- Las operaciones de varias escrituras comprueban la consistencia de roles/contadores antes de confirmar.
- Los datos JSON se guardan de forma atómica, con copia `.bak` y aislamiento de archivos corruptos.

---

## Requisitos

- Node.js 18 o superior (probado con Node.js 24).
- Un bot de Discord con los intents:
  - `Guilds`
  - `GuildMessages`
  - `MessageContent`
  - `GuildMembers`
  - `GuildMessageReactions`
- Permisos recomendados en el servidor: Gestionar roles, Gestionar apodos, Moderar miembros (timeout), Enviar mensajes, Insertar enlaces, Adjuntar archivos y Leer historial de mensajes.

---

## Instalación y arranque

```bash
npm install
node src/index.js             # inicia el bot y sincroniza los comandos de barra
```

También puedes usar `npm start` (ejecuta `index.js` en la raíz, que carga `src/index.js`) o el script `Iniciar Bot CNP.bat` de Windows.

> Al arrancar, el bot sincroniza automáticamente los comandos de barra en `GUILD_ID` y `/veto` en `GUILD_PRINCIPAL` sin borrar los demás comandos del servidor principal (y retira `/plantilla` si quedaba). `node src/deploy-commands.js` sigue disponible para forzar el despliegue y limpiar los comandos globales. Requiere `DISCORD_TOKEN`, `CLIENT_ID` y `GUILD_ID`.

---

## Variables de entorno

Crea un archivo `.env` en la raíz con las variables que necesites. Los valores entre `<>` son marcadores de posición.

### Núcleo
| Variable | Descripción |
|---|---|
| `DISCORD_TOKEN` | Token del bot |
| `CLIENT_ID` | ID de la aplicación del bot |
| `GUILD_ID` | ID del servidor donde se despliegan los comandos y donde opera el bot |
| `duenio_delbot` | ID del usuario propietario/administrador |
| `userid_noafc` | ID opcional de una cuenta con permisos administrativos |
| `GUILD_PRINCIPAL` | ID opcional del servidor principal (por defecto, el definido en `src/utils/servidores.js`) |
| `DISCORD_RELAY` | URL del relay de Discord. Vacío o `none` desactiva el relay |
| `DISCORD_RELAY_KEY` | Clave del relay; obligatoria si `DISCORD_RELAY` está activo |
| `DISCORD_PROXY` / `HTTPS_PROXY` / `HTTP_PROXY` | Proxy opcional para la conexión con Discord |

### IA
| Variable | Descripción |
|---|---|
| `AI_API_KEY` | Clave de la API de evaluación de plantillas (opcional) |
| `AI_BASE_URL` | URL base compatible con OpenAI (por defecto `https://api.groq.com/openai/v1`) |
| `AI_MODEL` | Modelo a usar (por defecto `llama-3.3-70b-versatile`) |

### Logs y emojis
| Variable | Descripción |
|---|---|
| `canallogs` | Canal de logs de auditoría |
| `canal_logs_test` | Canal opcional para las pruebas de logs (`logsenviar`) |
| `emoji_greentick`, `emoji_redtick`, `emoji_greytick`, `emoji_yellowtick` | Emojis de estado (`nombre:id`) |
| `emoji_oposiciones`, `emoji_libreta`, `emoji_ciudadano`, `emoji_editar`, `emoji_reclamar` | Emojis decorativos |
| `emoji_flecha_izq`, `emoji_flecha_med`, `emoji_flecha_der` | Emojis de navegación |
| `emoji_cnp2` | Emoji opcional del escudo CNP |

### Canales
| Variable | Descripción |
|---|---|
| `canalenviar_plantillaenviar` | Canal donde se usa `/enviar plantilla` |
| `canalregistro_plantillaenviar` | Canal de registro de plantillas |
| `canalresultados_plantillasenviadas` | Canal de resultados de plantillas |
| `canalresultado_oposiciones` | Canal de resultados de oposiciones |
| `canalregistro_oposiciones` | Canal de registros finales de oposiciones (por defecto `1360906841017680063`) |
| `canalmaterial_estudio` | Canal de material de estudio |
| `canaloposiciones` | Canal de oposiciones |
| `canaloposicion_pendiente` | Canal de convocatorias pendientes |
| `canalregistro_ck` | Canal de registro de CK |
| `canalsolicitud_oposicion` | Canal de solicitudes de oposición |
| `canalregistros_vetos` | Canal de registros de vetos |
| `webhook_oposiciones` | Webhook opcional de oposiciones |

### Roles
Los roles que admiten varias escalas pueden indicarse separados por comas.

| Variable | Descripción |
|---|---|
| `rolplantilla_denegada1` / `rolplantilla_denegada2` | Roles de plantilla denegada 1/2 y 2/2 |
| `rolplantilla_aceptada` | Rol de plantilla aceptada |
| `rol_sinplantilla` | Rol de usuario sin plantilla |
| `rolagente_cnp` | Rol de Agente CNP |
| `rol_suspendida1` / `rol_suspendida2` | Roles de oposición suspendida |
| `rolen_oposiciones` | Rol de opositor |
| `rolinstructores` | Rol de instructores |
| `rolaceptar_plantillas` | Rol que puede aceptar/denegar plantillas |
| `rolsuperioresacademia` | Rol de superiores de la academia |
| `rolaceptar_oposiciones` | Rol que puede aceptar solicitudes de oposición |
| `rolveto_academico` | Rol de veto académico |
| `vetoedadooc_insuficiente` | Rol de veto por edad OOC insuficiente |

### Respaldo y actualización (opcional)
| Variable | Descripción |
|---|---|
| `GITHUB_TOKEN` | Token con acceso al repositorio de datos/actualizaciones |
| `GITHUB_DATAREPO` | Repositorio privado para respaldar la base de datos |
| `GITHUB_CODEREPO` | Repositorio del código para comprobar actualizaciones |

---

## Estructura del proyecto

```text
Bot CNP/
├─ index.js                 # Entrada para paneles que ejecutan index.js
├─ src/
│  ├─ index.js              # Cliente Discord, carga de comandos/componentes/eventos
│  ├─ deploy-commands.js    # Registro de comandos de barra
│  ├─ proxy.js              # Relay/proxy opcional de conexión
│  ├─ console.js            # Consola interactiva de administración
│  ├─ commands/             # Comandos de barra y subcomandos
│  ├─ buttons/              # Manejadores de botones
│  ├─ selects/              # Manejadores de menús
│  ├─ modals/               # Manejadores de modales
│  ├─ events/               # interactionCreate, messageCreate, ready, etc.
│  ├─ database/             # JSON, backups y acceso a datos
│  └─ utils/                # Permisos, servidores, tarjetas, evaluación, respaldo...
├─ package.json
└─ README.md
```

### Bases de datos y respaldo
- Datos en `src/database/*.json`: `plantillas.json`, `vetos.json`, `oposiciones.json`, `reclamaciones.json`, `suspendidas.json`, `miembros.json` y `testmsgs.json`.
- `jsonStore.js` escribe de forma atómica, guarda un `.bak` antes de cada guardado y aparta archivos corruptos con el sufijo `.corrupto-<fecha>`.
- Copias locales en `src/database/backups/` y respaldo opcional en GitHub mediante los comandos de consola `respaldo` y `restaurar`.
- `archivarMensual` archiva los registros más antiguos una vez al mes.

### Tareas programadas
- `vetoSweep`: cada 10 minutos (primera revisión al minuto) caduca vetos y retira roles/mute.
- `oposicionesSweep`: cada 30 minutos (primera revisión al minuto) cierra convocatorias vencidas.
- `archivarMensual`, respaldo y comprobación de versión: tareas periódicas al estar listo el cliente.

---

## Consola interactiva

Escribe `ayuda` en la consola del bot para ver todos los comandos y `ayuda <comando>` para ver el uso de uno concreto. Con la consola interactiva (TTY) el tabulador autocompleta los nombres y `limpiar` borra la pantalla. No hay alias: cada comando tiene un único nombre.

- **Plantillas:** `plantillatest`, `plantillas`, `reclamaciones`, `plantillaeliminar`, `recuperarplantillas`.
- **Limpieza:** `limpiartest`, `limpiarregistro`, `limpiarmensajes`, `limpiarmensaje`.
- **Mensajes:** `enviardm`.
- **Oposiciones:** `crearoposicion [--silencio] <código> [fecha] [hora]` (con `--silencio` solo la guarda, sin publicar nada), `cerraroposicion`, `cerraroposiciones`.
- **Vetos y evasión:** `vetotest`, `vetos`, `vetosweep`, `evasiontest`, `evasionsnapshot`, `evasionrestore`.
- **CK y pruebas:** `testtramiteck`, `logsenviar`, `mensajesenviar`.
- **Mantenimiento:** `respaldo`, `restaurar`, `version`, `estado`, `limpiar`, `ayuda`.

---

## Notas de operación

- No subas `.env`, `node_modules/`, las bases JSON, backups ni logs a GitHub.
- Si un rol o canal no está configurado, las acciones protegidas se deniegan en lugar de abrirse a todos.
- Los vetos nuevos guardan el servidor de origen para que su caducidad y avisos se apliquen en el servidor correcto.
- Antes de desplegar cambios en producción, ejecuta `node --check` sobre los archivos modificados o arranca el bot en el servidor de pruebas.
