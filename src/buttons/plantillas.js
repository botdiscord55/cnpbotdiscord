const {
    ContainerBuilder,
    TextDisplayBuilder,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    MessageFlagsBitField,
} = require('discord.js');
const { getPlantilla, updatePlantilla, savePlantilla } = require('../database/plantillas');
const { registrarReclamacion } = require('../database/reclamaciones');
const { logAction } = require('../utils/actionLog');
const { esTestMsg } = require('../database/testmsgs');
const { envGuild, rolesDe } = require('../utils/servidores');

const { buildPlantillaCard } = require('../utils/plantillaCard');
const { esInstructor } = require('../utils/plantillasCard');
const { actualizarPanel } = require('../utils/panelResultados');

async function tryRecoverPlantilla(interaction, plantillaId) {
    try {
        const message = interaction.message;
        if (!message) return null;

        if (esTestMsg(message.id)) return { test: true };

        // La tarjeta es un container V2: recoge el texto de todos sus componentes (y de embeds antiguos).
        let todoTexto = '';
        const emb = (message.embeds || [])[0];
        if (emb) todoTexto += ' ' + (emb.title || '') + ' ' + (emb.description || '');
        const recoger = (comps) => {
            for (const comp of comps || []) {
                if (comp && typeof comp.content === 'string') todoTexto += ' ' + comp.content;
                if (comp && comp.components) recoger(comp.components);
                if (comp && comp.accessory) recoger([comp.accessory]);
            }
        };
        recoger(message.components);
        if (!todoTexto.trim()) return null;

        const buscar = (re) => {
            const m = todoTexto.match(re);
            return m ? m[1].trim() : null;
        };

        const userId = buscar(/\(ID: `(\d{15,21})`\)/) || buscar(/`(\d{15,21})`/);
        const nombre = buscar(/Nombre Completo:\*\*\* (.+)/);
        const dni = buscar(/Número de DNI:\*\*\* (.+)/);
        const edad = buscar(/Edad OOC:\*\*\* (.+)/);
        const pg = buscar(/Concepto de PG:\*\*\* (.+)/);
        const mg = buscar(/Concepto de MG:\*\*\* (.+)/);
        const bd = buscar(/Concepto de BD:\*\*\* (.+)/);
        const vdm = buscar(/Concepto de VDM:\*\*\* (.+)/);
        const licConducir = buscar(/Licencia de Conducir:\*\*\* (.+)/);
        const licArmas = buscar(/Licencia de Armas:\*\*\* (.+)/);
        const multas = buscar(/Multas\/Antecedentes:\*\*\* (.+)/);

        const esTestMensaje = todoTexto.includes('🧪') || todoTexto.includes('(TEST)')
            || (String(nombre || '').trim().length <= 3 && String(dni || '').trim().length <= 3);
        if (esTestMensaje) return { test: true };

        if (!userId || !nombre || !dni || !edad) return null;

        const evaluacion = { pg: 'dudoso', mg: 'dudoso', bd: 'dudoso', vdm: 'dudoso' };

        savePlantilla(plantillaId, {
            userId,
            userTag: 'Recuperado',
            userName: 'Recuperado',
            nombre,
            dni,
            edad,
            pg: pg || 'N/A',
            mg: mg || 'N/A',
            bd: bd || 'N/A',
            vdm: vdm || 'N/A',
            licConducir: licConducir || 'No',
            licArmas: licArmas || 'No',
            multas: multas || 'No',
            evaluacion,
            estado: 'pendiente',
            recuperada: true,
        });

        return getPlantilla(plantillaId);
    } catch (e) {
        console.error('Error recuperando plantilla:', e);
        return null;
    }
}

module.exports = [
    {
        customId: 'reclamar_',
        execute: async (interaction) => {
            if (!(await esInstructor(interaction))) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'reclamar', motivo: 'no es instructor' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Solo los instructores pueden reclamar plantillas.`)
                    );
                return interaction.reply({
                    components: [errorContainer],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }
            const plantillaId = interaction.customId.replace('reclamar_', '');
            let plantilla = getPlantilla(plantillaId);

            if (!plantilla) {
                const msgAge = Date.now() - interaction.message.createdTimestamp;
                if (msgAge < 60000) {
                    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'reclamar', motivo: 'esta plantilla ya no existe' });
                    const errorContainer = new ContainerBuilder()
                        .setAccentColor(0xfee75c)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`> <:${process.env.emoji_yellowtick}> Esta plantilla ya no existe.`)
                        );
                    return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
                }

                const recoverContainer = new ContainerBuilder()
                    .setAccentColor(0xfee75c)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_yellowtick}> Plantilla no encontrada en la base de datos. Intentando recuperar del mensaje...`)
                    );
                await interaction.reply({ components: [recoverContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });

                plantilla = await tryRecoverPlantilla(interaction, plantillaId);

                if (!plantilla) {
                    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'reclamar', motivo: 'no se pudo recuperar la plantilla' });
                    const errorContainer = new ContainerBuilder()
                        .setAccentColor(0xed4245)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se pudo recuperar la plantilla. El mensaje no contiene suficiente información.`)
                        );
                    return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
                }

                if (plantilla.test === true) {
                    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'reclamar', motivo: 'es una plantilla de prueba' });
                    const testContainer = new ContainerBuilder()
                        .setAccentColor(0xfee75c)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`> Esta es una plantilla de prueba. No se puede reclamar.`)
                        );
                    return interaction.editReply({ components: [testContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
                }

                const successContainer = new ContainerBuilder()
                    .setAccentColor(0x81c784)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_greentick}> Plantilla recuperada correctamente. Ya puedes reclamarla.`)
                    );
                await interaction.editReply({ components: [successContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
                return;
            }

            if (plantilla.estado !== 'pendiente') {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'reclamar', motivo: 'esta plantilla ya ha sido procesada' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Esta plantilla ya ha sido procesada.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            const idsDenegada2 = rolesDe(interaction, 'rolplantilla_denegada2');
            if (idsDenegada2.length) {
                let es2de2 = false;
                try {
                    const solicitante = await interaction.guild.members.fetch(plantilla.userId);
                    es2de2 = !!solicitante && idsDenegada2.some(id => solicitante.roles.cache.has(id));
                } catch {}

                if (es2de2) {
                    logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'reclamar', motivo: 'el solicitante ya tiene 2/2 de plantillas (agotó sus intentos): plantilla retirada automáticamente' });

                    updatePlantilla(plantillaId, {
                        estado: 'retirada',
                        retiradaPor: interaction.user.id,
                        retiradaTag: interaction.user.tag,
                        fechaRetirada: new Date().toISOString(),
                        motivo: 'Solicitante sin intentos (2/2). Retirada automáticamente.',
                    });

                    if (plantilla.test !== true) await actualizarPanel(interaction.client, interaction);

                    const warnContainer = new ContainerBuilder()
                        .setAccentColor(0xfee75c)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`> <:${process.env.emoji_yellowtick}> **2/2 agotados**: <@${plantilla.userId}> ya no tiene intentos de plantilla. Esta solicitud ha sido **retirada automáticamente**.`)
                        );
                    await interaction.reply({
                        components: [warnContainer],
                        flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                        allowedMentions: { parse: [], users: [plantilla.userId] },
                    });
                    try { await interaction.message.delete(); } catch {}
                    return;
                }
            }

            const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
            if (!member) {
                logAction(interaction, { tipo: 'accion', estado: 'error', nombre: 'reclamar', motivo: 'no se pudo obtener el miembro' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se pudo comprobar tu membresía en el servidor. Inténtalo de nuevo.`)
                    );
                return interaction.reply({
                    components: [errorContainer],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                    allowedMentions: { parse: [] },
                });
            }
            const nickname = member.nickname || interaction.user.username;

            updatePlantilla(plantillaId, {
                estado: 'reclamada',
                reclamadaPor: interaction.user.id,
                reclamadaTag: interaction.user.tag,
                reclamadaNickname: nickname,
                fechaReclamacion: new Date().toISOString(),
            });

            registrarReclamacion({
                plantillaId,
                userId: plantilla.userId,
                userTag: plantilla.userTag,
                reclamadaPor: interaction.user.id,
                reclamadaTag: interaction.user.tag,
                reclamadaNickname: nickname,
            });

            const card = buildPlantillaCard(plantilla, {
                footerText: 'Reclamada por ' + nickname + ' (ID: `' + interaction.user.id + '`)',
            });

            const fila = new ActionRowBuilder().addComponents(
                    new StringSelectMenuBuilder()
                        .setCustomId(`decision_${plantillaId}`)
                        .setPlaceholder('Seleccionar una acción...')
                        .addOptions(
                            {
                                label: 'Aceptar',
                                description: 'Aceptar la plantilla del solicitante',
                                value: 'aceptar',
                                emoji: { id: process.env.emoji_greentick.split(':')[1] },
                            },
                            {
                                label: 'Denegar',
                                description: 'Denegar la plantilla del solicitante',
                                value: 'denegar',
                                emoji: { id: process.env.emoji_redtick.split(':')[1] },
                            },
                            {
                                label: 'Cancelar',
                                description: 'Cancelar la reclamación para que otros puedan reclamarla',
                                value: 'cancelar',
                                emoji: { id: process.env.emoji_greytick.split(':')[1] },
                            },
                        )
                );

            await interaction.update({
                components: [card, fila],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });

            const claimTimeout = setTimeout(async () => {
                const current = getPlantilla(plantillaId);
                if (!current || current.estado !== 'reclamada') return;

                updatePlantilla(plantillaId, {
                    estado: 'pendiente',
                    reclamadaPor: null,
                    reclamadaTag: null,
                    reclamadaNickname: null,
                    fechaReclamacion: null,
                });

                const cardPendiente = buildPlantillaCard(current);
                const filaPendiente = new ActionRowBuilder().addComponents(
                        new ButtonBuilder()
                            .setCustomId(`reclamar_${plantillaId}`)
                            .setLabel('Reclamar')
                            .setStyle(ButtonStyle.Primary)
                            .setEmoji(process.env.emoji_reclamar),
                        new ButtonBuilder()
                            .setCustomId(`retirar_${plantillaId}`)
                            .setLabel('Retirar')
                            .setStyle(ButtonStyle.Secondary)
                            .setEmoji(process.env.emoji_yellowtick),
                );

                try {
                    await interaction.message.edit({
                        components: [cardPendiente, filaPendiente],
                        flags: MessageFlagsBitField.Flags.IsComponentsV2,
                        allowedMentions: { parse: [] },
                    });
                } catch {}
            }, 5 * 60 * 1000);

            interaction.client._activeClaims.set(plantillaId, claimTimeout);
        },
    },
    {
        customId: 'retirar_',
        execute: async (interaction) => {
            const plantillaId = interaction.customId.replace('retirar_', '');
            const plantilla = getPlantilla(plantillaId);

            if (!plantilla) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'retirar', motivo: 'esta plantilla ya no existe' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_yellowtick}> Esta plantilla ya no existe.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            if (plantilla.estado !== 'pendiente') {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'retirar', motivo: 'esta plantilla ya ha sido procesada' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_yellowtick}> Esta plantilla ya ha sido procesada.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            const modal = new ModalBuilder()
                .setCustomId(`modal_retirar_${plantillaId}`)
                .setTitle('Confirmar Retiro de Plantilla');

            const confirmInput = new TextInputBuilder()
                .setCustomId('confirmacion')
                .setLabel('Escribe CONFIRMAR para retirar la plantilla')
                .setPlaceholder('CONFIRMAR')
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMinLength(9)
                .setMaxLength(9);

            const row = new ActionRowBuilder().addComponents(confirmInput);
            modal.addComponents(row);

            await interaction.showModal(modal);
        },
    },
];
