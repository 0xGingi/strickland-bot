const { EmbedBuilder } = require('discord.js');
const database = require('../database');
const EventHandlers = require('../utils/eventHandlers');
const EventSchedule = require('../utils/EventSchedule');
const { COLORS } = require('../utils/DiscordPresentation');

class StatusCommand {
    static async handleStatusCommand(interaction) {
        try {
            const guildName = interaction.guild ? interaction.guild.name : "this server";
            const client = interaction.client;

            const serverCount = client.guilds.cache.size;
            const userCount = client.users.cache.size;

            let currentEventInfo = "No upcoming event";
            try {
                const event = await EventHandlers.getUpcomingEvent();
                if (event) {
                    const schedule = EventSchedule.formatSchedule(event);
                    currentEventInfo = `${event.Event}\n${schedule.compact}`;
                }
            } catch (err) {
                console.error('Error fetching event for status:', err);
            }

            let predictionStats = { total: 0, gpt: 0, claude: 0 };
            try {
                const stats = await database.query(`
                    SELECT
                        COUNT(*) as total,
                        SUM(CASE WHEN model_used = 'gpt' THEN 1 ELSE 0 END) as gpt,
                        SUM(CASE WHEN model_used = 'claude' THEN 1 ELSE 0 END) as claude
                    FROM stored_predictions
                    WHERE created_at > datetime('now', '-30 days')
                `);
                if (stats?.[0]) {
                    predictionStats = stats[0];
                }
            } catch (err) {
                console.error('Error fetching prediction stats:', err);
            }

            const infoEmbed = new EmbedBuilder()
                .setColor(COLORS.primary)
                .setTitle('Strickland Bot Status')
                .setDescription([
                    `**Server:** ${guildName}`,
                    "UFC event tracking, fighter research, fight predictions, betting lines, and model performance."
                ].join('\n'))
                .addFields(
                    {
                        name: 'Runtime',
                        value: [
                            `**Status:** Online`,
                            `**Servers:** ${serverCount}`,
                            `**Users:** ${userCount}`,
                            `**Version:** 2.0.0`
                        ].join('\n'),
                        inline: true
                    },
                    {
                        name: 'Current Event',
                        value: currentEventInfo,
                        inline: true
                    },
                    {
                        name: 'Last 30 Days',
                        value: [
                            `**Total Predictions:** ${predictionStats.total || 0}`,
                            `**GPT Predictions:** ${predictionStats.gpt || 0}`,
                            `**Claude Predictions:** ${predictionStats.claude || 0}`
                        ].join('\n'),
                        inline: true
                    },
                    {
                        name: 'Coverage',
                        value: [
                            '- GPT Latest and Claude Opus Latest via NanoGPT',
                            '- Current UFC event cards and schedules',
                            '- Fighter statistics from UFCStats',
                            '- Odds and market analysis',
                            '- Read-only X recent search for fight updates'
                        ].join('\n'),
                        inline: false
                    },
                    {
                        name: 'Useful Commands',
                        value: [
                            '- `/upcoming` shows the next UFC card',
                            '- `/predict` generates fight analysis',
                            '- `/model` switches GPT or Claude',
                            '- `/stats` shows performance data',
                            '- `/news` checks recent X fight updates'
                        ].join('\n'),
                        inline: false
                    }
                )
                .setFooter({
                    text: 'Strickland Bot | UFC prediction and research assistant'
                })
                .setTimestamp();

            await interaction.editReply({
                embeds: [infoEmbed]
            });
        } catch (error) {
            console.error('Error handling status command:', error);
            try {
                await interaction.editReply({
                    content: 'An error occurred while fetching bot status. Please try again later.',
                    ephemeral: true
                });
            } catch (replyError) {
                console.error("Failed to send error reply for status command:", replyError);
            }
        }
    }
}

module.exports = StatusCommand;
