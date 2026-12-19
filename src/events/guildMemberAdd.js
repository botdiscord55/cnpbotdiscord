const { getMiembro } = require('../database/miembros');
const { getVetoByUser } = require('../database/vetos');
const { evaluarRama, restaurarMiembro, imponerVetoVigente, avisarVetoVigente, enviarTarjetaEvasion } = require('../utils/evasion');
const { envGuild } = require('../utils/servidores');
const { logAction } = require('../utils/actionLog');

module.exports = {
    name: 'guildMemberAdd',
    execute: async (member) => {
        try {
            if (member.user.bot) return;
        } catch {}

        const rolSinPlantilla = envGuild(member, 'rol_sinplantilla');

        try {
            const snapshot = getMiembro(member.id);
            const { rama, rolEvadido } = evaluarRama(snapshot, {
                rolAceptada: envGuild(member, 'rolplantilla_aceptada'),
                rolDenegada2: envGuild(member, 'rolplantilla_denegada2'),
            });

            if (rama === 'evasion') {
                // CK 2/2 evadido: se restaura TODO y se envía la tarjeta con el menú de veto
                const { restaurados, nickRestaurado } = await restaurarMiembro(member, snapshot);
                console.log(`[Evasión] ⚠ ${member.user.tag} (${member.id}) reentró evadiendo el CK 2/2: ${restaurados.length} rol(es) restaurado(s)${nickRestaurado ? ' + apodo' : ''}.`);
                try {
                    await enviarTarjetaEvasion(member.client, {
                        userId: member.id,
                        nick: snapshot.nick,
                        rolesRestaurados: restaurados,
                        rolesTotales: (snapshot.roles || []).length,
                        esTest: false,
                        guildId: member.guild.id,
                        rolEvadido,
                    });
                } catch (e) {
                    console.error('[Evasión] No se pudo enviar la tarjeta de evasión:', e.message || e);
                }

                const lineasLog = [
                    `<@${member.id}> (ID: \`${member.id}\`) ha abandonado y entrado nuevamente al servidor.`,
                    `Se restauraron ${restaurados.length}/${(snapshot.roles || []).length} rol(es).`,
                ];
                if (nickRestaurado && snapshot.nick) lineasLog.push(`Se recuperó el apodo: ${snapshot.nick}`);
                await logAction(member, {
                    tipo: 'accion',
                    estado: 'warning',
                    nombre: 'Evasión detectada',
                    objetivoId: member.id,
                    nota: lineasLog.join('\n'),
                });
            } else if (rama === 'aceptada') {
                // Plantilla aceptada: es como abandonar, no hay castigo → solo rol sin plantilla
                if (rolSinPlantilla) {
                    try { await member.roles.add(rolSinPlantilla); } catch {}
                }
            } else if (rama === 'restaurar') {
                // Denegada 1/2, pendiente, etc.: se le devuelven sus roles y apodo
                const { restaurados, nickRestaurado } = await restaurarMiembro(member, snapshot);
                console.log(`[Evasión] ${member.user.tag} (${member.id}) reentró: ${restaurados.length} rol(es) restaurado(s)${nickRestaurado ? ' + apodo' : ''}.`);
            } else {
                // Sin registro o sin roles guardados: como hasta ahora
                if (rolSinPlantilla) {
                    try { await member.roles.add(rolSinPlantilla); } catch {}
                }
            }

            // Veto activo en la BD (cualquiera que sea la rama): se reimpone rol + mute restante
            const entry = getVetoByUser(member.id);
            if (entry) {
                const [vetoId, veto] = entry;
                const detalles = await imponerVetoVigente(member, veto);
                console.log(`[Evasión] ${member.user.tag} reentró con veto vigente ${vetoId}${detalles.length ? `: ${detalles.join(' · ')}` : ''}.`);
                await avisarVetoVigente(member.client, member, { ...veto, id: vetoId }, detalles);
            }
        } catch (e) {
            console.error(`[Evasión] Error al procesar la entrada de ${member.user && member.user.tag}:`, e.message || e);
            // Comportamiento histórico como red de seguridad
            if (rolSinPlantilla) {
                try { await member.roles.add(rolSinPlantilla); } catch {}
            }
        }
    },
};
