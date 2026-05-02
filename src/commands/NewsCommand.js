const { EmbedBuilder } = require('discord.js');
const database = require('../database');
const FightNewsMonitor = require('../utils/FightNewsMonitor');
const EventSchedule = require('../utils/EventSchedule');
const EventHandlers = require('../utils/eventHandlers');
const { COLORS } = require('../utils/DiscordPresentation');

class NewsCommand {
  static async handleNewsCommand(interaction) {
    try {
      const event = await EventHandlers.getUpcomingEvent();
      if (!event) {
        await interaction.editReply({
          content: 'No upcoming UFC event found.',
          ephemeral: true
        });
        return;
      }

      const fights = await database.getEventFights(event.Event);
      const news = await FightNewsMonitor.getUpcomingFightNews(event, fights);
      const schedule = EventSchedule.formatSchedule(event);

      const embed = new EmbedBuilder()
        .setColor(news.apiError ? COLORS.warning : COLORS.primary)
        .setTitle(`Fight Updates | ${event.Event}`)
        .setDescription([
          `**Status:** ${news.summary}`,
          '',
          '**Schedule**',
          schedule.compact,
          '',
          news.cached
            ? `Cached until ${new Date(news.cacheExpiresAt).toLocaleString()}`
            : `Fetched ${new Date(news.fetchedAt || Date.now()).toLocaleString()}`
        ].join('\n'))
        .setFooter({
          text: 'Read-only X recent search | Verify material changes with official sources'
        })
        .setTimestamp();

      if (!news.configured) {
        embed.addFields({
          name: 'Configuration Required',
          value: 'Set `X_BEARER_TOKEN` in `.env` to enable recent fight update monitoring.',
          inline: false
        });
      } else if (news.apiError) {
        embed.addFields({
          name: 'X API Access Issue',
          value: [
            news.setupHint,
            news.rawTitle ? `X response: ${news.rawTitle}` : null,
            news.rawDetail || null,
            news.registrationUrl ? `[Developer Project setup](${news.registrationUrl})` : null
          ].filter(Boolean).join('\n'),
          inline: false
        });
      } else if (news.updates.length === 0) {
        embed.addFields({
          name: 'No Updates Found',
          value: [
            'No high-signal recent posts matched this event after filtering spam, unrelated replies, and generic UFC chatter.',
            '',
            `Query used: \`${news.query?.slice(0, 220)}${news.query?.length > 220 ? '...' : ''}\``
          ].join('\n'),
          inline: false
        });
      } else {
        const grouped = news.grouped || FightNewsMonitor.groupUpdates(news.updates);
        const orderedGroups = ['Fight Status', 'Weigh-In', 'Schedule', 'Official Updates', 'Coverage'];
        embed.addFields({
          name: 'Key Signals',
          value: this.formatKeySignals(grouped),
          inline: false
        });

        orderedGroups
          .filter(group => grouped[group]?.length)
          .slice(0, 4)
          .forEach(group => {
            const items = grouped[group].slice(0, 3).map(update => this.formatUpdate(update));
            embed.addFields({
              name: group,
              value: items.join('\n\n'),
              inline: false
            });
          });

        embed.addFields({
          name: 'Search Notes',
          value: [
            `${news.updates.length} item(s) shown after relevance filtering.`,
            news.cached ? 'Using cached X results.' : 'Fresh X search result.',
            'Posts are not endorsements; verify important fight changes with official sources.'
          ].join('\n'),
          inline: false
        });
      }

      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error('Error handling news command:', error.response?.data || error);
      await interaction.editReply({
        content: 'Error fetching recent fight updates. Check X API access and try again later.',
        ephemeral: true
      });
    }
  }

  static formatUpdate(update) {
    const source = update.trusted ? `Tracked source: @${update.username}` : `Source: @${update.username}`;
    const time = new Date(update.createdAt).toLocaleString();
    const text = this.summarizeText(update.text);

    return [
      `**${source}**`,
      text,
      `[Open on X](${update.url}) | Posted ${time}`
    ].filter(Boolean).join('\n');
  }

  static formatKeySignals(grouped) {
    const lines = [];

    if (grouped['Fight Status']?.length) {
      lines.push(`Fight status: ${grouped['Fight Status'].length} possible status update(s).`);
    }

    if (grouped['Weigh-In']?.length) {
      lines.push(`Weigh-in: ${grouped['Weigh-In'].length} relevant weigh-in item(s).`);
    }

    if (grouped['Schedule']?.length) {
      lines.push(`Schedule: ${grouped['Schedule'].length} timing item(s), including start-time mentions.`);
    }

    if (grouped['Official Updates']?.length) {
      lines.push(`Official updates: ${grouped['Official Updates'].length} official-source mention(s).`);
    }

    if (grouped['Coverage']?.length) {
      lines.push(`Coverage: ${grouped['Coverage'].length} media coverage item(s).`);
    }

    return lines.length ? lines.join('\n') : 'No critical fight-status signals found. Showing the most relevant event mentions.';
  }

  static summarizeText(text) {
    const cleaned = String(text)
      .replace(/https?:\/\/\S+/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (cleaned.length <= 260) return cleaned;
    return `${cleaned.slice(0, 257)}...`;
  }
}

module.exports = NewsCommand;
