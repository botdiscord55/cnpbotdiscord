const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    MessageFlagsBitField,
    MediaGalleryBuilder,
    MediaGalleryItemBuilder,
    AttachmentBuilder,
} = require('discord.js');
const path = require('path');
const { getOposicion, updateOposicion } = require('../database/oposiciones');
const { logAction } = require('../utils/actionLog');
const { envGuild, guildDeOposicion } = require('../utils/servidores');
const { formatearFechaHoraMadrid } = require('../utils/tiempoMadrid');
const { esGestorOposicion } = require('../utils/oposicionPanel');

module.exports = [
    {
        customId: 'modal_cancelar_oposicion_',
        execute: async (interaction) => {
            await interaction.deferUpdate();

            const code = interaction.customId.replace('modal_cancelar_oposicion_', '');
            const oposicion = getOposicion(code);

            if (!oposicion || guildDeOposicion(oposicion) !== interaction.guildId) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'cancelar la oposición', motivo: 'oposición no encontrada' });
                return interaction.followUp({ content: 'Oposición no encontrada.', flags: MessageFlagsBitField.Flags.Ephemeral });
            }

            if (!(await esGestorOposicion(interaction, oposicion))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'cancelar la oposición', motivo: 'no tiene permiso' });
                return interaction.followUp({ content: 'Solo instructores de academia o el dueño del bot pueden gestionar esta convocatoria.', flags: MessageFlagsBitField.Flags.Ephemeral });
            }

            if (oposicion.estado !== 'pendiente') {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'cancelar la oposición', motivo: 'esta oposición ya no está pendiente' });
                return interaction.followUp({ content: 'Esta oposición ya no está pendiente.', flags: MessageFlagsBitField.Flags.Ephemeral });
            }

            const motivo = String(interaction.fields.getTextInputValue('motivo') || '').slice(0, 500);
            updateOposicion(code, { estado: 'cancelada', fechaFin: new Date().toISOString(), motivoCancelacion: motivo });

            let canalOposicion = null;
            try {
                const canalId = envGuild(interaction, 'canaloposicion_pendiente');
                if (canalId) canalOposicion = await interaction.client.channels.fetch(canalId);
            } catch {}
            if (!canalOposicion) {
                logAction(interaction, { tipo: 'accion', estado: 'error', nombre: 'cancelar la oposición', motivo: 'canal de oposiciones no disponible' });
                return interaction.followUp({ content: 'La oposición fue cancelada, pero no se pudo avisar en el canal.', flags: MessageFlagsBitField.Flags.Ephemeral });
            }
            const cancelContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`### ${process.env.emoji_oposiciones} CONVOCATORIA CANCELADA`)
                )
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(
                        `Se informa a todos los opositores que la convocatoria ha sido cancelada por **${motivo}**. Sentimos las molestias.`
                    )
                );
            await canalOposicion.send({
                components: [cancelContainer],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });

            const updated = getOposicion(code);

            const imagePath = path.join(__dirname, '..', '..', 'convocatoriasimagen.png');
            const attachment = new AttachmentBuilder(imagePath, { name: 'logo.png' });

            const estadoContainer = new ContainerBuilder()
                .setAccentColor(0xfee75c)
                .addMediaGalleryComponents(
                    new MediaGalleryBuilder().addItems(
                        new MediaGalleryItemBuilder().setURL('attachment://logo.png')
                    )
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`### ${process.env.emoji_oposiciones} ${code}`)
                )
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(
                        `> <:${process.env.emoji_redtick}> **Estado:** Cancelada\n` +
                        `> 🗓️ **Fecha:** ${updated.fecha}\n` +
                        `> 🕕 **Hora:** ${updated.hora}`
                    )
                )
                .addSeparatorComponents(
                    new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
                )
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`-# Cancelada el ${formatearFechaHoraMadrid(updated.fechaFin)} (hora de España)`)
                );

            await interaction.editReply({
                components: [estadoContainer],
                files: [attachment],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });

            const confirmContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Convocatoria cancelada.`)
                );
            await interaction.followUp({
                components: [confirmContainer],
                flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                allowedMentions: { parse: [] },
            });
        },
    },
];
