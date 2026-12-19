const {
    SlashCommandSubcommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
} = require('discord.js');
const { logAction } = require('../utils/actionLog');
const { normalizarFecha, normalizarHora } = require('../utils/fechaHora');
const { envGuild, guildDeOposicion } = require('../utils/servidores');

const EMOJI_CNP2 = process.env.emoji_cnp2 || 'cuerponacionaldepolicia2:1513664086804664491';

module.exports = {
    subcommand: 'solicitar',
    data: new SlashCommandSubcommandBuilder()
        .setName('solicitar')
        .setDescription('Pide una convocatoria de oposición')
        .addStringOption(opt =>
            opt.setName('fecha')
                .setDescription('Día de la oposición (dd/mm/aa)')
                .setRequired(true))
        .addStringOption(opt =>
            opt.setName('hora')
                .setDescription('A qué hora es (00:00)')
                .setRequired(true)),
    execute: async (interaction) => {
        const fechaRaw = interaction.options.getString('fecha');
        const horaRaw = interaction.options.getString('hora');
        console.log('[SOLICITAR] fecha:', fechaRaw, '| hora:', horaRaw);

        await interaction.deferReply({ ephemeral: true });

        const fecha = normalizarFecha(fechaRaw);
        const hora = normalizarHora(horaRaw);

        if (!fecha || !hora) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion solicitar', motivo: 'fecha u hora no válidas' });
            const partes = [];
            if (!fecha) partes.push(`La fecha no es válida. Usa el formato dd/mm/aa (ejemplo: 24/12/26).`);
            if (!hora) partes.push(`La hora no es válida. Usa el formato 00:00 (ejemplo: 18:30).`);
            const errorEmbed = new EmbedBuilder()
                .setColor(0xed4245)
                .setDescription(partes.map(p => `> <:${process.env.emoji_redtick}> ${p}`).join('\n'));
            return interaction.editReply({ embeds: [errorEmbed] });
        }


        const { loadDB } = require('../database/oposiciones');
        const db = loadDB();
        const activas = Object.values(db).filter(o => guildDeOposicion(o) === interaction.guildId && (o.estado === 'pendiente' || o.estado === 'en_curso'));
        if (activas.length > 0) {
            const activa = activas[0];
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/oposicion solicitar', motivo: 'ya hay una oposición activa' });
            const errorEmbed = new EmbedBuilder()
                .setColor(0xed4245)
                .setDescription(`> <:${process.env.emoji_redtick}> Ya hay una oposición activa. Espera a que termine para solicitar otra.`);
            return interaction.editReply({ embeds: [errorEmbed] });
        }

        const member = await interaction.guild.members.fetch(interaction.user.id);
        const solicitante = member.nickname || interaction.user.username;

        const canalSolicitud = await interaction.client.channels.fetch(envGuild(interaction, 'canalsolicitud_oposicion'));

        const embed = new EmbedBuilder()
            .setTitle(`<:${EMOJI_CNP2}> CONVOCATORIA SOLICITADA`)
            .setColor(0xfee75c)
            .setDescription(`<@${interaction.user.id}> (ID: \`${interaction.user.id}\`) ha solicitado una convocatoria para el día **${fecha}** a las **${hora}**.`);

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`aceptar_oposicion|${interaction.user.id}|${fecha}|${hora}`)
                .setLabel('Aceptar')
                .setStyle(ButtonStyle.Success)
                .setEmoji(process.env.emoji_greentick),
            new ButtonBuilder()
                .setCustomId(`denegar_oposicion_${interaction.user.id}`)
                .setLabel('Denegar')
                .setStyle(ButtonStyle.Danger)
                .setEmoji(process.env.emoji_redtick),
        );

        await canalSolicitud.send({ embeds: [embed], components: [row] });

        const confirmEmbed = new EmbedBuilder()
            .setColor(0x81c784)
            .setDescription(`> <:${process.env.emoji_greentick}> Solicitud enviada a <#${envGuild(interaction, 'canalsolicitud_oposicion')}>.`);
        await interaction.followUp({ embeds: [confirmEmbed], ephemeral: true });
    },
};
