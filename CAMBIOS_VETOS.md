# Propuesta de cambios — Vetos por gravedad y embeds

> [!NOTE]
> Documento de revisión. **No se han modificado todavía los embeds ni los textos de los vetos**; este archivo recoge el inventario actual y los cambios propuestos de texto y color para que se aprueben antes de aplicarlos.

---

## 1. Habilitación en el servidor principal

El servidor indicado (Escuela Nacional de Policía — EB/EJ) ya está configurado como `GUILD_PRINCIPAL` en `src/utils/servidores.js`. El bot ya tiene allí:

- El comando `/veto` registrado.
- El canal de registros de vetos mapeado (`canalregistros_vetos`).
- Los roles de veto mapeados (`rolveto_academico`, `vetoedadooc_insuficiente`, `rolsuperioresacademia`).
- Permisos para gestionar roles y moderar miembros.

Para que los despliegues futuros no dejen el servidor principal sin actualizar, `src/deploy-commands.js` ahora sincroniza también `/veto` en `GUILD_PRINCIPAL` sin borrar los demás comandos que ya existan allí. Se verificó que `/veto` conserva las opciones `usuario`, `motivo` y `duracion`.

---

## 2. Regla de gravedad

| Gravedad | Color propuesto | Cuándo se aplica | Etiqueta visible |
|---|---|---|---|
| **Roja** | `#ED4245` (`0xed4245`) | Edad OOC insuficiente (menor de 14 años) y evasión de CK 2/2 | `🔴 Roja` |
| **Verde** | `#57F287` (`0x57f287`) | Vetos académicos normales de `/veto academico` y sus pruebas | `🟢 Verde` |

- El color `#FEE75C` (amarillo) queda solo para avisos, decisiones pendientes y vetos antiguos sin código.
- El color `#81C784` (verde de confirmación) se mantiene para mensajes de acción correcta y resoluciones.
- El color `#2B2D31` se mantiene para cancelaciones.

### Texto común de gravedad

Se añadirá una línea justo después de **Usuario** en las tarjetas de veto activo:

```text
> **Gravedad:** 🔴 Roja — edad OOC insuficiente
> **Gravedad:** 🔴 Roja — evasión de CK 2/2
> **Gravedad:** 🟢 Verde — veto académico normal
```

### Títulos propuestos

- `VETO ACADÉMICO [ROJO] — {id}`
- `VETO ACADÉMICO [VERDE] — {id}`
- `VETO CONFIRMADO [ROJO] — {id}`
- `VETO CONFIRMADO [VERDE] — {id}`
- `VETO ACADÉMICO [ROJO]` / `VETO ACADÉMICO [VERDE]` (DM)
- `EVASIÓN DETECTADA — VETO ROJO`
- `VETO ACADÉMICO [ROJO] — EVASIÓN` (DM de evasión)
- Los mensajes de prueba llevan el prefijo `🧪 TEST · ` delante del título.

### Cómo se sabrá la gravedad

- Se guardará un campo `gravedad` (`rojo` o `verde`) en los vetos nuevos de `vetos.json`.
- Los vetos nuevos de edad OOC insuficiente y de evasión se crearán con `gravedad: 'rojo'`.
- Los vetos de `/veto academico` se crearán con `gravedad: 'verde'`, salvo que el motivo escrito sea claramente de edad OOC insuficiente o evasión, que se clasificará como rojo.
- Los vetos antiguos sin `gravedad` se clasificarán al vuelo según su motivo; no hace falta migrar el JSON a mano.
- La lógica irá en un helper nuevo `src/utils/vetoGravedad.js` para no repetir colores y textos en cada archivo.

---

## 3. Inventario de embeds y cambios propuestos

### 3.1 Tarjeta de veto pendiente (`/veto academico`)

**Archivo:** `src/commands/veto.js` · **Destino:** canal de registros de vetos

**Ahora:** embed amarillo `#FEE75C`, título `VETO ACADÉMICO — {id}`, descripción con Usuario, Duración, Motivo y Aplicado por. Botones `Autorizar` y `Denegar`.

**Propuesta:**

- Color: `#57F287` si es verde; `#ED4245` si es rojo.
- Título: `VETO ACADÉMICO [VERDE] — {id}` o `VETO ACADÉMICO [ROJO] — {id}`.
- Descripción:

```text
> **Usuario:** <@usuario>
> **Gravedad:** 🟢 Verde — veto académico normal
> **Duración:** 7 días
> **Motivo:** {motivo}
> **Aplicado por:** <@staff>
```

- Botones: se mantienen `Autorizar` y `Denegar` con sus estilos actuales.

**Aviso de veto ya activo:** el embed amarillo que pregunta si se retira el veto actual se mantiene en `#FEE75C`, pero el texto indicará la gravedad del veto existente:

```text
> 🟡 <@usuario> ya tiene un veto activo [ROJO/VERDE] (ID: `{id}`).
> -# ¿Deseas retirar el veto actual y aplicar uno nuevo?
```

### 3.2 DM al usuario vetado

**Archivo:** `src/commands/veto.js` · **Destino:** MD del usuario

**Ahora:** embed amarillo `#FEE75C`, título `VETO ACADÉMICO`, texto “Has sido vetado de la academia…”, Duración, Motivo y Fecha.

**Propuesta:**

- Color: el de la gravedad.
- Título: `VETO ACADÉMICO [VERDE]` o `VETO ACADÉMICO [ROJO]`.
- Descripción:

```text
Has sido vetado de la academia del **Cuerpo Nacional de Policía de Andalucía:RP**
> **Gravedad:** 🔴 Roja — edad OOC insuficiente
> **Duración:** Indefinido
> **Motivo:** {motivo}
> **Fecha:** <t:fecha:F>
```

### 3.3 Tarjeta de veto confirmado (tras autorizar)

**Archivo:** `src/buttons/veto.js` (`maintainVeto`)

**Ahora:** embed verde `#81C784` siempre, título `VETO CONFIRMADO — {id}`, descripción con Usuario, Duración restante, Motivo, Confirmado por y Fecha; footer con el código de retirada. Botón `Quitar veto`.

**Propuesta:**

- Color: el de la gravedad del veto (rojo o verde).
- Título: `VETO CONFIRMADO [ROJO] — {id}` o `VETO CONFIRMADO [VERDE] — {id}`.
- Añadir la línea de gravedad después de Usuario.
- Mantener el footer `🔑 Código de retirada: {código}` y el botón `Quitar veto`.

### 3.4 Veto tras retirar el anterior y aplicar uno nuevo

**Archivo:** `src/modals/toggle_veto_revoke.js`

**Ahora:** embed amarillo `#FEE75C`, título `VETO ACADÉMICO — {id}`; DM amarillo `VETO ACADÉMICO`.

**Propuesta:** misma tarjeta y mismo DM que en 3.1 y 3.2 (color y título según gravedad, línea de gravedad). La confirmación efímera para el staff se mantiene en verde `#81C784`, añadiendo `[ROJO/VERDE]` al texto del veto retirado/aplicado.

### 3.5 Tarjeta inicial de evasión

**Archivo:** `src/utils/evasion.js` (`tarjetaEvasion`) · **Destino:** canal de registros de vetos

**Ahora:** embed rojo `#ED4245`, título `Evasión detectada`, descripción “ha abandonado y entrado al servidor evadiendo el rol…”, menú `Elige la duración del veto`, botón `No vetar`.

**Propuesta:**

- Color: `#ED4245` (ya es rojo; se mantiene).
- Título: `EVASIÓN DETECTADA — VETO ROJO` (en prueba: `🧪 TEST · EVASIÓN DETECTADA — VETO ROJO`).
- Añadir al inicio de la descripción:

```text
> **Gravedad:** 🔴 Roja — evasión de CK 2/2
```

- Placeholder del menú: `Elige la duración del veto rojo`.
- Botón `No vetar` sin cambios.

### 3.6 Confirmación y DM del veto por evasión

**Archivo:** `src/utils/evasion.js` (`aplicarVetoMenu`)

**Ahora:** confirmación en `#FEE75C` (prueba) o `#81C784` (normal), título `(🧪 TEST — )VETO CONFIRMADO — {id}`; DM en contenedor rojo con título `VETO ACADÉMICO POR EVASIÓN`.

**Propuesta:**

- Confirmación: color `#ED4245` siempre (también en prueba; el prefijo `🧪 TEST · ` indica que es prueba).
- Título: `VETO CONFIRMADO [ROJO] — {id}`.
- Añadir línea `> **Gravedad:** 🔴 Roja — evasión de CK 2/2`.
- DM: título `VETO ACADÉMICO [ROJO] — EVASIÓN` y línea de gravedad; mantener el aviso de mute y rol de veto.

### 3.7 Aviso de veto vigente reimpuesto al reentrar

**Archivo:** `src/utils/evasion.js` (`avisarVetoVigente`)

**Ahora:** contenedor amarillo `#FEE75C`, título `VETO VIGENTE REIMPUESTO — {id}`, Usuario, Motivo y Reimpuesto al reentrar.

**Propuesta:**

- Color: el de la gravedad del veto (rojo o verde).
- Título: `VETO VIGENTE REIMPUESTO [ROJO/VERDE] — {id}`.
- Añadir `> **Gravedad:** …` después de Usuario.

### 3.8 Solicitud de ingreso denegada por edad OOC insuficiente

**Archivo:** `src/commands/enviar.js` · **Destino:** canal de registro de plantillas

**Ahora:** embed rojo `#ED4245`, título `SOLICITUD DE INGRESO - ACADEMIA DE POLICÍA`; último campo indica “Solicitud Denegada automáticamente - Menor de 14 años…”; botones `Autorizar veto` y `Denegar veto`; respuesta efímera roja explicando el veto.

**Propuesta:**

- Color: `#ED4245` (se mantiene).
- Título: `SOLICITUD DE INGRESO — DENEGADA (VETO ROJO)`.
- Último campo:

```text
*<:redtick> Solicitud denegada automáticamente por menor de 14 años. Se aplica **veto rojo** por **edad OOC insuficiente** (ID: `{id}`). Revisar situación.*
```

- Etiquetas de botones: `Autorizar veto rojo` y `Denegar veto rojo` (mismos `customId`).
- Respuesta efímera:

```text
> <:redtick> Menor de 14 años: plantilla rechazada y **veto rojo** aplicado por **edad OOC insuficiente**. Será revisado por superiores y podrá revocarse si se trata de un error.
```

### 3.9 Denegación de un veto

**Archivo:** `src/buttons/veto.js` (`rechazar_plantilla_`)

**Ahora:** embed rojo para el veto denegado y contenedor verde de confirmación; en plantillas denegadas se edita la tarjeta con footer rojo.

**Propuesta:** mantener rojo para el estado “denegado” y verde para la confirmación, añadiendo la gravedad en el texto:

- `El veto [ROJO/VERDE] de <@usuario> ha sido denegado por **nick**.`
- `Has denegado el veto [ROJO/VERDE] de <@usuario>.`
- En la tarjeta de plantilla: `El veto rojo de <@usuario> ha sido denegado por **nick**. El motivo era: **edad OOC insuficiente**.`

### 3.10 Resoluciones: revocado, caducado y finalizado

**Archivos:** `src/utils/vetoComun.js`, `src/utils/vetoSweep.js`, `src/modals/quitar_veto.js`

**Decisión propuesta:** estas tarjetas representan el estado “resuelto”, no la gravedad, así que mantienen el verde `#81C784` (y el amarillo `#FEE75C` solo para el aviso de veto antiguo retirado sin código). La gravedad se conserva en el texto para no perder información.

- Log de revocación (`vetoComun.js`):

```text
## <:greentick> VETO REVOCADO [ROJO/VERDE]
El veto de <@usuario> ha sido revocado por **nick**.
**Gravedad:** 🔴 Roja — edad OOC insuficiente
**Motivo del veto:** {motivo}
```

- Log de caducidad (`vetoSweep.js`):

```text
## <:greentick> VETO CADUCADO [ROJO/VERDE] — `{id}`
> **Usuario:** <@usuario>
> **Gravedad:** 🔴 Roja — evasión de CK 2/2
> **Motivo:** {motivo}
> **Retirado automáticamente:** tiempo cumplido
> **Fin:** <t:fecha:F>
```

- Tarjeta final al retirar el veto (`quitar_veto.js`, `editarMensajeOriginal`):
  - Título `VETO FINALIZADO [ROJO/VERDE]`.
  - Añadir `> **Gravedad:** …` debajo de Usuario.
  - Mantener `#81C784` para retirada normal y `#FEE75C` para el caso antiguo sin código.
- Los MD de “VETO RETIRADO” se mantienen en verde `#81C784` y sin cambios de texto, salvo que se quiera añadir también la gravedad.

### 3.11 Vetos de prueba

**Archivos:** `src/utils/testVeto.js` y `src/utils/evasion.js`

**Ahora:** el veto de prueba normal es amarillo `#FEE75C` y no lleva prefijo de prueba en el título; la evasión de prueba ya es roja.

**Propuesta:**

- Veto normal de prueba: color `#57F287`, título `🧪 TEST · VETO ACADÉMICO [VERDE] — {id}` y línea de gravedad verde.
- Evasión de prueba: color `#ED4245`, título `🧪 TEST · EVASIÓN DETECTADA — VETO ROJO` y línea de gravedad roja.
- Se mantienen el registro en `testmsgs` y la ausencia de pings.

### 3.12 Tarjetas que no cambian

- Errores de permisos, duración inválida, veto/plantilla inexistente, código incorrecto: siguen en rojo `#ED4245` con el emoji de error.
- Confirmaciones de acciones correctas (veto aplicado, código correcto, etc.): siguen en verde `#81C784`.
- Cancelaciones: siguen en `#2B2D31`.
- Botón `No vetar` de evasión (`SIN VETO`): sin cambios.
- Logs de auditoría (`src/utils/actionLog.js`): sin cambios; no son tarjetas de veto.

---

## 4. Archivos que se tocarían al aplicar la propuesta

- `src/utils/vetoGravedad.js` (nuevo): colores, etiquetas y detección de gravedad.
- `src/database/vetos.js`: guardar `gravedad` al crear un veto.
- `src/commands/veto.js`
- `src/commands/enviar.js`
- `src/buttons/veto.js`
- `src/modals/toggle_veto_revoke.js`
- `src/modals/quitar_veto.js`
- `src/utils/evasion.js`
- `src/utils/vetoComun.js`
- `src/utils/vetoSweep.js`
- `src/utils/testVeto.js`

No se tocarían permisos, asignación de roles, duración de vetos ni la estructura existente de `vetos.json` más allá de añadir el campo opcional `gravedad`.

---

## 5. Puntos a confirmar antes de aplicarlo

1. ¿Te vale el verde `#57F287` o prefieres el verde que ya usa el bot (`#81C784`)?
2. ¿Las tarjetas de veto resuelto (revocado/caducado/finalizado) se quedan en verde de estado como propongo, o prefieres que también usen el color de la gravedad?
3. ¿Los botones de edad OOC deben decir `Autorizar veto rojo` / `Denegar veto rojo` o los dejamos como `Autorizar veto` / `Denegar veto`?
4. ¿Añadimos también la línea de gravedad a los MD de “VETO RETIRADO” o los dejamos tal cual?
