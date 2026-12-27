// Envía al canal de prueba todas las respuestas, mensajes y embeds del bot
// para revisarlos en Discord. Usa el catálogo de src/utils/mensajes.json.
const fs = require('fs');
const path = require('path');
const {
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    StringSelectMenuBuilder,
    EmbedBuilder,
    MessageFlagsBitField,
} = require('discord.js');
const { CANAL_LOGS_TEST } = require('./logsEnviar');
const { registrarTestMsg } = require('../database/testmsgs');

const CATALOGO = path.join(__dirname, 'mensajes.json');

const ESTILOS = {
    primario: ButtonStyle.Primary,
    secundario: ButtonStyle.Secondary,
    exito: ButtonStyle.Success,
    peligro: ButtonStyle.Danger,
    enlace: ButtonStyle.Link,
};

function colorHex(hex) {
    const limpio = String(hex || '').replace('#', '');
    const n = parseInt(limpio, 16);
    return Number.isFinite(n) ? n : 0x5865f2;
}

function botonDe(b, id) {
    const estilo = ESTILOS[b.style] || ButtonStyle.Secondary;
    const boton = new ButtonBuilder().setCustomId(id).setStyle(estilo).setLabel(b.label || 'Botón');
    if (b.emoji) boton.setEmoji(b.emoji);
    if (!b.url) boton.setDisabled(true);
    else boton.setURL(b.url);
    return boton;
}

function filaDeBotones(botones, idBase) {
    if (!botones || !botones.length) return null;
    const row = new ActionRowBuilder();
    botones.forEach((b, i) => row.addComponents(botonDe(b, `${idBase}_btn${i}`)));
    return row;
}

function menuDe(menu, idBase) {
    if (!menu || !menu.activo) return null;
    const opciones = String(menu.opciones || '')
        .split('\n')
        .map(o => o.trim())
        .filter(Boolean)
        .slice(0, 25)
        .map((label, i) => ({ label: label.slice(0, 100), value: `op${i}` }));
    if (!opciones.length) return null;
    return new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
            .setCustomId(`${idBase}_menu`)
            .setPlaceholder(String(menu.placeholder || 'Selecciona una opción').slice(0, 150))
            .setOptions(opciones)
            .setDisabled(true)
    );
}

function construirContenedor(m, indice) {
    const idBase = `msgtest_${indice}`;
    const container = new ContainerBuilder().setAccentColor(colorHex(m.color));

    for (const bloque of m.bloques || []) {
        if (bloque.tipo === 'texto' && bloque.texto) {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(bloque.texto.slice(0, 4000)));
        } else if (bloque.tipo === 'separador') {
            container.addSeparatorComponents(
                new SeparatorBuilder()
                    .setDivider(true)
                    .setSpacing(bloque.tamano === 'grande' ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small)
            );
        }
        // Las imágenes usan rutas locales: no se pueden enviar desde aquí.
    }

    if (!(m.bloques || []).length) {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent('-# (mensaje sin texto)'));
    }

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${m.id}`));

    const fila = filaDeBotones(m.botones, idBase);
    if (fila) container.addActionRowComponents(fila);
    const menu = menuDe(m.menu, idBase);
    if (menu) container.addActionRowComponents(menu);

    return { components: [container], flags: MessageFlagsBitField.Flags.IsComponentsV2 };
}

function construirClasico(m, indice) {
    const idBase = `msgtest_${indice}`;
    const e = m.embed || {};
    const embed = new EmbedBuilder().setColor(colorHex(e.color));
    if (e.title) embed.setTitle(e.title);
    if (e.description) embed.setDescription(e.description);
    if (e.authorName) embed.setAuthor({ name: e.authorName });
    if (e.footer) embed.setFooter({ text: e.footer });
    if (e.timestamp) embed.setTimestamp();

    const payload = { embeds: [embed], content: `-# ${m.id}` };
    const fila = filaDeBotones(m.botones, idBase);
    if (fila) payload.components = [fila];
    return payload;
}

function construirMensaje(m, indice) {
    return m.tipo === 'clasico' ? construirClasico(m, indice) : construirContenedor(m, indice);
}

// Busca un canal llamado "test" o "pruebas" en el servidor.
function buscarCanalTest(client) {
    const guild = client.guilds.cache.first();
    if (!guild) return null;
    const canal = guild.channels.cache.find(c =>
        c.isTextBased && c.isTextBased() && /^(test|pruebas|mensajes-test|test-mensajes)$/i.test(c.name)
    );
    return canal ? canal.id : null;
}

// Envía todas las respuestas del catálogo. Devuelve cuántas se enviaron.
async function enviarMensajesTest(client, { canalId, filtro, pausa = 900 } = {}) {
    const destino = canalId || buscarCanalTest(client) || CANAL_LOGS_TEST;
    const canal = await client.channels.fetch(destino);
    if (!canal) throw new Error(`no encuentro el canal ${destino}`);

    const catalogo = JSON.parse(fs.readFileSync(CATALOGO, 'utf8'));
    const patron = filtro ? new RegExp(String(filtro).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
    const lista = (catalogo.mensajes || []).filter(m =>
        !patron || patron.test(m.id) || patron.test(m.nombre || '')
    );

    const resultado = { canal: destino, total: lista.length, enviados: 0, fallidos: [] };
    for (let i = 0; i < lista.length; i++) {
        const m = lista[i];
        try {
            const enviado = await canal.send(construirMensaje(m, i));
            if (enviado && enviado.id) registrarTestMsg(enviado.id, destino, 'mensaje');
            resultado.enviados++;
        } catch (e) {
            resultado.fallidos.push({ id: m.id, error: e.message });
        }
        if (i < lista.length - 1) await new Promise(r => setTimeout(r, pausa));
    }
    return resultado;
}

module.exports = { enviarMensajesTest, buscarCanalTest, construirMensaje, CATALOGO };
