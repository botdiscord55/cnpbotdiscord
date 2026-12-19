const {
    SlashCommandSubcommandBuilder,
    EmbedBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlagsBitField,
} = require('discord.js');
const { getOposicion, deleteOposicion } = require('../database/oposiciones');
const { logAction } = require('../utils/actionLog');
const { envGuild, guildDeOposicion } = require('../utils/servidores');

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

module.exports = {
    subcommand: 'eliminar',
    data: new SlashCommandSubcommandBuilder()
        .setName('eliminar')
        .setDescription('Borra una oposición ya registrada (solo superiores)')
        .addStringOption(opt =>
            opt.setName('codigo')
                .setDescription('Código de la oposición, tipo OPS-1234')
                .setRequired(true)),

    async execute(interaction) {
        const code = interaction.options.getString('codigo').toUpperCase().trim();

        if (!(await esSuperior(interaction))) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion eliminar', motivo: 'no tienes permiso' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No tienes permiso para eliminar oposiciones.`)
                );
            return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2, ephemeral: true });
        }

        const oposicion = getOposicion(code);
        if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion eliminar', motivo: 'código de oposición no encontrado' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se encontró ninguna oposición con el código \`${code}\`.`)
                );
            return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2, ephemeral: true });
        }

        if (oposicion.estado === 'en_curso') {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion eliminar', motivo: 'la oposición está en curso' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> La oposición \`${code}\` está en curso. Finalízala o cancélala antes de eliminarla.`)
                );
            return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2, ephemeral: true });
        }

        if (oposicion.msgUnirseId) {
            try {
                const canal = await interaction.client.channels.fetch(envGuild(interaction, 'canaloposicion_pendiente'));
                const msg = await canal.messages.fetch(oposicion.msgUnirseId);
                await msg.delete();
            } catch {}
        }

        deleteOposicion(code);

        logAction(interaction, {
            tipo: 'comando',
            estado: 'ok',
            nombre: '/oposicion eliminar',
            extra: `${code} · ${ESTADO_LABELS[oposicion.estado] || oposicion.estado} · ${oposicion.fecha} ${oposicion.hora}`,
        });

        const embed = new EmbedBuilder()
            .setColor(0x81c784)
            .setDescription(
                `> <:${process.env.emoji_greentick}> La convocatoria con código \`${code}\` y fecha \`${oposicion.fecha} - ${oposicion.hora}\` ha sido eliminada con éxito.`
            );

        await interaction.reply({ embeds: [embed], ephemeral: true });
    },
};
