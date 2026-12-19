const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    MessageFlagsBitField,
} = require('discord.js');
const { savePlantilla } = require('../database/plantillas');
const { registrarTestMsg } = require('../database/testmsgs');
const { buildPlantillaCard } = require('./plantillaCard');

async function crearPlantillaTest(client, targetUserId, targetTag, targetUsername) {
    const plantillaId = `${targetUserId}_${Date.now()}`;
    const evaluacion = { pg: 'bien', mg: 'bien', bd: 'dudoso', vdm: 'bien' };

    const plantilla = {
        id: plantillaId,
        userId: targetUserId,
        userTag: targetTag,
        userName: targetUsername,
        nombre: 'Adrián Molina Carrasco',
        dni: '45678912T',
        edad: '23',
        pg: 'PG = Power Gaming. Forzar una escena forzando la física del servidor.',
        mg: 'MG = Metagaming. Usar información OOC dentro de la RP.',
        bd: 'BD = Bad Driving. Conducción antirrealista.',
        vdm: 'VDM = Vehicle Deathmatch. Atropellar con intención de matar.',
        licConducir: 'Sí',
        licArmas: 'No',
        multas: 'No',
        evaluacion,
        test: true,
    };

    savePlantilla(plantillaId, plantilla);

    const card = buildPlantillaCard(plantilla, { color: 0xfee75c });

    const fila = new ActionRowBuilder().addComponents(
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

    const canalRegistro = await client.channels.fetch(process.env.canalregistro_plantillaenviar);
    const enviado = await canalRegistro.send({
        components: [card, fila],
        flags: MessageFlagsBitField.Flags.IsComponentsV2,
        allowed_mentions: { parse: [] },
    });
    registrarTestMsg(enviado && enviado.id, canalRegistro.id, 'plantilla');

    return plantillaId;
}

module.exports = { crearPlantillaTest };
