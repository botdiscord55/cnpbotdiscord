const { Events, EmbedBuilder, PermissionsBitField } = require('discord.js');
const { logAction } = require('../utils/actionLog');
const { esInstructor } = require('../utils/plantillasCard');
const { programarBorrado } = require('../utils/tempMsg');
const { esDuenio, tienePermisoRol } = require('../utils/permisos');

// Cola invisible de cambios de apodo: respeta un cooldown entre cambios y
// reintenta si Discord limita las peticiones, sin avisar por el canal.
const CAMBIARAPODO_COOLDOWN_MS = 10 * 1000;
const colasApodo = new Map();

function esperar(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function esperaRateLimit(error) {
    const raw = error && error.rawError;
    const segundos = raw && (raw.retry_after ?? raw.retryAfter);
    if (Number.isFinite(segundos) && segundos > 0) return Math.ceil(segundos * 1000);
    if (error && Number.isFinite(error.retryAfter) && error.retryAfter > 0) {
        return error.retryAfter > 1000 ? Math.ceil(error.retryAfter) : Math.ceil(error.retryAfter * 1000);
    }
    return 0;
}

function encolarCambioApodo(guildId, tarea) {
    const key = guildId || 'global';
    if (!colasApodo.has(key)) colasApodo.set(key, { tareas: [], procesando: false, ultimo: 0 });
    const cola = colasApodo.get(key);
    cola.tareas.push(tarea);
    if (cola.procesando) return;

    cola.procesando = true;
    (async () => {
        try {
            while (cola.tareas.length) {
                const restante = cola.ultimo + CAMBIARAPODO_COOLDOWN_MS - Date.now();
                if (restante > 0) await esperar(restante);
                const siguiente = cola.tareas.shift();
                try { await siguiente(); } catch {}
                cola.ultimo = Date.now();
            }
        } finally {
            cola.procesando = false;
        }
    })();
}

async function handlePlantillas(message) {
    if (!(await esInstructor(message))) return;

    try { await message.delete(); } catch {}

    const sent = await message.channel.send({
        content: '**Registro de plantillas:** usa el comando `/plantilla ver`:\n' +
            '• `/plantilla ver usuario:@usuario` → plantillas de esa persona\n' +
            '• `/plantilla ver todo:Todo` → estadísticas globales\n' +
            'También puedes buscar en el canal con **Ctrl + F** por el **ID de reconocimiento**:\n' +
            '`ACE-XXXXXX` → aceptadas · `DEN-XXXXXX` → denegadas\n' +
            'Aparece en la tarjeta de la plantilla y en el aviso del canal de resultados.',
        allowedMentions: { parse: [] },
    });
    programarBorrado(sent);
    logAction(message, {
        tipo: 'comando',
        estado: 'ok',
        nombre: '!plantillas',
        extra: 'aviso de búsqueda por ID de reconocimiento',
    });
}

function buildComandosEmbed() {
    return new EmbedBuilder()
        .setTitle('Comandos')
        .setColor(0x81c784)
        .addFields(
            { name: '!cambiarapodo @usuario <apodo>', value: 'Cambia el apodo de alguien.', inline: false },
            { name: '/plantilla ver usuario:@usuario', value: 'Mira las plantillas de esa persona. Solo instructores.', inline: false },
            { name: '/plantilla ver todo:Todo', value: 'Mira las estadísticas globales de plantillas. Solo instructores.', inline: false },
            { name: 'Buscar plantillas con Ctrl + F', value: 'Usa `ACE-XXXXXX` para aceptadas o `DEN-XXXXXX` para denegadas (ID de reconocimiento en cada tarjeta y aviso de resultados).', inline: false },
            { name: '!comandos', value: 'Te manda esta lista por privado.', inline: false }
        );
}

module.exports = {
    name: Events.MessageCreate,
    async execute(message) {
        if (message.author.bot) return;

        if (message.content.startsWith('!')) {
            const raw = message.content.slice(1).trim().split(/ +/);
            if ((raw[0] || '').toLowerCase() === 'plantillas') {
                return handlePlantillas(message);
            }
        }

        if (!message.content.startsWith('!')) return;

        const args = message.content.slice(1).trim().split(/ +/);
        const command = args.shift().toLowerCase();

        // Además del dueño, los superiores/instructores pueden usar !cambiarapodo.
        if (!esDuenio(message)) {
            if (command !== 'cambiarapodo') return;
            const permitido = (await tienePermisoRol(message, 'rolsuperioresacademia'))
                || (await tienePermisoRol(message, 'rolinstructores'));
            if (!permitido) return;
        }

        if (command === 'cambiarapodo') {
            const botMember = message.guild.members.me;
            if (!botMember || !botMember.permissions.has(PermissionsBitField.Flags.ManageNicknames)) {
                logAction(message, {
                    tipo: 'comando',
                    estado: 'error',
                    nombre: '!cambiarapodo',
                    motivo: 'el bot no tiene permiso para gestionar apodos',
                });
                return;
            }
            const target = message.mentions.members.first();
            let member = target;
            if (!member && args[0]) {
                try { member = await message.guild.members.fetch(args[0]); } catch {}
            }
            if (!member) {
                logAction(message, {
                    tipo: 'comando',
                    estado: 'warning',
                    nombre: '!cambiarapodo',
                    motivo: 'no se encontró el usuario',
                    nota: args[0] ? `Usuario buscado: \`${args[0]}\`.` : '',
                });
                try { await message.delete(); } catch {}
                return;
            }
            const nuevosArgs = target
                ? args.slice(1).filter(a => !/^<@!?\d+>$/.test(a))
                : args.slice(1);
            const newNick = nuevosArgs.join(' ');
            if (!newNick || newNick.length > 32) {
                logAction(message, {
                    tipo: 'comando',
                    estado: 'warning',
                    nombre: '!cambiarapodo',
                    motivo: !newNick ? 'no se especificó el nuevo apodo' : 'el nuevo apodo supera los 32 caracteres',
                    objetivoId: member.id,
                });
                try { await message.delete(); } catch {}
                return;
            }
            const oldNick = member.nickname || member.user.username;
            try { await message.delete(); } catch {}

            encolarCambioApodo(message.guildId, async () => {
                let errorCambio = null;
                try {
                    await member.setNickname(newNick);
                } catch (e) {
                    const espera = esperaRateLimit(e);
                    if (espera > 0 && espera <= 15 * 60 * 1000) {
                        await esperar(espera);
                        try { await member.setNickname(newNick); } catch (e2) { errorCambio = e2; }
                    } else {
                        errorCambio = e;
                    }
                }

                if (errorCambio) {
                    logAction(message, {
                        tipo: 'comando',
                        estado: 'warning',
                        nombre: '!cambiarapodo',
                        motivo: `no se pudo cambiar el apodo (${errorCambio.message})`,
                        objetivoId: member.id,
                        campos: [
                            { name: 'Anterior', value: oldNick || '(ninguno)' },
                            { name: 'Nuevo', value: newNick },
                        ],
                    });
                    return;
                }
                logAction(message, {
                    tipo: 'comando',
                    estado: 'ok',
                    nombre: '!cambiarapodo',
                    objetivoId: member.id,
                    campos: [
                        { name: 'Anterior', value: oldNick || '(ninguno)' },
                        { name: 'Nuevo', value: newNick },
                    ],
                });
            });
        }

        if (command === 'comandos') {
            try {
                await message.author.send({ embeds: [buildComandosEmbed()], allowedMentions: { parse: [] } });
            } catch {}
            try { await message.delete(); } catch {}
            logAction(message, { tipo: 'comando', estado: 'ok', nombre: '!comandos' });
        }
    },
};
