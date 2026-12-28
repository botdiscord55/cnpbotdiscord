require('dotenv').config();
const { registrarComandos } = require('./utils/registrarComandos');

(async () => {
    try {
        console.log('Borrando comandos antiguos...');
        const res = await registrarComandos({ borrarGlobales: true });
        console.log(`${res.total} comandos desplegados correctamente.`);
        if (res.principal.length) {
            console.log(`Comandos ${res.principal.map(n => '/' + n).join(', ')} sincronizados en el servidor principal.`);
        }
    } catch (error) {
        console.error(error);
        process.exitCode = 1;
    }
})();
