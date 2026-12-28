const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    MessageFlagsBitField,
} = require('discord.js');
const { getPlantilla, updatePlantilla } = require('../database/plantillas');
const { resolverReclamacion } = require('../database/reclamaciones');
const { logAction } = require('../utils/actionLog');
const { envGuild, rolesDe } = require('../utils/servidores');

const { buildPlantillaCard } = require('../utils/plantillaCard');
const { nuevoCodigoReconocimiento, lineaReconocimiento } = require('../utils/reconocimiento');
const { actualizarPanel } = require('../utils/panelResultados');

module.exports = [
    {
        customId: 'modal_denegar_',
        execute: async (interaction) => {
            const plantillaId = interaction.customId.replace('modal_denegar_', '');
            const plantilla = getPlantilla(plantillaId);

            if (!plantilla) {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'denegar la plantilla', motivo: 'esta plantilla ya no existe' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Esta plantilla ya no existe.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            if (plantilla.estado !== 'reclamada') {
                logAction(interaction, { tipo: 'accion', estado: 'warning', nombre: 'denegar la plantilla', motivo: 'esta plantilla ya ha sido procesada' });
                const errorContainer = new ContainerBuilder()
                    .setAccentColor(0xed4245)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`> <:${process.env.emoji_redtick}> Esta plantilla ya ha sido procesada.`)
                    );
                return interaction.reply({ components: [errorContainer], flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral });
            }

            const motivo = (interaction.fields.getTextInputValue('motivo') || '').slice(0, 500);
            const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
            const nickname = (member && member.nickname) || interaction.user.username;

            await interaction.deferUpdate();

            const esTest = plantilla.test === true;
            let intentos = 1;

            if (!esTest) {
                try {
                    const solicitante = await interaction.guild.members.fetch(plantilla.userId);
                    const idsDenegada1 = rolesDe(interaction, 'rolplantilla_denegada1');
                    const idsDenegada2 = rolesDe(interaction, 'rolplantilla_denegada2');

                    if (!idsDenegada1.length) {
                        // Antes se guardaba la denegación sin poner rol ni apodo, en silencio.
                        console.error('[Denegar] Falta rolplantilla_denegada1 en .env: la plantilla se deniega pero no se aplica ningún rol.');
                    } else {
                        // Misma escala (EB/EJ) para el rol 2/2 que el 1/2 que ya tiene.
                        const escala = idsDenegada1.findIndex(id => solicitante.roles.cache.has(id));
                        if (escala >= 0) {
                            intentos = 2;
                            const rolDenegada2 = idsDenegada2[escala] || idsDenegada2[0];
                            if (rolDenegada2) await solicitante.roles.add(rolDenegada2);
                            const newName = `PR 2/2 | ${plantilla.nombre}`;
                            try { await solicitante.setNickname(newName); } catch {}
                        } else {
                            await solicitante.roles.add(idsDenegada1[0]);
                            const newName = `PR 1/2 | ${plantilla.nombre}`;
                            try { await solicitante.setNickname(newName); } catch {}
                        }
                    }
                } catch (e) {
                    console.error(`[Consola] Aviso: no se pudo actualizar roles/nickname de <@${plantilla.userId}> al denegar:`, e.message || e);
                }
            }

            const codigoReconocimiento = plantilla.codigoReconocimiento || nuevoCodigoReconocimiento('denegada');
            const resuelta = updatePlantilla(plantillaId, {
                estado: 'denegada',
                denegadaPor: interaction.user.id,
                denegadaTag: interaction.user.tag,
                denegadaNickname: nickname,
                fechaDenegacion: new Date().toISOString(),
                motivo,
                intentos,
                codigoReconocimiento,
            }) || { ...plantilla, estado: 'denegada', motivo, intentos, codigoReconocimiento };

            resolverReclamacion(plantillaId, {
                estado: 'denegada',
                resueltaPor: interaction.user.id,
                resueltaTag: interaction.user.tag,
                resueltaNickname: nickname,
            });

            const card = buildPlantillaCard(resuelta, {
                footerText: `<:${process.env.emoji_redtick}> Solicitud Denegada por ${nickname}`,
                motivo,
                color: 0xed4245,
            });

            const activeClaims = interaction.client._activeClaims || new Map();
            const claimTimeout = activeClaims.get(plantillaId);
            if (claimTimeout) {
                clearTimeout(claimTimeout);
                activeClaims.delete(plantillaId);
            }

            await interaction.editReply({
                components: [card],
                flags: MessageFlagsBitField.Flags.IsComponentsV2,
                allowedMentions: { parse: [] },
            });

            if (!esTest) await actualizarPanel(interaction.client, interaction);

            if (!esTest) {
                try {
                    const canalId = envGuild(interaction, 'canalresultados_plantillasenviadas');
                    if (!canalId) throw new Error('canal de resultados no configurado');
                    const canalResultados = await interaction.client.channels.fetch(canalId);
                    if (!canalResultados) throw new Error('canal de resultados no encontrado');
                    const linea = lineaReconocimiento(resuelta);
                    const denyContainer = new ContainerBuilder()
                        .setAccentColor(0xed4245)
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`## <:${process.env.emoji_redtick}> PLANTILLA DENEGADA\n<@${plantilla.userId}>, su plantilla para el acceso a la **Escala Básica** del **Cuerpo Nacional de Policía** ha sido denegada. Tras la revisión de la plantilla aplicada a la CNP, hemos observado que el candidato no ha superado satisfactoriamente todos los criterios de evaluación establecidos. Para poder continuar con el proceso, el instructor encargado de revisar la plantilla dejará una anotación detallando los principales errores detectados. Recomendamos encarecidamente revisar dichas observaciones y aplicar los consejos indicados para futuras evaluaciones. ${intentos === 1 ? '**Te queda 1 intento.**' : '**Te has quedado sin intentos (2/2). No podrás volver a enviar plantillas.**'}${linea ? `\n${linea}` : ''}`)
                        )
                        .addSeparatorComponents(
                            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
                        )
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`**Motivo**\n${motivo}`)
                        );
                    await canalResultados.send({
                        components: [denyContainer],
                        flags: MessageFlagsBitField.Flags.IsComponentsV2,
                        allowedMentions: { parse: [], users: [plantilla.userId] },
                    });
                } catch (e) {
                    console.error('[Consola] Aviso: no se pudo enviar el aviso de denegación al canal de resultados:', e.message || e);
                }
            }

            const confirmContainer = new ContainerBuilder()
                .setAccentColor(0xed4245)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> Has denegado la plantilla de <@${plantilla.userId}>.`)
                );
            await interaction.followUp({
                components: [confirmContainer],
                flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                allowedMentions: { parse: [] },
            });
        },
    },
];
