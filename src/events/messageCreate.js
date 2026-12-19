const { Events, EmbedBuilder, MessageFlagsBitField } = require('discord.js');
const { logAction } = require('../utils/actionLog');
const { buildPlantillasCard, buildVertotalCard, esInstructor } = require('../utils/plantillasCard');
const { track } = require('../utils/plantillasLive');
const { programarBorrado } = require('../utils/tempMsg');

async function handlePlantillas(message, args) {
    try { await message.delete(); } catch {}

    if (!(await esInstructor(message))) return;

    const sub = (args[0] || '').toLowerCase();
    const usage = '**Uso:** `!plantillas ver` (tu registro) · `!plantillas ver @usuario` · `!plantillas vertotal` — vertotal muestra las estadísticas globales.';

    if (sub === 'vertotal') {
        const { container, stats } = buildVertotalCard();
        const sent = await message.channel.send({ components: [container], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        programarBorrado(sent);
        logAction(message, {
            tipo: 'comando',
            estado: 'ok',
            nombre: '!plantillas vertotal',
            extra: `total: ${stats.total} · aceptadas: ${stats.counts.aceptada} · denegadas: ${stats.counts.denegada} · pendientes: ${stats.counts.pendiente}`,
        });
        return;
    }

    if (sub !== 'ver') {
        logAction(message, { tipo: 'comando', estado: 'warning', nombre: '!plantillas', motivo: 'subcomando no válido' });
        return message.channel.send(usage);
    }

    const mention = message.mentions.users.first();
    const rawId = (args[1] || '').trim();
    if (!mention && rawId && !/^\d{15,21}$/.test(rawId)) {
        logAction(message, { tipo: 'comando', estado: 'warning', nombre: '!plantillas ver', motivo: `no se pudo reconocer al usuario "${rawId}"` });
        return message.channel.send(`No pude reconocer a **${rawId}**. Mencionalo con \`@usuario\` o usa su ID de Discord.\n${usage}`);
    }
    const target = mention || (rawId ? { id: rawId } : { id: message.author.id });

    const { container, plantillas, counts, actividad } = buildPlantillasCard(target.id, { instructor: true });

    if (!plantillas.length && !actividad) {
        logAction(message, { tipo: 'comando', estado: 'warning', nombre: '!plantillas ver', motivo: `el usuario ${target.id} no tiene plantillas registradas` });
    }

    await message.channel.send({ components: [container], flags: MessageFlagsBitField.Flags.IsComponentsV2 })
        .then(sent => {
            track(message.client, sent, () => ({ components: [buildPlantillasCard(target.id, { instructor: true }).container] }));
            programarBorrado(sent);
        });

    if (plantillas.length || actividad) {
        const partes = [];
        if (plantillas.length && counts) partes.push(`aceptadas: ${counts.aceptada}, denegadas: ${counts.denegada}, pendientes: ${counts.pendiente}`);
        if (actividad) partes.push(`gestionadas: ${actividad}`);
        logAction(message, {
            tipo: 'comando',
            estado: 'ok',
            nombre: '!plantillas ver',
            extra: `sobre <@${target.id}> — ${partes.join(' · ')}`,
        });
    }
}

function buildComandosEmbed() {
    return new EmbedBuilder()
        .setTitle('Comandos')
        .setColor(0x81c784)
        .addFields(
            { name: '!cambiarapodo @usuario <apodo>', value: 'Cambia el apodo de alguien.', inline: false },
            { name: '!plantillas ver [@usuario]', value: 'Mira tus plantillas o las de la persona que menciones.', inline: false },
            { name: '!plantillas vertotal', value: 'Números totales de plantillas. Solo instructores.', inline: false },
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
                return handlePlantillas(message, raw.slice(1));
            }
        }

        if (!message.content.startsWith('!')) return;

        const args = message.content.slice(1).trim().split(/ +/);
        const command = args.shift().toLowerCase();

        // Además del dueño, estos IDs pueden usar !cambiarapodo.
        const CAMBIARAPODO_IDS = [process.env.duenio_delbot, '1196137231426015334'].filter(Boolean);
        if (message.author.id !== process.env.duenio_delbot) {
            if (!(command === 'cambiarapodo' && CAMBIARAPODO_IDS.includes(message.author.id))) return;
        }

        if (command === 'cambiarapodo') {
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
            if (!newNick) {
                logAction(message, {
                    tipo: 'comando',
                    estado: 'warning',
                    nombre: '!cambiarapodo',
                    motivo: 'no se especificó el nuevo apodo',
                    objetivoId: member.id,
                });
                try { await message.delete(); } catch {}
                return;
            }
            const oldNick = member.nickname || member.user.username;
            let errorCambio = null;
            try { await member.setNickname(newNick); } catch (e) { errorCambio = e; }
            try { await message.delete(); } catch {}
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
        }

        if (command === 'comandos') {
            try {
                await message.author.send({ embeds: [buildComandosEmbed()] });
            } catch {}
            try { await message.delete(); } catch {}
            logAction(message, { tipo: 'comando', estado: 'ok', nombre: '!comandos' });
        }
    },
};
