const {
    SlashCommandBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlagsBitField,
} = require('discord.js');
const { logAction } = require('../utils/actionLog');
const { esInstructor, buildRegistrosCard, buildVertotalCard } = require('../utils/plantillasCard');

function tarjeta(texto, color) {
    return new ContainerBuilder()
        .setAccentColor(color)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(texto));
}

function respuesta(interaction, texto, color) {
    return interaction.editReply({
        components: [tarjeta(texto, color)],
        flags: MessageFlagsBitField.Flags.IsComponentsV2,
        allowedMentions: { parse: [] },
    });
}

function recortar(texto, max) {
    const s = String(texto || '');
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function nombreVisible(member) {
    if (!member) return '';
    const user = member.user || {};
    const base = member.nickname || user.globalName || user.username || '';
    return base || user.username || member.id || '';
}

async function resolverUsuario(interaction, texto) {
    const limpio = String(texto || '').trim();
    if (!limpio) return null;

    const mencion = limpio.match(/^<@!?(\d{15,21})>$/);
    if (mencion) return mencion[1];
    if (/^\d{15,21}$/.test(limpio)) return limpio;

    const q = limpio.replace(/^@/, '').trim();
    if (!q || !interaction.guild) return null;
    const guild = interaction.guild;

    const cache = guild.members && guild.members.cache;
    if (cache && typeof cache.values === 'function') {
        const ql = q.toLowerCase();
        const enCache = [...cache.values()].find(m => {
            if (!m || !m.user || m.user.bot) return false;
            const user = m.user;
            return [user.username, user.globalName, m.nickname]
                .filter(Boolean)
                .some(n => String(n).toLowerCase().includes(ql));
        });
        if (enCache) return enCache.id;
    }

    if (guild.members && typeof guild.members.search === 'function') {
        try {
            const res = await guild.members.search({ query: q, limit: 1 });
            const primero = res && typeof res.first === 'function'
                ? res.first()
                : res && typeof res.values === 'function'
                    ? [...res.values()][0]
                    : null;
            if (primero) return primero.id;
        } catch {}
    }
    return null;
}

async function opcionesAutocomplete(interaction) {
    let q = '';
    try { q = String(interaction.options.getFocused() || '').trim(); } catch {}
    const ql = q.toLowerCase();
    const opciones = [];

    if (!ql || 'todo'.startsWith(ql)) {
        opciones.push({ name: 'Todo · estadísticas globales', value: 'todo' });
    }

    const guild = interaction.guild;
    if (guild && ql !== 'todo') {
        const porId = new Map();
        const añadir = (m) => {
            if (!m || !m.user || m.user.bot || porId.has(m.id)) return;
            porId.set(m.id, m);
        };

        const cache = guild.members && guild.members.cache;
        if (cache && typeof cache.values === 'function') {
            const qSinArroba = q.replace(/^@/, '').toLowerCase();
            for (const m of cache.values()) {
                const user = m && m.user;
                const nombres = [user && user.username, user && user.globalName, m && m.nickname]
                    .filter(Boolean)
                    .map(n => String(n).toLowerCase());
                if (!qSinArroba || nombres.some(n => n.includes(qSinArroba))) añadir(m);
                if (porId.size >= 25) break;
            }
        }

        if (q && porId.size < 25 && guild.members && typeof guild.members.search === 'function') {
            try {
                const res = await guild.members.search({ query: q.replace(/^@/, ''), limit: 25 });
                if (res && typeof res.values === 'function') {
                    for (const m of res.values()) añadir(m);
                }
            } catch {}
        }

        for (const m of porId.values()) {
            const user = m.user || {};
            const visible = nombreVisible(m);
            const handle = user.username && user.username !== visible ? ` (@${user.username})` : '';
            opciones.push({ name: recortar(`${visible}${handle}`, 100), value: m.id });
            if (opciones.length >= 25) break;
        }
    }

    return opciones.slice(0, 25);
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('plantilla')
        .setDescription('Consulta las plantillas de una persona o el total')
        .addSubcommand(sub =>
            sub.setName('ver')
                .setDescription('Mira las plantillas de un usuario o todas (solo instructores)')
                .addStringOption(opt =>
                    opt.setName('objetivo')
                        .setDescription('Elige un usuario o "todo" (escribe para buscar)')
                        .setRequired(true)
                        .setAutocomplete(true))),
    async autocomplete(interaction) {
        try {
            const opciones = await opcionesAutocomplete(interaction);
            await interaction.respond(opciones);
        } catch {
            await interaction.respond([]).catch(() => {});
        }
    },
    execute: async (interaction) => {
        await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });

        if (!(await esInstructor(interaction))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/plantilla ver', motivo: 'no tienes permiso' });
            return respuesta(interaction, `> <:${process.env.emoji_redtick}> Solo los **instructores** pueden usar este comando.`, 0xed4245);
        }

        const objetivoRaw = interaction.options.getString('objetivo')
            || interaction.options.getString('todo')
            || (interaction.options.getUser('usuario') ? interaction.options.getUser('usuario').id : '')
            || '';
        const objetivo = String(objetivoRaw).trim();

        if (!objetivo) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/plantilla ver', motivo: 'sin objetivo' });
            return respuesta(interaction, `> <:${process.env.emoji_redtick}> Obligatorio: elige un usuario o \`todo\`.`, 0xed4245);
        }

        if (/^todo$/i.test(objetivo)) {
            const { container } = buildVertotalCard();
            return interaction.editReply({
                components: [container],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });
        }

        const userId = await resolverUsuario(interaction, objetivo);
        if (!userId) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/plantilla ver', motivo: 'usuario no encontrado' });
            return respuesta(interaction, `> <:${process.env.emoji_redtick}> No encontré a ese usuario. Elige una persona del autocompletado o escribe \`todo\`.`, 0xed4245);
        }

        const { container } = buildRegistrosCard(userId, 'total', 0);
        return interaction.editReply({
            components: [container],
            flags: MessageFlagsBitField.Flags.IsComponentsV2,
            allowedMentions: { parse: [] },
        });
    },
};
