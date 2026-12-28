const fs = require('fs');
const path = require('path');

const RUTA_PANEL = path.join(__dirname, '..', 'database', 'panelResultados.json');

// Elimina el mensaje fijado heredado de totales de plantillas (sustituido por /plantilla ver).
async function limpiarPanelResultados(client, { ruta = RUTA_PANEL } = {}) {
    let limpiados = 0;
    try {
        if (!fs.existsSync(ruta)) return { limpiados };
        let datos = null;
        try {
            datos = JSON.parse(fs.readFileSync(ruta, 'utf8'));
        } catch {}

        const entries = datos && typeof datos === 'object' && !Array.isArray(datos)
            ? Object.entries(datos)
            : [];
        for (const [canalId, info] of entries) {
            const messageId = info && info.messageId;
            if (!canalId || !messageId || !client || !client.channels) continue;
            try {
                const canal = await client.channels.fetch(canalId);
                if (!canal || !canal.messages) continue;
                const msg = await canal.messages.fetch(String(messageId));
                if (!msg) continue;
                if (typeof msg.unpin === 'function') await msg.unpin().catch(() => {});
                await msg.delete();
                limpiados++;
            } catch {}
        }

        try {
            fs.unlinkSync(ruta);
        } catch {}
        if (limpiados > 0) {
            console.log(`[Panel] Eliminado el mensaje fijado heredado de totales de plantillas (${limpiados}).`);
        }
        return { limpiados };
    } catch (e) {
        console.error('[Panel] No se pudo limpiar el panel heredado:', e && e.message ? e.message : e);
        return { limpiados, error: e && e.message ? e.message : String(e) };
    }
}

module.exports = { limpiarPanelResultados, RUTA_PANEL };
