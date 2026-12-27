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
const { createOposicion, getOposicion, deleteOposicion } = require('../database/oposiciones');
const { envGuild, varianteDeRol } = require('../utils/servidores');

async function publicarConvocatoria(client, { code, userId, userTag, fecha, hora, aceptadoPor, aceptadoPorTag, guildId }) {
    if (getOposicion(code)) {
        return { ok: false, error: `Ya existe una oposición con el código ${code}.` };
    }

    const guildResuelto = guildId
        || process.env.GUILD_ID
        || (client.guilds.cache.first() && client.guilds.cache.first().id)
        || null;
    const ctx = { guildId: guildResuelto };

    let canalOposicion = null;
    try {
        const canalId = envGuild(ctx, 'canaloposicion_pendiente');
        if (!canalId) throw new Error('canal de oposiciones no configurado');
        canalOposicion = await client.channels.fetch(canalId);
        if (!canalOposicion) throw new Error('canal de oposiciones no encontrado');
    } catch (e) {
        return { ok: false, error: `No se pudo acceder al canal de oposiciones: ${e.message}` };
    }

    const created = createOposicion({ code, guildId: guildResuelto, userId, userTag, fecha, hora, aceptadoPor, aceptadoPorTag });
    if (!created) {
        return { ok: false, error: `No se pudo crear la oposición ${code}.` };
    }

    try {
        let lastId;
        while (true) {
            const options = { limit: 100 };
            if (lastId) options.before = lastId;
            const messages = await canalOposicion.messages.fetch(options);
            if (messages.size === 0) break;
            for (const [, msg] of messages) {
                // Solo se borran mensajes del propio bot en este canal.
                if (!msg.author || msg.author.id !== client.user.id) continue;
                try { await msg.delete(); } catch {}
            }
            lastId = messages.last().id;
            if (messages.size < 100) break;
        }
    } catch {}

    const imagePath = path.join(__dirname, '..', '..', 'convocatoriasimagen.png');
    const attachment = new AttachmentBuilder(imagePath, { name: 'convocatoria.png' });

    const rolOpositor = varianteDeRol(ctx, 'rolplantilla_aceptada', 0);
    const rolAgente = envGuild(ctx, 'rolagente_cnp');
    const rolInstructor = envGuild(ctx, 'rolinstructores');
    const mencionIds = [rolOpositor, rolAgente, rolInstructor].filter(Boolean);
    const mentions = mencionIds.map(id => `<@&${id}>`);

    try {
        await canalOposicion.send({
            content: mentions.join(' '),
            allowedMentions: { parse: [], roles: mencionIds },
        });
    } catch (e) {
        deleteOposicion(code);
        return { ok: false, error: `No se pudo publicar la convocatoria: ${e.message}` };
    }

    const container = new ContainerBuilder()
        .setAccentColor(0x2b2d31)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('**CONVOCATORIA OFICIAL DE OPOSICIONES A LA POLICÍA NACIONAL**\n*Cuerpo Nacional de Policía – Proceso Selectivo*')
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                'Se informa a todos los opositores que las **oposiciones** para el ingreso al **Cuerpo Nacional de Policía** se celebrará el siguiente día:'
            )
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `> 🗓️ **Fecha:** ${fecha}\n> 🕕 **Hora:** ${hora}`
            )
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
        )
        .addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems(
                new MediaGalleryItemBuilder().setURL('attachment://convocatoria.png')
            )
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `- Para obtener una **calificación extraordinaria**, deberá estudiar todo el temario que se encuentra en <#${envGuild(ctx, 'canalmaterial_estudio')}>.`
            )
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '**🧰 EQUIPAMIENTO NECESARIO PARA LA PRUEBA:**\n' +
                'Todos los opositores deberán contar con el siguiente material reglamentario:\n' +
                '> • **Glock 17** con sus cargadores.\n' +
                '> • **Táser** X26.\n' +
                '> • Un par de **grilletes**.\n' +
                '> • **Porra** reglamentaria.\n' +
                '> • **Spray de pimienta**.'
            )
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '**CONFIRMACIÓN DE ASISTENCIA:**\n\n' +
                `> • Los opositores <@&${rolOpositor}> que asistan reaccionen a: 🖐️\n` +
                `> • Los instructores <@&${rolInstructor}> que asistan reaccionen a: 👮\n` +
                `> • Los que no sean opositores <@&${rolAgente}> que asistan reaccionen a: 🚓\n` +
                '-# Quien reaccione como asistente y no asista, perderá su rol de Plantilla Aceptada.'
            )
        )
        .addSeparatorComponents(
            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large)
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '¡Mucha suerte a todos! ¡Demuestren su valía y compromiso con el **Cuerpo Nacional de Policía**!'
            )
        );

    let sentMsg;
    try {
        sentMsg = await canalOposicion.send({
            components: [container],
            files: [attachment],
            flags: MessageFlagsBitField.Flags.IsComponentsV2,
            allowedMentions: { parse: [], roles: mencionIds },
        });
    } catch (e) {
        deleteOposicion(code);
        return { ok: false, error: `No se pudo publicar la convocatoria: ${e.message}` };
    }

    try {
        await sentMsg.react('🖐️');
        await sentMsg.react('👮');
        await sentMsg.react('🚓');
    } catch {}

    return { ok: true, code };
}

module.exports = { publicarConvocatoria };
