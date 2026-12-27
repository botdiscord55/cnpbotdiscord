const {
    SlashCommandSubcommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    MessageFlagsBitField,
} = require('discord.js');
const { logAction } = require('../utils/actionLog');
const { normalizarFecha, normalizarHora } = require('../utils/fechaHora');
const { envGuild, guildDeOposicion, rolesDe } = require('../utils/servidores');

const EMOJI_CNP2 = process.env.emoji_cnp2 || 'cuerponacionaldepolicia2:1513664086804664491';

module.exports = {
    subcommand: 'solicitar',
    data: new SlashCommandSubcommandBuilder()
        .setName('solicitar')
        .setDescription('Pide una convocatoria de oposición')
        .addStringOption(opt =>
            opt.setName('fecha')
                .setDescription('Día de la oposición (dd/mm/aa)')
                .setMaxLength(10)
                .setRequired(true))
        .addStringOption(opt =>
            opt.setName('hora')
                .setDescription('A qué hora es (00:00)')
                .setMaxLength(5)
                .setRequired(true)),
    execute: async (interaction) => {
        const fechaRaw = interaction.options.getString('fecha');
        const horaRaw = interaction.options.getString('hora');
        console.log('[SOLICITAR] fecha:', fechaRaw, '| hora:', horaRaw);

        await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });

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

        const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
        const solicitante = (member && member.nickname) || interaction.user.username;

        let canalSolicitud = null;
        try {
            const canalId = envGuild(interaction, 'canalsolicitud_oposicion');
            if (canalId) canalSolicitud = await interaction.client.channels.fetch(canalId);
        } catch {}
        if (!canalSolicitud) {

            logAction(interaction, { tipo: 'comando', estado: 'error', nombre: '/oposicion solicitar', motivo: 'canal de solicitudes no disponible' });
            const errorEmbed = new EmbedBuilder()
                .setColor(0xed4245)
                .setDescription(`> <:${process.env.emoji_redtick}> No se pudo acceder al canal de solicitudes. Inténtalo más tarde.`);
            return interaction.editReply({ embeds: [errorEmbed] });
        }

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

        const idsAceptar = rolesDe(interaction, 'rolaceptar_oposiciones');
        try {
            await canalSolicitud.send({
                embeds: [embed],
                components: [row],
                allowedMentions: { parse: [], users: [interaction.user.id], roles: idsAceptar },
            });
        } catch (e) {
            console.error('[solicitar] No se pudo publicar la solicitud:', e.message || e);
            logAction(interaction, { tipo: 'comando', estado: 'error', nombre: '/oposicion solicitar', motivo: 'no se pudo publicar la solicitud' });
            const failEmbed = new EmbedBuilder()
                .setColor(0xed4245)
                .setDescription(`> <:${process.env.emoji_redtick}> No se pudo enviar tu solicitud. Inténtalo de nuevo más tarde.`);
            return interaction.editReply({ embeds: [failEmbed] });
        }

        const confirmEmbed = new EmbedBuilder()
            .setColor(0x81c784)
            .setDescription(`> <:${process.env.emoji_greentick}> Solicitud enviada a <#${envGuild(interaction, 'canalsolicitud_oposicion')}>.`);
        await interaction.followUp({ embeds: [confirmEmbed], flags: MessageFlagsBitField.Flags.Ephemeral, allowedMentions: { parse: [] } });
    },
};
