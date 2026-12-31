const readline = require('readline');
const { EmbedBuilder } = require('discord.js');
const { crearPlantillaTest } = require('./utils/testPlantilla');
const { crearVetoTest } = require('./utils/testVeto');
const { limpiarTest } = require('./utils/limpiarTest');
const { limpiarRegistro } = require('./utils/limpiarRegistro');
const { limpiarMensajes, limpiarMensaje } = require('./utils/limpiarMensajes');
const { recuperarPlantillas } = require('./utils/recuperarPlantillas');
const { publicarConvocatoria } = require('./utils/crearOposicion');
const { cerrarVencidas, cerrarOposicionManual } = require('./utils/oposicionesSweep');
const { hacerRespaldo, restaurarRespaldo } = require('./utils/respaldoGitHub');
const { comprobarVersion } = require('./utils/autoUpdate');
const { createOposicion, getOposicion, loadDB: loadOposiciones } = require('./database/oposiciones');
const { getPlantilla, getPlantillasByUser, getPlantillasProcesadasPor, deletePlantilla, getAllPlantillas } = require('./database/plantillas');
const { getReclamacionesByInstructor, deleteReclamacion, getAllReclamaciones } = require('./database/reclamaciones');
const { getMiembro, setMiembro, deleteMiembro } = require('./database/miembros');
const { getVetoByUser, getTodosVetos } = require('./database/vetos');
const { evaluarRama, rolesRestaurables, restaurarMiembro, enviarTarjetaEvasion } = require('./utils/evasion');
const { barredVetos } = require('./utils/vetoSweep');
const { enviarLogsTest, CANAL_LOGS_TEST } = require('./utils/logsEnviar');
const { enviarMensajesTest } = require('./utils/mensajesEnviar');
const { fechaHoraMadrid } = require('./utils/tiempoMadrid');

const USA_COLOR = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const pintar = (codigo, texto) => USA_COLOR ? `\x1b[${codigo}m${texto}\x1b[0m` : String(texto);
const C = {
    cyan: (t) => pintar(36, t),
    green: (t) => pintar(32, t),
    yellow: (t) => pintar(33, t),
    red: (t) => pintar(31, t),
    dim: (t) => pintar(2, t),
    bold: (t) => pintar(1, t),
};
const ES_ID = (v) => /^\d{15,21}$/.test(String(v || ''));

const AYUDA = [
    ['PLANTILLAS', [
        ['plantillatest [id_usuario]', 'crea una plantilla de prueba en el canal de registro'],
        ['plantillas [id_usuario]', 'resumen de plantillas de un usuario (+ gestiones)'],
        ['reclamaciones [id_usuario]', 'reclamaciones de un instructor'],
        ['plantillaeliminar <id_plantilla>', 'borra una plantilla por su ID'],
        ['recuperarplantillas', 'recupera plantillas antiguas sin duplicar'],
    ]],
    ['LIMPIEZA', [
        ['limpiartest', 'borra todo lo de prueba (mensajes, plantillas, vetos)'],
        ['limpiarregistro <id_usuario>', 'borra todos los registros de un usuario'],
        ['limpiarmensajes <id_canal> <n>', 'borra los n últimos mensajes de un canal (1-500)'],
        ['limpiarmensaje <enlace|id>', 'borra un mensaje por enlace o ID'],
    ]],
    ['OPOSICIONES', [
        ['crearoposicion [--silencio] <código> [fecha] [hora]', 'crea y publica una convocatoria (con --silencio solo la guarda)'],
        ['cerraroposicion <código>', 'cierra esa oposición ahora mismo'],
        ['cerraroposiciones', 'cierra todas las vencidas (las que ya toca cerrar)'],
    ]],
    ['MENSAJES', [
        ['enviardm <id_usuario> <mensaje>', 'envía un MD a un usuario'],
    ]],
    ['RESPALDO', [
        ['respaldo', 'sube la BD al repo privado de GitHub ahora mismo'],
        ['restaurar', 'restaura la BD desde el último respaldo de GitHub'],
        ['version', 'comprueba ahora mismo si hay versión nueva del bot'],
    ]],
    ['TEST', [
        ['vetotest [id_usuario] [días]', 'veto de prueba en el canal de vetos'],
        ['testtramiteck <id_usuario>', 'envía tarjeta CK al canal de registro sin tocar nada'],
        ['logsenviar [id_canal]', 'envía un log de ejemplo de cada tipo'],
        ['mensajesenviar [id_canal] [filtro]', 'envía todos los mensajes y embeds del bot al canal de test'],
    ]],
    ['EVASIÓN', [
        ['evasiontest [id_usuario]', 'tarjeta 🧪 de evasión en #vetos (sin pings) + dry-run del árbol'],
        ['evasionsnapshot <id_usuario> [borrar]', 'guarda o borra el snapshot de roles y apodo'],
        ['evasionrestore <id_usuario>', 'restaura roles y apodo desde el snapshot (sin avisos)'],
        ['vetos', 'lista los vetos con su tiempo restante'],
        ['vetosweep', 'retira ahora los vetos ya caducados'],
    ]],
    ['CONSOLA', [
        ['estado', 'muestra el estado del bot y de la base de datos'],
        ['limpiar', 'limpia la pantalla'],
        ['ayuda [comando]', 'muestra esta ayuda o el detalle de un comando'],
    ]],
];

const COMANDOS_CONSOLA = [...new Set(
    AYUDA.flatMap(([, items]) => items.map(([cmd]) => cmd.split(' ')[0]))
)].sort();

const DETALLE_COMANDO = new Map();
for (const [categoria, items] of AYUDA) {
    for (const [uso, desc] of items) {
        DETALLE_COMANDO.set(uso.split(' ')[0], { categoria, uso, desc });
    }
}

function sugerirComandos(command) {
    if (!command) return [];
    const prefijo = command.slice(0, Math.min(3, command.length));
    let hits = COMANDOS_CONSOLA.filter(c => c.startsWith(prefijo));
    if (!hits.length && command.length >= 2) {
        hits = COMANDOS_CONSOLA.filter(c => c.startsWith(command.slice(0, 2)));
    }
    return hits.slice(0, 5);
}

function completarLinea(line) {
    const texto = String(line || '');
    const partes = texto.trimStart().split(/\s+/);
    if (partes.length <= 1) {
        const prefijo = (partes[0] || '').toLowerCase();
        const hits = COMANDOS_CONSOLA.filter(c => c.startsWith(prefijo));
        return [hits.length ? hits : COMANDOS_CONSOLA, prefijo];
    }
    if (partes[0].toLowerCase() === 'ayuda' && partes.length === 2) {
        const prefijo = (partes[1] || '').toLowerCase();
        const hits = COMANDOS_CONSOLA.filter(c => c.startsWith(prefijo));
        return [hits.length ? hits : COMANDOS_CONSOLA, prefijo];
    }
    return [[], texto];
}

function mostrarAyuda() {
    console.log('');
    for (const [categoria, items] of AYUDA) {
        console.log(`  ${C.cyan(C.bold(categoria))}`);
        for (const [cmd, desc] of items) {
            console.log(`    ${C.green(cmd.padEnd(48))} ${C.dim('->')} ${desc}`);
        }
        console.log('');
    }
    console.log(`  Escribe ${C.green('ayuda <comando>')} para ver el uso de uno concreto.`);
    console.log('');
}

function mostrarAyudaComando(comando) {
    const info = DETALLE_COMANDO.get(comando);
    if (!info) {
        const sugerencias = sugerirComandos(comando);
        const extra = sugerencias.length ? ` ¿Quisiste decir: ${sugerencias.join(', ')}?` : '';
        console.log(`[Consola] No existe el comando "${comando}".${extra}`);
        return;
    }
    console.log(`[Consola] ${C.green(info.uso)} ${C.dim(`(${info.categoria.toLowerCase()})`)}`);
    console.log(`  ${info.desc}`);
}

function mostrarBienvenida() {
    const categorias = AYUDA.map(([categoria]) => categoria.toLowerCase()).join(', ');
    console.log(`[Consola] ${C.bold('Bot CNP')} listo. Escribe ${C.green('ayuda')} para ver los comandos (${categorias}).`);
    console.log(`[Consola] Usa ${C.green('ayuda <comando>')} para ver el uso de uno concreto.`);
}

function initConsole(client) {
    const interactivo = Boolean(process.stdin.isTTY && process.stdout.isTTY);
    let cerrada = false;
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        terminal: interactivo,
        historySize: 200,
        completer: completarLinea,
    });
    mostrarBienvenida();

    let cola = Promise.resolve();
    const prompt = `${C.cyan('[Consola]')} > `;
    const mostrarPrompt = () => {
        if (!interactivo || cerrada) return;
        rl.setPrompt(prompt);
        rl.prompt();
    };
    rl.on('close', () => {
        const estabaAbierta = !cerrada;
        cerrada = true;
        if (interactivo && estabaAbierta) {
            console.log(`\n[Consola] Consola cerrada. El bot sigue en marcha.`);
        }
    });
    rl.on('line', (line) => {
        cola = cola
            .then(() => procesarLinea(client, line))
            .catch(e => console.error('[Consola] Error:', e && e.message ? e.message : e));
        cola.then(mostrarPrompt);
    });
    mostrarPrompt();
}

async function procesarLinea(client, line) {
    const parts = line.trim().split(/ +/).filter(Boolean);
    if (!parts.length) return;

    let [command, ...args] = parts;
    command = (command || '').toLowerCase();
    const arg = (args[0] || '').replace(/[^\d]/g, '');

    try {
        // ─── PLANTILLAS ───
        if (command === 'plantillatest') {
            if (args[0] && !ES_ID(args[0])) {
                console.log('[Consola] Uso: plantillatest [id_usuario]');
                return;
            }
            const userId = args[0] || process.env.duenio_delbot;
            if (!ES_ID(userId)) {
                console.log('[Consola] Uso: plantillatest [id_usuario] (o define duenio_delbot en .env)');
                return;
            }
            const plantillaId = await crearPlantillaTest(client, userId, userId, userId);
            console.log(`[Consola] OK: plantilla de prueba ${plantillaId} creada (usuario ${userId}).`);
        } else if (command === 'plantillas') {
            if (args[0] && !ES_ID(args[0])) {
                console.log('[Consola] Uso: plantillas [id_usuario]');
                return;
            }
            const userId = args[0] || process.env.duenio_delbot;
            if (!ES_ID(userId)) {
                console.log('[Consola] Uso: plantillas [id_usuario] (o define duenio_delbot en .env)');
                return;
            }
            const plantillas = getPlantillasByUser(userId);
            const gestionadas = getPlantillasProcesadasPor(userId);
            if (!plantillas.length && !gestionadas.length) {
                console.log(`[Consola] El usuario ${userId} no tiene plantillas registradas ni gestiones.`);
            } else {
                console.log(`[Consola] Plantillas de ${userId}: ${plantillas.length} total.`);
                for (const p of plantillas.slice(0, 10)) {
                    console.log(`  - ${p.id} | estado: ${p.estado} | creada: ${p.fechaCreacion}${p.test ? ' | TEST' : ''}`);
                }
                if (gestionadas.length) {
                    const porEstado = {};
                    for (const g of gestionadas) porEstado[g.estado] = (porEstado[g.estado] || 0) + 1;
                    const detalle = Object.entries(porEstado).map(([e, n]) => `${e}: ${n}`).join(', ');
                    console.log(`[Consola] Registro de gestiones: ${gestionadas.length} gestionadas (${detalle}).`);
                } else {
                    console.log(`[Consola] Registro de gestiones: ninguna.`);
                }
            }
        } else if (command === 'reclamaciones') {
            if (args[0] && !ES_ID(args[0])) {
                console.log('[Consola] Uso: reclamaciones [id_usuario]');
                return;
            }
            const userId = args[0] || process.env.duenio_delbot;
            if (!ES_ID(userId)) {
                console.log('[Consola] Uso: reclamaciones [id_usuario] (o define duenio_delbot en .env)');
                return;
            }
            const recs = getReclamacionesByInstructor(userId);
            if (!recs.length) {
                console.log(`[Consola] El instructor ${userId} no tiene reclamaciones.`);
            } else {
                console.log(`[Consola] Reclamaciones de ${userId}: ${recs.length} total.`);
                for (const r of recs.slice(0, 10)) {
                    console.log(`  - ${r.plantillaId} | estado: ${r.estado} | solicitante: ${r.userId} | reclamada: ${r.fechaReclamacion}`);
                }
            }
        } else if (command === 'plantillaeliminar') {
            const plantillaId = (args[0] || '').trim();
            if (!plantillaId) {
                console.log('[Consola] Uso: plantillaeliminar <id_plantilla>');
            } else {
                const p = getPlantilla(plantillaId);
                if (!p) {
                    console.log(`[Consola] No existe ninguna plantilla con ID "${plantillaId}".`);
                } else {
                    deletePlantilla(plantillaId);
                    const teniaReclamacion = deleteReclamacion(plantillaId);
                    console.log(`[Consola] OK: plantilla ${plantillaId} eliminada${teniaReclamacion ? ' y su reclamación borrada' : ''}.`);
                }
            }
        } else if (command === 'recuperarplantillas') {
            console.log('[Recuperar] Iniciando (puede tardar unos segundos)...');
            const r = await recuperarPlantillas(client);
            const estados = Object.entries(r.porEstado).map(([e, n]) => `${e}: ${n}`).join(', ');
            console.log(`[Recuperar] OK: ${r.total} plantilla(s) recuperadas (${r.antes} → ${r.despues}).`);
            if (r.total) console.log(`[Recuperar]   ${estados}`);
            else console.log('[Recuperar]   no había nada nuevo.');
            if (r.respaldo) console.log(`[Recuperar]   respaldo: src/database/backups/${r.respaldo}`);

        // ─── LIMPIEZA ───
        } else if (command === 'limpiartest') {
            const res = await limpiarTest(client);
            const partes = [];
            if (res.plantillas) partes.push(`${res.plantillas} plantilla(s)`);
            if (res.vetos) partes.push(`${res.vetos} veto(s)`);
            console.log(`[Consola] OK: ${res.mensajes} mensaje(s) borrados${partes.length ? ` y ${partes.join(' y ')} eliminados` : ''}.`);
        } else if (command === 'limpiarregistro') {
            const userId = arg;
            if (!/^\d{15,21}$/.test(userId)) {
                console.log('[Consola] Uso: limpiarregistro <id_usuario>');
            } else {
                const res = await limpiarRegistro(client, userId);
                console.log(`[Consola] OK: ${userId} — ${res.plantillas} plantilla(s), ${res.vetos} veto(s), ${res.mensajes} mensaje(s).`);
                if (!res.plantillas && !res.vetos && !res.mensajes) console.log('  (no había nada)');
            }
        } else if (command === 'limpiarmensajes') {
            const canalId = arg;
            const cantidad = Number(args[1]);
            if (!/^\d{15,21}$/.test(canalId) || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 500) {
                console.log('[Consola] Uso: limpiarmensajes <id_canal> <cantidad (1-500)>');
            } else {
                const res = await limpiarMensajes(client, canalId, cantidad);
                console.log(`[Consola] OK: ${res.borrados}/${res.solicitados} borrados${res.fallidos ? ` (${res.fallidos} fallidos)` : ''}.`);
            }
        } else if (command === 'limpiarmensaje') {
            if (!args.length) {
                console.log('[Consola] Uso: limpiarmensaje <enlace | id_canal id_mensaje | id_mensaje>');
            } else {
                const res = await limpiarMensaje(client, args);
                if (res.ok) {
                    console.log(`[Consola] OK: mensaje ${res.messageId} borrado del canal ${res.channelId}.`);
                } else {
                    console.log(`[Consola] No se pudo borrar: ${res.error}`);
                }
            }

        // ─── OPOSICIONES ───
        } else if (command === 'crearoposicion') {
            const silencio = args.some(a => a.toLowerCase() === '--silencio');
            const limpios = args.filter(a => a.toLowerCase() !== '--silencio');
            const codigo = (limpios[0] || '').toUpperCase().trim();
            const fecha = (limpios[1] || '').trim();
            const hora = (limpios[2] || '').trim();
            const duenio = process.env.duenio_delbot;
            const guildId = process.env.GUILD_ID || (client.guilds.cache.first() && client.guilds.cache.first().id) || null;
            if (!codigo || (!silencio && (!fecha || !hora))) {
                console.log('[Consola] Uso: crearoposicion [--silencio] <código> [fecha] [hora] (ej: crearoposicion OPS-1K8N 25/10/2026 18:00)');
            } else if (silencio) {
                if (getOposicion(codigo)) {
                    console.log(`[Consola] Ya existe una oposición con el código ${codigo}.`);
                } else {
                    createOposicion({
                        code: codigo,
                        guildId,
                        userId: duenio,
                        userTag: `<@${duenio}>`,
                        fecha: fecha || 'Por confirmar',
                        hora: hora || 'Por confirmar',
                        aceptadoPor: `<@${duenio}>`,
                        aceptadoPorTag: `Consola (<@${duenio}>)`,
                    });
                    console.log(`[Consola] OK: oposición ${codigo} creada en silencio (${fecha || 'Por confirmar'} ${hora || 'Por confirmar'}).`);
                }
            } else {
                const r = await publicarConvocatoria(client, {
                    code: codigo,
                    userId: duenio,
                    userTag: `<@${duenio}>`,
                    fecha,
                    hora,
                    aceptadoPor: `<@${duenio}>`,
                    aceptadoPorTag: `Consola (<@${duenio}>)`,
                    guildId,
                });
                if (r.ok) {
                    console.log(`[Consola] OK: convocatoria ${codigo} creada y publicada (${fecha} ${hora}).`);
                } else {
                    console.log(`[Consola] Error: ${r.error}`);
                }
            }
        } else if (command === 'cerraroposicion') {
            const codigo = (args[0] || '').toUpperCase().trim();
            if (!codigo) {
                console.log('[Consola] Uso: cerraroposicion <código> (ej: cerraroposicion OPS-1K8N)');
            } else {
                const r = await cerrarOposicionManual(client, codigo);
                if (r.error) console.log(`[Consola] ${r.error}`);
                else console.log(`[Consola] OK: ${codigo} cerrada → estado "${r.estado}".`);
            }
        } else if (command === 'cerraroposiciones') {
            const r = await cerrarVencidas(client);
            if (r.ocupado) console.log('[Consola] Hay un barrido en curso, vuelve a intentarlo en unos segundos.');
            else if (!r.cerradas.length) console.log('[Consola] OK: no había oposiciones vencidas (las activas siguen vigentes).');
            else console.log(`[Consola] OK: ${r.cerradas.length} oposición(es) vencida(s) cerrada(s): ${r.cerradas.join(', ')}.`);


        // ─── MENSAJES ───
        } else if (command === 'enviardm') {
            const id = arg;
            const mensaje = args.slice(1).join(' ').trim();
            if (!/^\d{15,21}$/.test(id) || !mensaje) {
                console.log('[Consola] Uso: enviardm <id_usuario> <mensaje> (ej: enviardm 991791054535802880 Hola, bienvenido)');
            } else {
                const user = await client.users.fetch(id);
                const emojiId = (process.env.emoji_oposiciones || '').match(/\d{15,21}/)?.[0];
                const iconURL = emojiId ? `https://cdn.discordapp.com/emojis/${emojiId}.png` : undefined;
                const embed = new EmbedBuilder()
                    .setAuthor(iconURL ? { name: 'COMUNICADO', iconURL } : { name: `${process.env.emoji_oposiciones || ''} COMUNICADO` })
                    .setDescription(mensaje);
                await user.send({ embeds: [embed] });
                console.log(`[Consola] OK: MD enviado a ${user.tag} (${id}).`);
            }

        // ─── RESPALDO ───
        } else if (command === 'respaldo') {
            const r = await hacerRespaldo(client, { forzar: true });
            if (r.ocupado) console.log('[Consola] Hay una subida en curso, vuelve a intentarlo en unos segundos.');
            else if (r.ok && r.sinCambios) console.log('[Consola] OK: sin cambios, no hacía falta subir nada.');
            else if (r.ok) console.log(`[Consola] OK: respaldo subido a GitHub — commit ${String(r.sha).slice(0, 7)}, ${r.bytes} bytes, ${r.archivos}`);
            else console.log(`[Consola] Error: ${r.error}`);
        } else if (command === 'restaurar') {
            const r = await restaurarRespaldo(client, { forzar: true });
            if (r.ok) console.log(`[Consola] OK: BD restaurada desde GitHub (${r.escritos} archivo(s)).`);
            else console.log(`[Consola] Error: ${r.motivo || r.error}`);
        } else if (command === 'version') {
            await comprobarVersion();

        // ─── TEST ───
        } else if (command === 'vetotest') {
            let userId = process.env.duenio_delbot;
            let dias = 1;
            let pos = 0;
            if (args[pos] && ES_ID(args[pos])) {
                userId = args[pos];
                pos++;
            }
            if (args[pos] !== undefined) {
                if (!/^\d{1,3}$/.test(args[pos])) {
                    console.log('[Consola] Uso: vetotest [id_usuario] [días]');
                    return;
                }
                dias = Number(args[pos]);
            }
            if (!ES_ID(userId) || dias < 1 || dias > 365) {
                console.log('[Consola] Uso: vetotest [id_usuario] [días]');
                return;
            }
            const vetoId = await crearVetoTest(client, userId, dias);
            console.log(`[Consola] OK: veto de prueba ${vetoId} enviado (usuario ${userId}, ${dias} día(s)).`);
        } else if (command === 'logsenviar') {
            if (args[0] && !ES_ID(args[0])) {
                console.log('[Consola] Uso: logsenviar [id_canal]');
                return;
            }
            const canalId = args[0] || CANAL_LOGS_TEST;
            if (!ES_ID(canalId)) {
                console.log('[Consola] Uso: logsenviar [id_canal]');
            } else {
                try {
                    const r = await enviarLogsTest(client, canalId);
                    console.log(`[Consola] OK: ${r.enviados}/${r.total} log(s) de prueba enviados al canal ${canalId}.`);
                    for (const f of r.fallidos) console.log(`  - falló: ${f}`);
                } catch (e) {
                    console.log(`[Consola] Error: ${e.message}`);
                }
            }
        } else if (command === 'mensajesenviar') {
            const primero = (args[0] || '').trim();
            const canalId = /^\d{15,21}$/.test(primero) ? primero : '';
            const filtro = (canalId ? args.slice(1) : args).join(' ').trim();
            console.log('[Consola] Enviando mensajes al canal de test (puede tardar unos minutos)...');
            try {
                const r = await enviarMensajesTest(client, { canalId: canalId || undefined, filtro: filtro || undefined });
                console.log(`[Consola] OK: ${r.enviados}/${r.total} mensaje(s) enviados al canal ${r.canal}.`);
                for (const f of r.fallidos) console.log(`  - ${f.id}: ${f.error}`);
            } catch (e) {
                console.log(`[Consola] Error: ${e.message}`);
            }
        } else if (command === 'testtramiteck') {
            const id = arg;
            if (!/^\d{15,21}$/.test(id)) {
                console.log('[Consola] Uso: testtramiteck <id_usuario>');
            } else {
                try {
                    const guild = client.guilds.cache.first();
                    const member = await guild.members.fetch(id);
                    const nick = member.nickname || member.user.username;
                    const nombreAnterior = nick.includes('|') ? nick.split('|').slice(1).join('|').trim() : nick;
                    const rolSinPlantilla = process.env.rol_sinplantilla;
                    const rolesToKeep = [rolSinPlantilla, guild.id].filter(Boolean);

                    const rolesQuitados = [];
                    for (const [roleId, role] of member.roles.cache) {
                        if (rolesToKeep.includes(roleId)) continue;
                        rolesQuitados.push(`${role.name} (\`${roleId}\`)`);
                    }

                    const now = new Date();
                    const time = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
                    const date = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;

                    const canalCK = await client.channels.fetch(process.env.canalregistro_ck);

                    const rolesTexto = rolesQuitados.length > 0
                        ? rolesQuitados.map(r => `<:${process.env.emoji_redtick}> ${r}`).join('\n')
                        : `<:${process.env.emoji_greytick}> Ninguno`;

                    const embed = new EmbedBuilder()
                        .setColor(0x2b2d31)
                        .setTitle('TRAMITACIÓN DE CHARACTER KILL')
                        .setDescription(`**Usuario:** <@${id}> (\`${id}\`), **Tramitado por:** Consola`)
                        .addFields(
                            { name: 'Antiguo', value: (nombreAnterior || '—').slice(0, 1024), inline: true },
                            { name: 'Nuevo', value: 'Nuevo Nombre', inline: true },
                            { name: 'Roles revocados', value: rolesTexto.slice(0, 1024), inline: false }
                        )
                        .setFooter({ text: `${date} a las ${time}` });

                    await canalCK.send({ embeds: [embed], allowedMentions: { parse: [] } });
                    console.log(`[Consola] OK: CK enviado al canal de registro para ${member.user.tag}.`);
                } catch (e) {
                    console.log(`[Consola] Error: ${e.message}`);
                }
            }

        // ─── EVASIÓN ───
        } else if (command === 'evasiontest') {
            const userId = args[0] || process.env.duenio_delbot;
            if ((args[0] && !ES_ID(args[0])) || !ES_ID(userId)) {
                console.log('[Consola] Uso: evasiontest [id_usuario]');
            } else {
                const guild = client.guilds.cache.first();
                const member = await guild.members.fetch(userId).catch(() => null);
                const snapshot = getMiembro(userId);
                const { rama, detalle } = evaluarRama(snapshot, {
                    rolAceptada: process.env.rolplantilla_aceptada,
                    rolDenegada2: process.env.rolplantilla_denegada2,
                });

                console.log(`[Consola] ── Dry-run de reentrada de ${userId}${member ? ` (${member.user.tag})` : ' (no está en el servidor)'} ──`);
                if (snapshot) {
                    const nombres = (snapshot.roles || []).map(id => {
                        const r = guild && guild.roles.cache.get(id);
                        return r ? `${r.name} (\`${id}\`)` : `\`${id}\` (ya no existe)`;
                    });
                    console.log(`  Snapshot: ${nombres.length} rol(es)${snapshot.nick ? `, apodo "${snapshot.nick}"` : ''} — guardado el ${snapshot.fechaSalida}`);
                    for (const n of nombres) console.log(`    - ${n}`);
                } else {
                    console.log('  Snapshot: ninguno (sin registro de salida).');
                }
                console.log(`  Rama que tomaría al reentrar: ${rama.toUpperCase()} — ${detalle}`);

                const entry = getVetoByUser(userId, { includeTest: true });
                if (entry) {
                    const [vetoId, v] = entry;
                    const restante = v.expiresAt ? Date.parse(v.expiresAt) - Date.now() : null;
                    const textoRestante = restante == null ? 'indefinido' : restante > 0 ? `${Math.round(restante / 360000) / 10} h` : 'ya caducado';
                    const muteRestante = v.muteHasta ? Date.parse(v.muteHasta) - Date.now() : null;
                    console.log(`  Veto activo: ${vetoId}${v.test ? ' | TEST' : ''} — restante: ${textoRestante}${muteRestante > 0 ? `, mute restante: ${Math.round(muteRestante / 360000) / 10} h` : ''}`);
                } else {
                    console.log('  Veto activo: ninguno.');
                }

                if (!member) {
                    console.log('  (no se envía la tarjeta: el usuario no está en el servidor)');
                } else {
                    const roles = rolesRestaurables(member);
                    await enviarTarjetaEvasion(client, { userId, nick: member.nickname, rolesRestaurados: roles.map(r => r.name), rolesTotales: roles.length, esTest: true });
                    console.log(`[Consola] OK: tarjeta 🧪 de evasión enviada a #vetos con ${roles.length} rol(es) — sin pings y registrada para limpiartest.`);
                }
            }
        } else if (command === 'evasionsnapshot') {
            const userId = arg;
            if (!/^\d{15,21}$/.test(userId)) {
                console.log('[Consola] Uso: evasionsnapshot <id_usuario> [borrar]');
            } else if ((args[1] || '').toLowerCase() === 'borrar') {
                const ok = deleteMiembro(userId);
                console.log(ok ? `[Consola] OK: snapshot de ${userId} eliminado.` : `[Consola] ${userId} no tenía snapshot.`);
            } else {
                const guild = client.guilds.cache.first();
                const member = await guild.members.fetch(userId).catch(() => null);
                if (!member) {
                    console.log(`[Consola] ${userId} no está en el servidor, no hay roles que guardar.`);
                } else {
                    const roles = rolesRestaurables(member);
                    setMiembro(userId, { nick: member.nickname || null, roles: roles.map(r => r.id) });
                    console.log(`[Consola] OK: snapshot de ${userId} guardado — ${roles.length} rol(es)${member.nickname ? `, apodo "${member.nickname}"` : ''}.`);
                    for (const r of roles) console.log(`    - ${r.name} (\`${r.id}\`)`);
                }
            }
        } else if (command === 'evasionrestore') {
            const userId = arg;
            if (!/^\d{15,21}$/.test(userId)) {
                console.log('[Consola] Uso: evasionrestore <id_usuario>');
            } else {
                const snapshot = getMiembro(userId);
                if (!snapshot) {
                    console.log(`[Consola] ${userId} no tiene snapshot guardado (usa evasionsnapshot para crearlo).`);
                } else {
                    const guild = client.guilds.cache.first();
                    const member = await guild.members.fetch(userId).catch(() => null);
                    if (!member) {
                        console.log(`[Consola] ${userId} no está en el servidor, no se puede restaurar.`);
                    } else {
                        const r = await restaurarMiembro(member, snapshot);
                        console.log(`[Consola] OK: ${r.restaurados.length} rol(es) restaurado(s)${r.restaurados.length ? ` — ${r.restaurados.join(', ')}` : ''}${r.nickRestaurado ? ' + apodo' : ''}.`);
                    }
                }
            }
        } else if (command === 'vetos') {
            const vetos = getTodosVetos();
            if (!vetos.length) {
                console.log('[Consola] No hay vetos registrados.');
            } else {
                const ahora = Date.now();
                const lista = vetos.slice(-30);
                console.log(`[Consola] Vetos: ${vetos.length} total, mostrando los últimos ${lista.length}.`);
                for (const v of lista) {
                    let estado = v.estado;
                    if ((estado === 'activo' || estado === 'confirmado') && v.expiresAt && Date.parse(v.expiresAt) <= ahora) {
                        estado = 'caducado (pendiente de barrer)';
                    }
                    let tiempo = 'indefinido';
                    if (v.expiresAt) {
                        const diff = Date.parse(v.expiresAt) - ahora;
                        tiempo = diff > 0 ? `restan ${Math.round(diff / 360000) / 10} h` : `caducó hace ${Math.round(-diff / 360000) / 10} h`;
                    }
                    const mute = v.muteHasta && Date.parse(v.muteHasta) > ahora ? `, mute: ${Math.round((Date.parse(v.muteHasta) - ahora) / 360000) / 10} h` : '';
                    console.log(`  - ${v.id} | user ${v.userId} | ${estado}${v.test ? ' | TEST' : ''} | ${tiempo}${mute} | ${v.motivo}`);
                }
            }
        } else if (command === 'vetosweep') {
            const r = await barredVetos(client);
            if (r.ocupado) {
                console.log('[Consola] Hay un barrido de vetos en curso, vuelve a intentarlo en unos segundos.');
            } else if (!r.retirados.length) {
                console.log('[Consola] OK: no había vetos caducados.');
            } else {
                console.log(`[Consola] OK: ${r.retirados.length} veto(s) caducado(s) retirado(s):`);
                for (const x of r.retirados) {
                    const detalle = x.test ? 'TEST (solo marcado)'
                        : x.detalles && x.detalles.length ? `retirado: ${x.detalles.join(' y ')}`
                        : 'no está en el servidor: se le retirará al volver';
                    console.log(`  - ${x.vetoId} | user ${x.userId} | ${detalle}`);
                }
            }

        } else if (command === 'estado') {
            const guild = client.guilds.cache.first();
            const ping = client.ws.ping;
            let plantillas = 0, reclamaciones = 0, vetos = 0, oposiciones = 0;
            try { plantillas = getAllPlantillas().length; } catch {}
            try { reclamaciones = getAllReclamaciones().length; } catch {}
            try { vetos = getTodosVetos().length; } catch {}
            try { oposiciones = Object.keys(loadOposiciones() || {}).length; } catch {}
            console.log('[Consola] Estado del bot:');
            console.log(`  - Usuario: ${client.user ? client.user.tag : '?'} | ping: ${ping} ms`);
            console.log(`  - Servidor: ${guild ? `${guild.name} (${guild.id})` : 'sin servidor'}`);
            console.log(`  - BD: ${plantillas} plantilla(s), ${reclamaciones} reclamación(es), ${vetos} veto(s), ${oposiciones} oposición(es)`);
            const { fecha, hora } = fechaHoraMadrid();
            console.log(`  - Hora Madrid: ${fecha} ${hora}`);

        // ─── AYUDA ───
        } else if (command === 'ayuda') {
            if (args[0]) mostrarAyudaComando(args[0].toLowerCase());
            else mostrarAyuda();
        } else if (command === 'limpiar') {
            try { console.clear(); } catch {}
            if (process.stdout.isTTY) {
                process.stdout.write('\x1b[2J\x1b[3J\x1b[H');
                mostrarBienvenida();
            }
        } else {
            const sugerencias = sugerirComandos(command);
            const extra = sugerencias.length ? ` ¿Quisiste decir: ${sugerencias.join(', ')}?` : '';
            console.log(`[Consola] Comando desconocido: "${command}".${extra} Escribe "ayuda".`);
        }
    } catch (e) {
        console.error(`[Consola] ${C.red('Error:')} ${e.message}`);
    }
}

module.exports = { initConsole, procesarLinea, completarLinea, mostrarAyuda, mostrarAyudaComando, COMANDOS_CONSOLA };
