class EventSchedule {
  static ZONES = [
    { label: 'ET (New York)', timeZone: 'America/New_York' },
    { label: 'Australia Eastern (Sydney/Melbourne)', timeZone: 'Australia/Sydney' },
    { label: 'Australia Western (Perth)', timeZone: 'Australia/Perth' }
  ];

  static getEventDateTime(event) {
    const rawDateTime = event?.main_card_time || event?.event_time || event?.prelims_time;
    if (!rawDateTime) return null;

    if (event?.Date && !/\d{4}-\d{2}-\d{2}/.test(String(rawDateTime))) {
      const combined = new Date(`${event.Date} ${rawDateTime}`);
      if (!Number.isNaN(combined.getTime())) return combined;
    }

    const parsed = new Date(rawDateTime);
    if (!Number.isNaN(parsed.getTime())) return parsed;

    return null;
  }

  static getKnownSchedule(event) {
    const eventName = String(event?.Event || '').toLowerCase();
    const city = String(event?.City || '').toLowerCase();
    const date = event?.Date;

    if (
      date === '2026-05-02' &&
      city === 'perth' &&
      eventName.includes('della maddalena') &&
      eventName.includes('prates')
    ) {
      return {
        prelims: new Date('2026-05-02T08:00:00Z'),
        mainCard: new Date('2026-05-02T11:00:00Z'),
        source: 'known_event_schedule'
      };
    }

    return null;
  }

  static buildDateTime(event, rawDateTime) {
    if (!rawDateTime) return null;

    if (event?.Date && !/\d{4}-\d{2}-\d{2}/.test(String(rawDateTime))) {
      const combined = new Date(`${event.Date} ${rawDateTime}`);
      if (!Number.isNaN(combined.getTime())) return combined;
    }

    const parsed = new Date(rawDateTime);
    if (!Number.isNaN(parsed.getTime())) return parsed;

    return null;
  }

  static getScheduleTimes(event) {
    const prelims = this.buildDateTime(event, event?.prelims_time);
    const mainCard = this.buildDateTime(event, event?.main_card_time || event?.event_time);

    if (prelims || mainCard) {
      return {
        prelims,
        mainCard,
        source: 'event_record'
      };
    }

    const known = this.getKnownSchedule(event);
    if (known) return known;

    const single = this.getEventDateTime(event);
    return single ? { mainCard: single, source: 'single_time' } : null;
  }

  static formatInZone(date, timeZone) {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short'
    }).format(date);
  }

  static formatSchedule(event) {
    const scheduleTimes = this.getScheduleTimes(event);

    if (!scheduleTimes) {
      const date = event?.Date || 'TBA';
      return {
        source: date,
        lines: [`Date: ${date}`, 'Times: TBA'],
        compact: `Date: ${date}\n\nTimes: TBA`
      };
    }

    const sections = [];

    if (scheduleTimes.prelims) {
      sections.push([
        'Prelims',
        ...this.ZONES.map(zone => (
          `${zone.label}: ${this.formatInZone(scheduleTimes.prelims, zone.timeZone)}`
        ))
      ].join('\n'));
    }

    if (scheduleTimes.mainCard) {
      sections.push([
        'Main Card',
        ...this.ZONES.map(zone => (
          `${zone.label}: ${this.formatInZone(scheduleTimes.mainCard, zone.timeZone)}`
        ))
      ].join('\n'));
    }

    const compact = sections.join('\n\n');

    return {
      source: scheduleTimes.source,
      lines: compact.split('\n'),
      compact
    };
  }
}

module.exports = EventSchedule;
