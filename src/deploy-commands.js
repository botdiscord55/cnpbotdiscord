require('dotenv').config();
const { REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');
const { GUILD_PRINCIPAL } = require('./utils/servidores');

const commands = [];
const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'));

for (const file of commandFiles) {
    const command = require(path.join(commandsPath, file));
    if ('data' in command && !command.subcommand) {
        commands.push(command.data.toJSON());
    }
}

const DISCORD_TOKEN = (process.env.DISCORD_TOKEN || '').trim();
const CLIENT_ID = (process.env.CLIENT_ID || '').trim();
const GUILD_ID = (process.env.GUILD_ID || '').trim();

if (!DISCORD_TOKEN || !CLIENT_ID || !GUILD_ID) {
    console.error('[Deploy] Faltan variables de entorno obligatorias: DISCORD_TOKEN, CLIENT_ID y GUILD_ID.');
    process.exit(1);
}

const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);

(async () => {
    try {
        console.log('Borrando comandos antiguos...');

        await rest.put(
            Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
            { body: [] },
        );

        await rest.put(
            Routes.applicationCommands(CLIENT_ID),
            { body: [] },
        );

        console.log(`Desplegando ${commands.length} comandos en el servidor ${GUILD_ID}...`);

        const data = await rest.put(
            Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
            { body: commands },
        );

        console.log(`${data.length} comandos desplegados correctamente.`);

        // El servidor principal debe tener /veto y /plantilla aunque los comandos
        // se desplieguen en el servidor de pruebas. Se fusiona con los comandos
        // actuales para no borrar los que ya existan allí.
        const sincronizar = commands.filter(c => c.name === 'veto' || c.name === 'plantilla');
        if (sincronizar.length && GUILD_PRINCIPAL && GUILD_PRINCIPAL !== GUILD_ID) {
            const nombres = new Set(sincronizar.map(c => c.name));
            const actuales = await rest.get(
                Routes.applicationGuildCommands(CLIENT_ID, GUILD_PRINCIPAL),
            );
            const otros = actuales.filter(c => !nombres.has(c.name));
            await rest.put(
                Routes.applicationGuildCommands(CLIENT_ID, GUILD_PRINCIPAL),
                { body: [...otros, ...sincronizar] },
            );
            console.log(`Comandos ${sincronizar.map(c => '/' + c.name).join(', ')} sincronizados en el servidor principal.`);
        }
    } catch (error) {
        console.error(error);
        process.exitCode = 1;
    }
})();
