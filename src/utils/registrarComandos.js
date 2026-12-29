const { REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');
const { GUILD_PRINCIPAL } = require('./servidores');

// Comandos que también deben existir en el servidor principal aunque el
// despliegue normal apunte al servidor de pruebas.
const COMANDOS_PRINCIPAL = ['veto'];
// Comandos retirados que deben quitarse del servidor principal al fusionar.
const COMANDOS_RETIRADOS = ['plantilla'];

function cargarComandos() {
    const commands = [];
    const commandsPath = path.join(__dirname, '..', 'commands');
    const commandFiles = fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'));
    for (const file of commandFiles) {
        const command = require(path.join(commandsPath, file));
        if (command && 'data' in command && !command.subcommand) {
            commands.push(command.data.toJSON());
        }
    }
    return commands;
}

async function sincronizarGuild(rest, clientId, guildId, commands, { fusionar = false, quitar = [] } = {}) {
    const route = Routes.applicationGuildCommands(clientId, guildId);
    if (!fusionar) {
        return rest.put(route, { body: commands });
    }
    const actuales = await rest.get(route);
    const nombres = new Set([...commands.map(c => c.name), ...quitar]);
    const otros = (actuales || []).filter(c => c && !nombres.has(c.name));
    return rest.put(route, { body: [...otros, ...commands] });
}

async function registrarComandos(opciones = {}) {
    const token = String(opciones.token || process.env.DISCORD_TOKEN || '').trim();
    const clientId = String(opciones.clientId || process.env.CLIENT_ID || '').trim();
    const guildId = String(opciones.guildId || process.env.GUILD_ID || '').trim();
    const guildPrincipal = String(opciones.guildPrincipal ?? GUILD_PRINCIPAL ?? '').trim();

    if (!token || !clientId || !guildId) {
        throw new Error('Faltan variables de entorno obligatorias: DISCORD_TOKEN, CLIENT_ID y GUILD_ID.');
    }

    const commands = opciones.commands || cargarComandos();
    const rest = opciones.rest || new REST({ version: '10' }).setToken(token);

    if (opciones.borrarGlobales) {
        await rest.put(Routes.applicationCommands(clientId), { body: [] });
    }

    await sincronizarGuild(rest, clientId, guildId, commands, { fusionar: false });

    let principal = [];
    if (guildPrincipal && guildPrincipal !== guildId) {
        principal = commands.filter(c => COMANDOS_PRINCIPAL.includes(c.name));
        if (principal.length) {
            await sincronizarGuild(rest, clientId, guildPrincipal, principal, { fusionar: true, quitar: COMANDOS_RETIRADOS });
        } else {
            await sincronizarGuild(rest, clientId, guildPrincipal, [], { fusionar: true, quitar: COMANDOS_RETIRADOS });
        }
    }

    return { total: commands.length, principal: principal.map(c => c.name) };
}

// Sincroniza al arrancar: los comandos de guild se actualizan solos sin tener
// que ejecutar deploy-commands.js. No bloquea el login y no borra globales.
async function sincronizarAlArrancar(opciones = {}) {
    try {
        if (!opciones.rest) {
            const token = String(process.env.DISCORD_TOKEN || '').trim();
            const clientId = String(process.env.CLIENT_ID || '').trim();
            const guildId = String(process.env.GUILD_ID || '').trim();
            if (!token || !clientId || !guildId) return null;
        }
        const res = await registrarComandos({ ...opciones, borrarGlobales: false });
        const extra = res.principal.length
            ? `; ${res.principal.map(n => '/' + n).join(', ')} en el servidor principal`
            : '';
        console.log(`[Comandos] ${res.total} comandos sincronizados automáticamente${extra}.`);
        return res;
    } catch (e) {
        console.error('[Comandos] No se pudo sincronizar automáticamente:', e.message || e);
        return null;
    }
}

module.exports = {
    COMANDOS_PRINCIPAL,
    cargarComandos,
    sincronizarGuild,
    registrarComandos,
    sincronizarAlArrancar,
};
