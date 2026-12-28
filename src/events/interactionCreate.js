const { Events, MessageFlagsBitField } = require('discord.js');
const { logAction, chatNombre, resolveActionNombre, skipSuccess, actionExtra } = require('../utils/actionLog');
const { programarBorrado } = require('../utils/tempMsg');

function errorReply(interaction, text) {
    const reply = { content: text, flags: MessageFlagsBitField.Flags.Ephemeral };
    if (interaction.replied || interaction.deferred) {
        return interaction.followUp(reply).catch(() => {});
    }
    return interaction.reply(reply).catch(() => {});
}

function commandExtra(interaction) {
    try {
        if (interaction.commandName === 'veto') {
            const u = interaction.options.getUser('usuario');
            return u ? `objetivo: <@${u.id}>` : '';
        }
        if (interaction.commandName === 'tramitar') {
            const u = interaction.options.getUser('usuario');
            return u ? `CK de <@${u.id}>` : '';
        }
        if (interaction.commandName === 'resultado') {
            const u = interaction.options.getUser('usuario');
            const r = interaction.options.getString('resultado');
            if (u && r) return `<@${u.id}>: **${r}**`;
        }
        if (interaction.commandName === 'oposicion') {
            const sub = interaction.options.getSubcommand(false);
            if (sub === 'agregar') {
                const u = interaction.options.getUser('usuario');
                return u ? `agrega a <@${u.id}>` : '';
            }
            if (sub === 'estado') {
                const c = interaction.options.getString('codigo');
                return c ? `código: ${c.toUpperCase()}` : '';
            }
        }
        if (interaction.commandName === 'plantilla') {
            const objetivo = interaction.options.getString('objetivo');
            if (objetivo) {
                const limpio = objetivo.trim();
                if (/^todo$/i.test(limpio)) return 'todo';
                const m = limpio.match(/^<@!?(\d+)>$/);
                if (m) return `usuario: <@${m[1]}>`;
                if (/^\d{15,21}$/.test(limpio)) return `usuario: <@${limpio}>`;
                return `objetivo: ${limpio}`;
            }
            const u = interaction.options.getUser('usuario');
            const todo = interaction.options.getString('todo');
            if (u) return `usuario: <@${u.id}>`;
            if (todo) return 'todo';
        }
    } catch {}
    return '';
}

module.exports = {
    name: Events.InteractionCreate,
    async execute(interaction) {
        if (interaction.isAutocomplete()) {
            const command = interaction.client.commands.get(interaction.commandName);
            if (!command || typeof command.autocomplete !== 'function') return;
            try {
                await command.autocomplete(interaction);
            } catch (error) {
                console.error(error);
                await interaction.respond([]).catch(() => {});
            }
            return;
        }

        if (interaction.isChatInputCommand()) {
            const command = interaction.client.commands.get(interaction.commandName);
            if (!command) return;

            const nombre = chatNombre(interaction);
            try {
                await command.execute(interaction);
                if (!interaction.__logged) {
                    await logAction(interaction, { tipo: 'comando', estado: 'ok', nombre, extra: commandExtra(interaction) });
                }
            } catch (error) {
                console.error(error);
                await errorReply(interaction, 'Error al ejecutar el comando.');
                await logAction(interaction, { tipo: 'comando', estado: 'error', nombre });
            }
            return;
        }

        let registry = null;
        if (interaction.isStringSelectMenu()) {
            registry = interaction.client.selects;
        } else if (interaction.isButton()) {
            registry = interaction.client.buttons;
        } else if (interaction.type === 5) {
            registry = interaction.client.modals;
        }
        if (!registry) return;

        const customId = interaction.customId;

        // Se queda con el prefijo MÁS LARGO que coincida. Antes valía el primero
        // del registro, así que un id podía caer en el handler equivocado.
        let key = null;
        let handler = null;
        for (const [k, h] of registry) {
            if (!customId.startsWith(k)) continue;
            if (!key || k.length > key.length) {
                key = k;
                handler = h;
            }
        }
        if (!handler) return;

        if (customId.startsWith('plantillas_') && (interaction.isButton() || interaction.isStringSelectMenu()) && interaction.message) {
            try { programarBorrado(interaction.message); } catch {}
        }

        const nombre = resolveActionNombre(interaction, key);
        try {
            await handler.execute(interaction);
            if (!interaction.__logged && !skipSuccess(key, interaction)) {
                const rawId = customId.slice(key.length);
                const extra = actionExtra(interaction, key, rawId);
                await logAction(interaction, { tipo: 'accion', estado: 'ok', nombre, extra });
            }
        } catch (error) {
            console.error(error);
            await errorReply(interaction, 'Error al procesar.');
            let extra = '';
            try { extra = actionExtra(interaction, key, customId.slice(key.length)); } catch {}
            await logAction(interaction, { tipo: 'accion', estado: 'error', nombre, extra });
        }
    },
};
