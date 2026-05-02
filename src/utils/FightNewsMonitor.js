const axios = require('axios');
const database = require('../database');

class FightNewsMonitor {
  static BASE_URL = 'https://api.x.com/2/tweets/search/recent';
  static CACHE_MINUTES = 20;
  static MAX_RESULTS = 25;
  static MAX_QUERY_LENGTH = 512;

  static TRUSTED_HANDLES = [
    'ufc',
    'ufcstats',
    'espnmma',
    'mmafighting',
    'bokamotoespn',
    'marc_raimondi',
    'marceldorff',
    'aaronbronsteter',
    'mikebohn',
    'johnmorgan_mma',
    'mmajunkie',
    'jedigoodman',
    'bigmarcel24',
    'fullviolence',
    'mmaorbit',
    'mmauncensored__'
  ];

  static ALERT_PATTERNS = [
    { type: 'Fight Status', pattern: /\b(cancelled|canceled|fight off|bout off|scrapped|postponed|withdrawn|pulls out|out of|replacement|replaced by|new opponent)\b/i },
    { type: 'Weigh-In', pattern: /\b(missed weight|weigh-?in|catchweight|weighs in|scale|overweight)\b/i },
    { type: 'Schedule', pattern: /\b(start time|main card|prelims|early prelims|time change|moved to|broadcast|timezone|time zone|ET|PT|GMT|BST)\b/i },
    { type: 'Medical/Injury', pattern: /\b(injury|injured|illness|medical|hospital|visa|travel issue)\b/i },
    { type: 'Official Update', pattern: /\b(official|announced|confirmed|statement|per ufc)\b/i }
  ];

  static NOISE_PATTERNS = [
    /\b(promo|discount|sale|\$[0-9]+ off|expires at midnight)\b/i,
    /\b(volume spike|someone knows something|bullish|bearish|#tes)\b/i,
    /\b(bet|bets|betting|sportsbook|gambling|wager|wagers|parlay|odds)\b/i,
    /\b(prediction|predictions|predicts|hot take|youtube)\b/i,
    /\b\w+=\d+(,\d+)*\b/i,
    /\b(khamzat|chimaev|sean strickland|sstricklandmma)\b/i
  ];

  static buildSearchQuery(event, fights = []) {
    const eventTerms = [
      event?.Event ? this.quoteTerm(event.Event) : null,
      this.extractUfcNumber(event?.Event),
      this.buildLocationTag(event),
      this.buildMainEventTerm(fights)
    ].filter(Boolean);

    const fighterTerms = fights
      .slice(0, 4)
      .flatMap(fight => [fight.fighter1, fight.fighter2])
      .filter(Boolean)
      .map(name => this.quoteTerm(name));

    const updateTerms = [
      'cancelled',
      'canceled',
      'withdrawn',
      'replacement',
      '"missed weight"',
      '"weigh-in"',
      'catchweight',
      '"start time"',
      '"event time"',
      '"what time"',
      '"fight time"',
      'prelims',
      '"main card"',
      'AEST',
      'AEDT',
      'Perth',
      'injury',
      'visa'
    ];

    let coreTermList = [...eventTerms, ...fighterTerms].filter(Boolean).slice(0, 10);
    const alertTerms = updateTerms.join(' OR ');
    let query = this.composeQuery(coreTermList, alertTerms);

    while (query.length > this.MAX_QUERY_LENGTH && coreTermList.length > eventTerms.length) {
      coreTermList = coreTermList.slice(0, -1);
      query = this.composeQuery(coreTermList, alertTerms);
    }

    return query;
  }

  static extractUfcNumber(eventName = '') {
    const match = eventName.match(/\bUFC\s*\d+\b/i);
    return match ? this.quoteTerm(match[0]) : null;
  }

  static quoteTerm(term) {
    return `"${String(term).replace(/"/g, '\\"')}"`;
  }

  static buildLocationTag(event) {
    const city = event?.City || event?.city;
    if (!city) return null;
    return `#UFC${String(city).replace(/[^a-z0-9]/gi, '')}`;
  }

  static buildMainEventTerm(fights = []) {
    const main = fights[0];
    if (!main?.fighter1 || !main?.fighter2) return null;
    const last1 = this.lastName(main.fighter1);
    const last2 = this.lastName(main.fighter2);
    return this.quoteTerm(`${last1} ${last2}`);
  }

  static lastName(name = '') {
    const parts = String(name).trim().split(/\s+/);
    return parts[parts.length - 1] || name;
  }

  static composeQuery(coreTerms, alertTerms) {
    return `(${coreTerms.join(' OR ')}) (${alertTerms}) -is:retweet lang:en`;
  }

  static async getUpcomingFightNews(event, fights = [], options = {}) {
    if (!process.env.X_BEARER_TOKEN) {
      return {
        configured: false,
        updates: [],
        summary: 'X_BEARER_TOKEN is not configured.'
      };
    }

    const query = options.query || this.buildSearchQuery(event, fights);
    const cacheKey = `x_recent:v2:${Buffer.from(query).toString('base64url')}`;

    if (!options.forceRefresh) {
      const cached = await database.getFightNewsCache(cacheKey);
      if (cached?.data) {
        return { ...cached.data, cached: true, cacheExpiresAt: cached.expiresAt };
      }
    }

    let response;
    try {
      response = await axios.get(this.BASE_URL, {
        headers: {
          Authorization: `Bearer ${process.env.X_BEARER_TOKEN}`
        },
        params: {
          query,
          max_results: this.MAX_RESULTS,
          sort_order: 'recency',
          'tweet.fields': 'created_at,author_id,public_metrics,entities',
          expansions: 'author_id',
          'user.fields': 'name,username,verified,verified_type'
        }
      });
    } catch (error) {
      return this.normalizeApiError(error, query);
    }

    const result = this.normalizeSearchResponse(response.data, query, event, fights);
    const expiresAt = new Date(Date.now() + this.CACHE_MINUTES * 60 * 1000);
    await database.storeFightNewsCache(cacheKey, result, expiresAt);

    return result;
  }

  static normalizeApiError(error, query) {
    const status = error.response?.status;
    const data = error.response?.data;
    const reason = data?.reason;

    let summary = 'X recent search is unavailable right now.';
    let setupHint = 'Check the X bearer token and API access level.';

    if (status === 401) {
      summary = 'X rejected the bearer token.';
      setupHint = 'Regenerate the bearer token for the X developer app and update `X_BEARER_TOKEN`.';
    } else if (status === 403 && reason === 'client-not-enrolled') {
      summary = 'X rejected this app because it is not attached to an enrolled developer Project.';
      setupHint = 'Create or select an X developer Project, attach this App to it, enable API v2 access, then use that App bearer token.';
    } else if (status === 403) {
      summary = 'X rejected this app for the recent search endpoint.';
      setupHint = 'Confirm the developer app has the required X API access tier for recent search.';
    } else if (status === 429) {
      summary = 'X recent search rate limit has been reached.';
      setupHint = 'Wait for the rate limit window to reset or reduce `/news` usage.';
    }

    return {
      configured: true,
      apiError: true,
      status,
      reason,
      query,
      fetchedAt: new Date().toISOString(),
      updates: [],
      summary,
      setupHint,
      rawTitle: data?.title,
      rawDetail: data?.errors?.[0]?.message || data?.detail,
      registrationUrl: data?.registration_url
    };
  }

  static normalizeSearchResponse(payload, query, event = {}, fights = []) {
    const usersById = new Map((payload.includes?.users || []).map(user => [user.id, user]));
    const updates = (payload.data || []).map(tweet => {
      const author = usersById.get(tweet.author_id);
      const categories = this.classifyText(tweet.text);
      const trusted = author ? this.TRUSTED_HANDLES.includes(author.username.toLowerCase()) : false;
      const relevance = this.scoreRelevance(tweet.text, event, fights, categories, trusted);

      return {
        id: tweet.id,
        text: tweet.text,
        createdAt: tweet.created_at,
        authorName: author?.name || 'Unknown',
        username: author?.username || 'unknown',
        trusted,
        categories,
        relevance,
        bucket: this.getUpdateBucket(categories, tweet.text),
        metrics: tweet.public_metrics || {},
        url: author?.username ? `https://x.com/${author.username}/status/${tweet.id}` : `https://x.com/i/web/status/${tweet.id}`
      };
    });

    const priorityUpdates = updates
      .filter(update => update.relevance.score >= 3)
      .filter(update => update.categories.length > 0 || update.trusted)
      .filter(update => !update.relevance.hardNoise)
      .filter(update => update.relevance.hasEventContext)
      .sort((a, b) => {
        if (a.trusted !== b.trusted) return a.trusted ? -1 : 1;
        if (b.relevance.score !== a.relevance.score) return b.relevance.score - a.relevance.score;
        return new Date(b.createdAt) - new Date(a.createdAt);
      })
      .slice(0, 8);

    const grouped = this.groupUpdates(priorityUpdates);

    return {
      configured: true,
      query,
      fetchedAt: new Date().toISOString(),
      updates: priorityUpdates,
      grouped,
      summary: this.buildSummary(priorityUpdates)
    };
  }

  static scoreRelevance(text, event, fights, categories, trusted) {
    const lower = text.toLowerCase();
    let score = trusted ? 4 : 0;
    const reasons = [];
    let hardNoise = false;
    let hasEventContext = trusted;

    if (this.NOISE_PATTERNS.some(pattern => pattern.test(text))) {
      score -= 5;
      reasons.push('noise');
      hardNoise = true;
    }

    const eventName = event?.Event || '';
    if (eventName && lower.includes(eventName.toLowerCase())) {
      score += 5;
      reasons.push('event name');
      hasEventContext = true;
    }

    const city = event?.City || event?.city;
    if (city && lower.includes(city.toLowerCase())) {
      score += 2;
      reasons.push('location');
      hasEventContext = true;
    }

    if (city && lower.includes(`#ufc${String(city).toLowerCase().replace(/[^a-z0-9]/g, '')}`)) {
      score += 4;
      reasons.push('event hashtag');
      hasEventContext = true;
    }

    const main = fights[0];
    if (main?.fighter1 && main?.fighter2) {
      const mainLastNames = [this.lastName(main.fighter1), this.lastName(main.fighter2)]
        .map(name => name.toLowerCase());
      const matchedMainNames = mainLastNames.filter(name => lower.includes(name));
      if (matchedMainNames.length === 2) {
        score += 5;
        reasons.push('main event');
        hasEventContext = true;
      }
    }

    const matchedFighters = new Set();
    fights.slice(0, 10).forEach(fight => {
      [fight.fighter1, fight.fighter2].filter(Boolean).forEach(name => {
        const loweredName = name.toLowerCase();
        const lastName = this.lastName(name).toLowerCase();
        if (lower.includes(loweredName) || (lastName.length > 4 && lower.includes(lastName))) {
          matchedFighters.add(name);
        }
      });
    });
    if (matchedFighters.size > 0) {
      score += Math.min(4, matchedFighters.size);
      reasons.push(`${matchedFighters.size} fighter match${matchedFighters.size === 1 ? '' : 'es'}`);
      if (matchedFighters.size >= 2) hasEventContext = true;
    }

    if (categories.includes('Schedule')) score += 2;
    if (categories.includes('Fight Status') || categories.includes('Medical/Injury')) score += 3;
    if (categories.includes('Weigh-In')) score += 3;
    if (categories.includes('Official Update')) score += 2;

    if (/\b\d{1,2}(:\d{2})?\s?(am|pm|et|pt|bst|aest|aedt|gmt|utc)\b/i.test(text)) {
      score += 2;
      reasons.push('time mention');
    }

    return { score, reasons: [...new Set(reasons)], hardNoise, hasEventContext };
  }

  static getUpdateBucket(categories, text) {
    if (categories.includes('Fight Status') || categories.includes('Medical/Injury')) return 'Fight Status';
    if (categories.includes('Weigh-In')) return 'Weigh-In';
    if (categories.includes('Schedule')) return 'Schedule';
    if (categories.includes('Official Update')) return 'Official Updates';
    if (/\bpreview|breakdown|watch along|coverage\b/i.test(text)) return 'Coverage';
    return 'Other Mentions';
  }

  static groupUpdates(updates) {
    return updates.reduce((groups, update) => {
      if (!groups[update.bucket]) groups[update.bucket] = [];
      groups[update.bucket].push(update);
      return groups;
    }, {});
  }

  static classifyText(text) {
    return this.ALERT_PATTERNS
      .filter(({ pattern }) => pattern.test(text))
      .map(({ type }) => type);
  }

  static buildSummary(updates) {
    if (updates.length === 0) {
      return 'No high-signal recent X updates matched this event.';
    }

    const trustedCount = updates.filter(update => update.trusted).length;
    const categories = [...new Set(updates.flatMap(update => update.categories))];

    return [
      `${updates.length} high-signal update(s) found`,
      `${trustedCount} from tracked MMA/UFC sources`,
      categories.length ? `Topics: ${categories.join(', ')}` : 'General event mentions'
    ].join(' | ');
  }
}

module.exports = FightNewsMonitor;
