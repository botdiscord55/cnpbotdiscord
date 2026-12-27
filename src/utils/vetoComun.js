const {
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlagsBitField,
} = require('discord.js');
const { registrarTestMsg } = require('../database/testmsgs');
const { envGuild, rolesDe } = require('./servidores');
const { tienePermisoRol } = require('./permisos');
const { prioridadDe } = require('./vetoGravedad');

// Acepta una interacción o un miembro (compatibilidad con llamadas antiguas).
async function checkRole(ctx) {
    if (!ctx) return false;
    if (ctx.user || ctx.author) return tienePermisoRol(ctx, 'rolsuperioresacademia');
    if (ctx.id && ctx.guild) {
        return tienePermisoRol({ guildId: ctx.guild.id, member: ctx, user: { id: ctx.id } }, 'rolsuperioresacademia');
    }
    return false;
}

async function revokeVeto(interaction, targetUserId, nickname, motivoVeto, esTest = false, enviarLog = true) {
    let solicitante = null;
    if (!esTest) {
        solicitante = await interaction.guild.members.fetch(targetUserId).catch(() => null);
        if (solicitante) {
            const rolesQuitar = [
                ...rolesDe(interaction, 'vetoedadooc_insuficiente'),
                ...rolesDe(interaction, 'rolveto_academico'),
            ];
            for (const roleId of rolesQuitar) {
                if (solicitante.roles.cache.has(roleId)) {
                    await solicitante.roles.remove(roleId).catch(() => {});
                }
            }
            try {
                if (solicitante.isCommunicationDisabled && solicitante.isCommunicationDisabled()) {
                    await solicitante.timeout(null, `Veto ${motivoVeto}: retirado manualmente`);
                }
            } catch {}
        }
    }

    if (enviarLog) {
        try {
            const canalId = envGuild(interaction, 'canalregistros_vetos');
            if (canalId) {
                const canalVetos = await interaction.client.channels.fetch(canalId);
                const vetoLog = new ContainerBuilder()
                    .setAccentColor(0x81c784)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`## <:${process.env.emoji_greentick}> VETO REVOCADO\nEl veto de <@${targetUserId}> ha sido revocado por **${nickname}**.\nPrioridad: **${prioridadDe(null, motivoVeto)}**.\nEl motivo del veto era por: **${motivoVeto}**.`)
                    );
                const enviado = await canalVetos.send({
                    components: [vetoLog],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2,
                    allowedMentions: { parse: [] },
                });
                if (esTest) registrarTestMsg(enviado && enviado.id, canalVetos.id, 'veto');
            }
        } catch (e) {
            console.error('[Veto] No se pudo enviar el log de revocación:', e.message || e);
        }
    }

    if (esTest) return;

    try {
        const member = solicitante || await interaction.guild.members.fetch(targetUserId);
        const dm = await member.createDM();
        const dmContainer = new ContainerBuilder()
            .setAccentColor(0x81c784)
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`### ${process.env.emoji_oposiciones} VETO RETIRADO\n> Tu veto ha sido retirado.`)
            );
        await dm.send({
            components: [dmContainer],
            flags: MessageFlagsBitField.Flags.IsComponentsV2,
            allowedMentions: { parse: [] },
        });
    } catch {}
}

module.exports = { checkRole, revokeVeto };
