const {
    ContainerBuilder,
    TextDisplayBuilder,
    MessageFlagsBitField,
} = require('discord.js');

module.exports = [
    {
        customId: 'modal_sugerencia_oposicion_',
        execute: async (interaction) => {
            const sugerencia = String(interaction.fields.getTextInputValue('sugerencia') || '').slice(0, 3000);
            const userId = interaction.user.id;
            const nickname = String((interaction.member && interaction.member.nickname) || interaction.user.username).slice(0, 100);

            try {
                const owner = await interaction.client.users.fetch(process.env.duenio_delbot);

                const dmContainer = new ContainerBuilder()
                    .setAccentColor(0xfee75c)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`### 💡 NUEVA SUGERENCIA`)
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(
                            `**De:** ${nickname} (<@${userId}>)\n\n` +
                            `> ${sugerencia.replace(/\n/g, '\n> ')}`
                        )
                    );

                await owner.send({
                    components: [dmContainer],
                    flags: MessageFlagsBitField.Flags.IsComponentsV2,
                    allowedMentions: { parse: [] },
                });
            } catch {}

            const confirmContainer = new ContainerBuilder()
                .setAccentColor(0x81c784)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(`> <:${process.env.emoji_greentick}> Tu sugerencia ha sido enviada al propietario del bot.`)
                );
            await interaction.reply({
                components: [confirmContainer],
                flags: MessageFlagsBitField.Flags.IsComponentsV2 | MessageFlagsBitField.Flags.Ephemeral,
                allowedMentions: { parse: [] },
            });
        },
    },
];
