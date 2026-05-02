const { EmbedBuilder, ButtonBuilder, StringSelectMenuBuilder } = require('discord.js');

const COLORS = {
  primary: 0x2f6f73,
  success: 0x2f6f4e,
  warning: 0xb7791f,
  danger: 0x9b2c2c,
  neutral: 0x3f4652
};

const EMOJI_PATTERN = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu;
const SEPARATOR_PATTERN = /[━─]{5,}/g;

function cleanText(value) {
  if (typeof value !== 'string') return value;

  return value
    .replace(EMOJI_PATTERN, '')
    .replace(SEPARATOR_PATTERN, '')
    .replace(/^[ \t]+/gm, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanField(field) {
  return {
    ...field,
    name: cleanText(field.name) || '\u200b',
    value: cleanText(field.value) || '\u200b'
  };
}

function installDiscordPresentation() {
  if (EmbedBuilder.prototype.__stricklandPresentationInstalled) return;

  const originalSetTitle = EmbedBuilder.prototype.setTitle;
  EmbedBuilder.prototype.setTitle = function setTitle(title) {
    return originalSetTitle.call(this, cleanText(title));
  };

  const originalSetDescription = EmbedBuilder.prototype.setDescription;
  EmbedBuilder.prototype.setDescription = function setDescription(description) {
    return originalSetDescription.call(this, cleanText(description));
  };

  const originalAddFields = EmbedBuilder.prototype.addFields;
  EmbedBuilder.prototype.addFields = function addFields(...fields) {
    const normalized = fields.map(field => {
      if (Array.isArray(field)) return field.map(cleanField);
      return cleanField(field);
    });
    return originalAddFields.call(this, ...normalized);
  };

  const originalSetFooter = EmbedBuilder.prototype.setFooter;
  EmbedBuilder.prototype.setFooter = function setFooter(options) {
    return originalSetFooter.call(this, {
      ...options,
      text: cleanText(options?.text)
    });
  };

  const originalSetAuthor = EmbedBuilder.prototype.setAuthor;
  EmbedBuilder.prototype.setAuthor = function setAuthor(options) {
    return originalSetAuthor.call(this, {
      ...options,
      name: cleanText(options?.name)
    });
  };

  ButtonBuilder.prototype.setEmoji = function setEmoji() {
    return this;
  };

  const originalSetLabel = ButtonBuilder.prototype.setLabel;
  ButtonBuilder.prototype.setLabel = function setLabel(label) {
    return originalSetLabel.call(this, cleanText(label));
  };

  const originalAddOptions = StringSelectMenuBuilder.prototype.addOptions;
  StringSelectMenuBuilder.prototype.addOptions = function addOptions(...options) {
    const normalized = options.map(option => {
      if (Array.isArray(option)) {
        return option.map(item => ({
          ...item,
          label: cleanText(item.label),
          description: cleanText(item.description),
          emoji: undefined
        }));
      }

      return {
        ...option,
        label: cleanText(option.label),
        description: cleanText(option.description),
        emoji: undefined
      };
    });
    return originalAddOptions.call(this, ...normalized);
  };

  EmbedBuilder.prototype.__stricklandPresentationInstalled = true;
}

module.exports = {
  COLORS,
  cleanText,
  installDiscordPresentation
};
