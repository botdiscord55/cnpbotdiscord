const {
    SlashCommandSubcommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlagsBitField,
} = require('discord.js');
const { loadDB } = require('../database/oposiciones');
const { logAction } = require('../utils/actionLog');
const { limpiarHistorial } = require('../utils/oposicionesSweep');
const { envGuild, guildDeOposicion } = require('../utils/servidores');

const POR_PAGINA = 5;

function tickEmoji(key) {
    const raw = process.env[key];
    if (!raw) return '\u26AA';
    return raw.startsWith('<') ? raw : `<:${raw}>`;
}

function emojiLibreta() {
    const raw = process.env.emoji_libreta;
    if (!raw) return '\u{1F4D2}';
    return raw.startsWith('<') ? raw : `<:${raw}>`;
}

async function esSuperior(interaction) {
    if (interaction.user.id === process.env.userid_noafc || interaction.user.id === process.env.duenio_delbot) return true;
    const roleId = envGuild(interaction, 'rolsuperioresacademia');
    if (!roleId) return true;
    const member = interaction.member || await interaction.guild.members.fetch(interaction.user.id);
    return !!(member && member.roles.cache.has(roleId));
}

const ESTADO_LABELS = {
    pendiente: 'Pendiente',
    en_curso: 'En curso',
    finalizada: 'Finalizada',
    cancelada: 'Cancelada',
};

const ESTADO_EMOJI = {
    pendiente: 'emoji_yellowtick',
    en_curso: 'emoji_greentick',
    finalizada: 'emoji_greytick',
    cancelada: 'emoji_redtick',
};

function oposicionesOrdenadas(guildId) {
    const db = loadDB();
    return Object.values(db)
        .filter(o => o && o.code && guildDeOposicion(o) === guildId && (o.estado === 'pendiente' || o.estado === 'en_curso'))
        .sort((a, b) => new Date(b.fechaCreacion || 0) - new Date(a.fechaCreacion || 0));
}

function buildVerCard(userId, pageRaw, guildId) {
    try { limpiarHistorial(); } catch {}
    const oposiciones = oposicionesOrdenadas(guildId);
    const pages = Math.max(1, Math.ceil(oposiciones.length / POR_PAGINA));
    const page = Math.min(Math.max(0, Number(pageRaw) || 0), pages - 1);
    const visibles = oposiciones.slice(page * POR_PAGINA, (page + 1) * POR_PAGINA);

    const lineas = visibles.map(o => {
        const emoji = tickEmoji(ESTADO_EMOJI[o.estado] || 'emoji_greytick');
        const label = ESTADO_LABELS[o.estado] || o.estado;
        return `> ${emoji} \`${o.code}\` — **${label}**\n> -# ${o.fecha}, ${o.hora} — <@${o.userId}>`;
    });

    const embed = new EmbedBuilder()
        .setColor(0xfee75c)
        .setTitle(`${emojiLibreta()} OPOSICIONES`)
        .setDescription(
            lineas.length ? lineas.join('\n\n') : `> ${tickEmoji('emoji_greytick')} No hay oposiciones registradas.`
        );

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`opos_pag_${userId}_${page - 1}`)
            .setEmoji(process.env.emoji_flecha_izq)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(page <= 0),
        new ButtonBuilder()
            .setCustomId(`opos_pag_${userId}_${page}`)
            .setLabel(`${page + 1}/${pages}`)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(true),
        new ButtonBuilder()
            .setCustomId(`opos_pag_${userId}_${page + 1}`)
            .setEmoji(process.env.emoji_flecha_der)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(page >= pages - 1),
    );

    return { embed, row, page, pages };
}

module.exports = {
    subcommand: 'ver',
    data: new SlashCommandSubcommandBuilder()
        .setName('ver')
        .setDescription('Mira todas las oposiciones apuntadas (solo superiores)'),
    buildVerCard,

    async execute(interaction) {
        if (!(await esSuperior(interaction))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion ver', motivo: 'no tienes permiso' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para ver las oposiciones.`)
                );
            return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2, ephemeral: true });
        }

        const { embed, row } = buildVerCard(interaction.user.id, 0, interaction.guildId);
        await interaction.reply({ embeds: [embed], components: [row], ephemeral: true });
    },
};
