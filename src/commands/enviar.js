const {
    SlashCommandBuilder,
    ContainerBuilder,
    EmbedBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    MessageFlagsBitField,
} = require('discord.js');
const { savePlantilla, deletePlantilla, hasPlantillaPendiente } = require('../database/plantillas');
const { evaluarPlantilla } = require('../utils/evaluator');
const { createVeto, deleteVeto } = require('../database/vetos');
const { logAction } = require('../utils/actionLog');
const { envGuild, tieneRol, rolesDe } = require('../utils/servidores');
const { actualizarPanel } = require('../utils/panelResultados');
const { colorDe } = require('../utils/vetoGravedad');

const EMOJI_MAP = {
    bien: `<:${process.env.emoji_greentick}>`,
    dudoso: `<:${process.env.emoji_greytick}>`,
    mal: `<:${process.env.emoji_redtick}>`,
};

module.exports = {
    data: new SlashCommandBuilder()
        .setName('enviar')
        .setDescription('Manda tu plantilla para entrar en la CNP')
        .addSubcommand(sub =>
            sub.setName('plantilla')
                .setDescription('Rellena y manda tu plantilla')
                .addStringOption(opt =>
                    opt.setName('nombre_completo')
                        .setDescription('Nombre y apellidos de tu personaje')
                        .setMaxLength(80)
                        .setRequired(true))
                .addStringOption(opt =>
                    opt.setName('numero_dni')
                        .setDescription('DNI de tu personaje')
                        .setMaxLength(20)
                        .setRequired(true))
                .addStringOption(opt =>
                    opt.setName('edad_ooc')
                        .setDescription('Tu edad real (OOC)')
                        .setMaxLength(3)
                        .setRequired(true))
                .addStringOption(opt =>
                    opt.setName('pg')
                        .setMaxLength(200)
                        .setDescription('Escribe PG y qué significa')
                        .setRequired(true))
                .addStringOption(opt =>
                    opt.setName('mg')
                        .setMaxLength(200)
                        .setDescription('Escribe MG y qué significa')
                        .setRequired(true))
                .addStringOption(opt =>
                    opt.setName('bd')
                        .setMaxLength(200)
                        .setDescription('Escribe BD y qué significa')
                        .setRequired(true))
                .addStringOption(opt =>
                    opt.setName('vdm')
                        .setMaxLength(200)
                        .setDescription('Escribe VDM y qué significa')
                        .setRequired(true))
                .addStringOption(opt =>
                    opt.setName('licencia_conducir')
                        .setDescription('¿Tienes licencia de conducir?')
                        .addChoices(
                            { name: 'Sí', value: 'Sí' },
                            { name: 'No', value: 'No' },
                        )
                        .setRequired(true))
                .addStringOption(opt =>
                    opt.setName('licencia_armas')
                        .setDescription('¿Tienes licencia de armas?')
                        .addChoices(
                            { name: 'Sí', value: 'Sí' },
                            { name: 'No', value: 'No' },
                        )
                        .setRequired(true))
                .addStringOption(opt =>
                    opt.setName('multas_antecedentes')
                        .setDescription('¿Tienes multas o antecedentes?')
                        .addChoices(
                            { name: 'Sí', value: 'Sí' },
                            { name: 'No', value: 'No' },
                        )
                        .setRequired(true))),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlagsBitField.Flags.Ephemeral });

        const canalPermitido = envGuild(interaction, 'canalenviar_plantillaenviar');
        if (interaction.channelId !== canalPermitido) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/enviar plantilla', motivo: 'canal incorrecto' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> Canal incorrecto, debes usar el comando en <#${canalPermitido}>.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
        if (!member) {
            logAction(interaction, { tipo: 'comando', estado: 'error', nombre: '/enviar plantilla', motivo: 'no se pudo obtener el miembro' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se pudo comprobar tu membresía en el servidor. Inténtalo de nuevo.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }
        if (tieneRol(interaction, member, 'rolplantilla_aceptada')) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/enviar plantilla', motivo: 'ya tienes el rol de plantilla aceptada' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Ya tienes el rol de plantilla aceptada. No puedes enviar más solicitudes.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        if (tieneRol(interaction, member, 'rolplantilla_denegada2')) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/enviar plantilla', motivo: 'has agotado tus 2 intentos de plantilla' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Has agotado tus 2 intentos de plantilla. No puedes enviar más solicitudes.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        const rolSuspendida2 = envGuild(interaction, 'rol_suspendida2');
        if (rolSuspendida2 && member.roles.cache.has(rolSuspendida2)) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/enviar plantilla', motivo: 'has suspendido las oposiciones 2 veces' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Has suspendido las oposiciones 2 veces. No puedes enviar más plantillas.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        if (hasPlantillaPendiente(interaction.user.id)) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/enviar plantilla', nota: 'Denegado por tener una plantilla pendiente.' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Ya tienes una plantilla pendiente de revisión. Espera a que sea aceptada o denegada antes de enviar otra.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        const nombre = interaction.options.getString('nombre_completo');
        const dni = interaction.options.getString('numero_dni');
        const edad = interaction.options.getString('edad_ooc');
        const pg = interaction.options.getString('pg');
        const mg = interaction.options.getString('mg');
        const bd = interaction.options.getString('bd');
        const vdm = interaction.options.getString('vdm');
        const licConducir = interaction.options.getString('licencia_conducir');
        const licArmas = interaction.options.getString('licencia_armas');
        const multas = interaction.options.getString('multas_antecedentes');

        const edadNum = parseInt(edad, 10);
        if (isNaN(edadNum) || edadNum <= 0) {
            logAction(interaction, { tipo: 'comando', estado: 'warning', nombre: '/enviar plantilla', motivo: 'edad OOC inválida' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> La **edad OOC** debe ser un número, por ejemplo \`18\`.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        const evaluacion = await evaluarPlantilla({ pg, mg, bd, vdm });

        let canalRegistro = null;
        try {
            const canalId = envGuild(interaction, 'canalregistro_plantillaenviar');
            if (canalId) canalRegistro = await interaction.client.channels.fetch(canalId);
        } catch {}
        if (!canalRegistro) {
            logAction(interaction, { tipo: 'comando', estado: 'error', nombre: '/enviar plantilla', motivo: 'canal de registro no disponible' });
            const errorContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se pudo acceder al canal de registro de plantillas. Inténtalo más tarde.`)
                );
            return interaction.editReply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        const plantillaId = `${interaction.user.id}_${Date.now()}`;

        if (edadNum < 14) {
            savePlantilla(plantillaId, {
                userId: interaction.user.id,
                userTag: interaction.user.tag,
                userName: interaction.user.username,
                nombre,
                dni,
                edad,
                pg,
                mg,
                bd,
                vdm,
                licConducir,
                licArmas,
                multas,
                evaluacion,
                estado: 'denegada',
                motivo: 'Menor de 14 años - pendiente de veto',
            });

            const memberVeto = member || await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
            if (!memberVeto) {
                deletePlantilla(plantillaId);
                const failContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se pudo aplicar el veto. Inténtalo de nuevo más tarde.`)
                    );
                return interaction.editReply({ components: [failContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
            }
            const nicknameVeto = memberVeto.nickname || interaction.user.username;

            const vetoId = createVeto({
                userId: interaction.user.id,
                motivo: 'edad ooc insuficiente',
                gravedad: 'rojo',
                duracion: null,
                creadoPor: interaction.user.id,
                creadoPorTag: interaction.user.tag,
                creadoPorNickname: nicknameVeto,
                guildId: interaction.guildId,
            });

            const rolesVeto = rolesDe(interaction, 'vetoedadooc_insuficiente');
            const rolesVetoPuestos = [];
            for (const vetoRoleId of rolesVeto) {
                try {
                    if (!memberVeto.roles.cache.has(vetoRoleId)) {
                        await memberVeto.roles.add(vetoRoleId);
                        rolesVetoPuestos.push(vetoRoleId);
                    }
                } catch {}
            }

            const embed = new EmbedBuilder()
                .setColor(colorDe(null, 'edad ooc insuficiente'))
                .setTitle('SOLICITUD DE INGRESO - ACADEMIA DE POLICÍA')
                .setDescription(
                    '<:' + process.env.emoji_ciudadano + '> **Info. OOC de** <@' + interaction.user.id + '> (ID: `' + interaction.user.id + '`)'
                )
                .addFields(
                    {
                        name: 'Ficha de Identificación General',
                        value:
                            `> ***Nombre Completo:*** ${nombre}\n` +
                            `> ***Número de DNI:*** ${dni}\n` +
                            `> ***Edad OOC:*** ${edad}`,
                    },
                    {
                        name: 'Evaluación de Conocimientos Teóricos',
                        value:
                            `> ${EMOJI_MAP[evaluacion.pg]} ***Concepto de PG:*** ${pg}\n` +
                            `> ${EMOJI_MAP[evaluacion.mg]} ***Concepto de MG:*** ${mg}\n` +
                            `> ${EMOJI_MAP[evaluacion.bd]} ***Concepto de BD:*** ${bd}\n` +
                            `> ${EMOJI_MAP[evaluacion.vdm]} ***Concepto de VDM:*** ${vdm}`,
                    },
                    {
                        name: 'Estatus de Trámites y Permisos',
                        value:
                            `> ${licConducir === 'Sí' ? `<:${process.env.emoji_greentick}>` : `<:${process.env.emoji_redtick}>`} ***Licencia de Conducir:*** ${licConducir}\n` +
                            `> ${licArmas === 'Sí' ? `<:${process.env.emoji_greentick}>` : `<:${process.env.emoji_redtick}>`} ***Licencia de Armas:*** ${licArmas}\n` +
                            `> ${multas === 'Sí' ? `<:${process.env.emoji_yellowtick}>` : `<:${process.env.emoji_greentick}>`} ***Multas/Antecedentes:*** ${multas}`,
                    },
                    {
                        name: '​',
                        value: `*<:${process.env.emoji_redtick}> Solicitud Denegada automáticamente - Menor de 14 años. Se le ha establecido el veto académico por **edad ooc insuficiente** (ID: \`${vetoId}\`, Prioridad: Alta), revisen la situación.*`,
                    }
                )
                .setFooter({ text: `ID de la solicitud: ${plantillaId}` });

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`autorizar_${vetoId}`)
                    .setLabel('Autorizar')
                    .setStyle(ButtonStyle.Danger)
                    .setEmoji(process.env.emoji_redtick),
                new ButtonBuilder()
                    .setCustomId(`rechazar_plantilla_${vetoId}`)
                    .setLabel('Denegar')
                    .setStyle(ButtonStyle.Success)
                    .setEmoji(process.env.emoji_greentick),
            );

            const rolSuperiores = envGuild(interaction, 'rolsuperioresacademia');
            try {
                await canalRegistro.send({
                    content: rolSuperiores ? `<@&${rolSuperiores}>` : '',
                    embeds: [embed],
                    components: [row],
                    allowedMentions: { parse: [], roles: rolSuperiores ? [rolSuperiores] : [] },
                });
            } catch (e) {
                console.error('[enviar] No se pudo publicar el registro de la plantilla:', e.message || e);
                deletePlantilla(plantillaId);
                deleteVeto(vetoId);
                for (const roleId of rolesVetoPuestos) {
                    try { await memberVeto.roles.remove(roleId); } catch {}
                }
                logAction(interaction, { tipo: 'comando', estado: 'error', nombre: '/enviar plantilla', motivo: 'no se pudo publicar la solicitud' });
                const failContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se pudo registrar tu solicitud. No se han aplicado cambios; inténtalo de nuevo más tarde.`)
                    );
                return interaction.editReply({ components: [failContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
            }

            const ephemeralContainer = new ContainerBuilder()
                .setAccentColor(colorDe(null, 'edad ooc insuficiente'))
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Tiene menos de 14 años. Se le ha rechazado la plantilla y ha recibido un veto por **edad ooc insuficiente** (Prioridad: Alta). Esto será revisado por superiores y se podrá revocar si se trata de un error.`)
                );
            return interaction.editReply({ components: [ephemeralContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

            const container = new ContainerBuilder()
                .addTextDisplayComponents(
                new TextDisplayBuilder().setContent('### SOLICITUD DE INGRESO - ACADEMIA DE POLICÍA')
            )
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                    '<:' + process.env.emoji_ciudadano + '> **Info. OOC de** <@' + interaction.user.id + '> (ID: `' + interaction.user.id + '`)'
                )
            )
            .addSeparatorComponents(
                new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
            )
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                    '**Ficha de Identificación General**\n' +
                    `> ***Nombre Completo:*** ${nombre}\n` +
                    `> ***Número de DNI:*** ${dni}\n` +
                    `> ***Edad OOC:*** ${edad}`
                )
            )
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                    '**Evaluación de Conocimientos Teóricos**\n' +
                    `> ${EMOJI_MAP[evaluacion.pg]} ***Concepto de PG:*** ${pg}\n` +
                    `> ${EMOJI_MAP[evaluacion.mg]} ***Concepto de MG:*** ${mg}\n` +
                    `> ${EMOJI_MAP[evaluacion.bd]} ***Concepto de BD:*** ${bd}\n` +
                    `> ${EMOJI_MAP[evaluacion.vdm]} ***Concepto de VDM:*** ${vdm}`
                )
            )
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                    '**Estatus de Trámites y Permisos**\n' +
                    `> ${licConducir === 'Sí' ? `<:${process.env.emoji_greentick}>` : `<:${process.env.emoji_redtick}>`} ***Licencia de Conducir:*** ${licConducir}\n` +
                    `> ${licArmas === 'Sí' ? `<:${process.env.emoji_greentick}>` : `<:${process.env.emoji_redtick}>`} ***Licencia de Armas:*** ${licArmas}\n` +
                    `> ${multas === 'Sí' ? `<:${process.env.emoji_yellowtick}>` : `<:${process.env.emoji_greentick}>`} ***Multas/Antecedentes:*** ${multas}`
                )
            )
            .addSeparatorComponents(
                new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
            )
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent('-# ID de la solicitud: `' + plantillaId + '`')
            )
            .addActionRowComponents(
                new ActionRowBuilder().addComponents(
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
                )
            );

        try {
            await canalRegistro.send({
                components: [container],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });
        } catch (e) {
            console.error('[enviar] No se pudo publicar la plantilla:', e.message || e);
            logAction(interaction, { tipo: 'comando', estado: 'error', nombre: '/enviar plantilla', motivo: 'no se pudo publicar la solicitud' });
            const failContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> No se pudo registrar tu solicitud. No se han guardado cambios; inténtalo de nuevo más tarde.`)
                );
            return interaction.editReply({ components: [failContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 });
        }

        savePlantilla(plantillaId, {
            userId: interaction.user.id,
            userTag: interaction.user.tag,
            userName: interaction.user.username,
            nombre,
            dni,
            edad,
            pg,
            mg,
            bd,
            vdm,
            licConducir,
            licArmas,
            multas,
            evaluacion,
        });

        const intentoMsg = tieneRol(interaction, member, 'rolplantilla_denegada1')
            ? 'En caso de ser rechazada, no podrás volver a enviar.'
            : 'En caso de ser rechazada, podrás intentarlo una (1) vez más';

        const confirmContainer = new ContainerBuilder()
            .setAccentColor(0x81c784)
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`> <:${process.env.emoji_greentick}> Felicidades, has enviado tu plantilla de acceso al **Cuerpo Nacional de Policía**. *${intentoMsg}*.`)
            );
        await interaction.editReply({
            components: [confirmContainer],
            flags: MessageFlagsBitField.Flags.IsComponentsV2,
            allowedMentions: { parse: [] },
        });
        await actualizarPanel(interaction.client, interaction);
    },
};
