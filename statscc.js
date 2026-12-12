// Public Tracked: player lookups through the stats.cc Siege API (x-api-key header).
// Only the public build loads this file. The key is encrypted with Windows secure
// storage in the user data folder, is never sent to the page and never backed up.
// Reference: https://github.com/stats-cc/sdk (openapi/siege.json).
'use strict';

module.exports = function registerStatsCC({ handle, app, net, fs, path, safeStorage }) {
  const API = 'https://api.stats.cc/siege';
  const keyFile = () => path.join(app.getPath('userData'), 'statscc-key.bin');
  const cfgFile = () => path.join(app.getPath('userData'), 'statscc-config.json');
  const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  let quota = null;   // last x-quota-* headers seen
  let lastAt = 0;     // the API allows 1 request a second in the sandbox
  let cfgMem = null;
  let lastRaw = null; // last profile + sessions replies, for the debug file

  function loadKey() {
    try {
      if (!fs.existsSync(keyFile()) || !safeStorage.isEncryptionAvailable()) return null;
      return safeStorage.decryptString(fs.readFileSync(keyFile()));
    } catch (e) { return null; }
  }

  // Every request waits its turn in one queue, so calls made at the same moment are still
  // spaced out instead of all reading the same lastAt and firing together.
  let queue = Promise.resolve();
  function sccGet(p, key) {
    const run = queue.then(() => sccSend(p, key, false));
    queue = run.catch(() => {});
    return run;
  }

  // Sends one request (plus at most one retry). Only call it through sccGet.
  async function sccSend(p, key, retried) {
    const wait = lastAt + 1250 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastAt = Date.now();
    const ctl = new AbortController();
    // The timeout covers reading the reply too, not only the response headers.
    const t = setTimeout(() => ctl.abort(), 20000);
    let r, body = null;
    try {
      try {
        r = await net.fetch(API + p, { headers: { 'x-api-key': key, Accept: 'application/json', 'User-Agent': 'Tracked/' + app.getVersion() + ' (desktop)' }, signal: ctl.signal });
      } catch (e) { throw new Error('EIO: Could not reach Stats.CC'); }
      try { body = await r.json(); } catch (e) { body = null; }
    } finally { clearTimeout(t); }
    const h = (n) => r.headers && r.headers.get ? r.headers.get(n) : null;
    if (h('x-quota-limit') != null) quota = { limit: +h('x-quota-limit'), remaining: +h('x-quota-remaining'), resetAt: +h('x-quota-reset') * 1000 };
    // A server error on their side is often brief: try once more before giving up.
    if ([500, 502, 503].includes(r.status) && !retried) return sccSend(p, key, true);
    // Rate-limited (not out of quota): wait as long as they ask, up to 5 s, then try once more.
    if (r.status === 429 && body && body.kind === 'rate_limited' && !retried) {
      const ra = Math.min(5000, Math.max(1500, (+h('retry-after') || 0) * 1000));
      await new Promise((res) => setTimeout(res, ra));
      lastAt = 0;
      return sccSend(p, key, true);
    }
    return { status: r.status, body, retryAfter: h('retry-after'), requestId: (body && body.request_id) || h('x-request-id') || '' };
  }

  function fail(r, what) {
    const kind = r.body && r.body.kind;
    if (r.status === 401) return new Error('EIO: Stats.CC didn’t accept the key (unauthorized)');
    if (r.status === 403 && kind === 'profile_not_allowed') return new Error('EPERM: Your Stats.CC app is still in the sandbox, so it only answers for its test profiles. Add this player as a test profile in the Stats.CC developer dashboard');
    if (r.status === 403 && kind === 'missing_scope') return new Error('EPERM: Your Stats.CC key is missing a scope this needs');
    if (r.status === 403) return new Error('EPERM: Stats.CC refused the request (' + (kind || 'forbidden') + ')');
    if (r.status === 429 && kind === 'quota_exceeded') return new Error('EIO: Today’s Stats.CC quota is used up. It resets ' + (quota && quota.resetAt ? new Date(quota.resetAt).toLocaleString() : 'soon'));
    if (r.status === 429) return new Error('EIO: Stats.CC is rate-limited right now. Try again in a few seconds');
    if (r.status >= 500) return new Error('EIO: Stats.CC had a server error (HTTP ' + r.status + (kind ? ', ' + kind : '') + '). Try again in a minute' + (r.requestId ? '. If it keeps happening, send Stats.CC this request ID: ' + r.requestId : ''));
    return new Error('EIO: ' + what + ' failed (HTTP ' + r.status + (kind ? ', ' + kind : '') + ')' + (r.requestId ? ' · request ' + r.requestId : ''));
  }

  // Game reference data (rank, season, platform and mode names). Cached for a day.
  async function config(key) {
    if (cfgMem && Date.now() - cfgMem.at < 864e5) return cfgMem.data;
    try {
      const c = JSON.parse(fs.readFileSync(cfgFile(), 'utf8'));
      if (c && c.data && Date.now() - c.at < 864e5) { cfgMem = c; return c.data; }
    } catch (e) {}
    const r = await sccGet('/v2/config', key);
    if (r.status !== 200 || !r.body) throw fail(r, 'Loading game data');
    cfgMem = { at: Date.now(), data: r.body };
    try { fs.writeFileSync(cfgFile(), JSON.stringify(cfgMem)); } catch (e) {}
    return r.body;
  }

  const usage = () => quota ? { used: Math.max(0, quota.limit - quota.remaining), limit: quota.limit, period: 'today' } : null;

  handle('tracker:status', async () => ({ saved: !!loadKey(), secure: safeStorage.isEncryptionAvailable(), provider: 'statscc' }));

  handle('tracker:savekey', async (key) => {
    key = String(key || '').trim();
    if (!/^scc_[A-Za-z0-9_]{8,200}$/.test(key)) throw new Error('EINVAL: that doesn’t look like a Stats.CC key (they start with scc_)');
    if (!safeStorage.isEncryptionAvailable()) throw new Error('EIO: Windows secure storage isn’t available, so the key was not saved');
    cfgMem = null;
    const r = await sccGet('/v2/config', key); // needs no scope, so it proves the key works
    if (r.status !== 200) throw fail(r, 'Checking the key');
    cfgMem = { at: Date.now(), data: r.body };
    try { fs.writeFileSync(cfgFile(), JSON.stringify(cfgMem)); } catch (e) {}
    fs.writeFileSync(keyFile(), safeStorage.encryptString(key));
    return { saved: true, usage: usage() };
  });

  handle('tracker:clear', async () => { try { fs.rmSync(keyFile(), { force: true }); } catch (e) {} quota = null; return { saved: false }; });

  handle('tracker:usage', async () => {
    if (quota) return usage();
    const key = loadKey(); if (!key) throw new Error('ENOKEY: add your Stats.CC key first');
    const r = await sccGet('/v2/config', key);
    if (r.status !== 200) throw fail(r, 'Reading usage');
    return usage() || { used: null, limit: null };
  });

  const PLAT_IN = { uplay: 'pc', psn: 'playstation', xbl: 'xbox' };
  function platOut(cfg, slug) {
    const p = (cfg.platforms || {})[slug] || {};
    const s = (slug + ' ' + (p.family || '') + ' ' + (p.display || '')).toLowerCase();
    return /playstation|psn/.test(s) ? 'psn' : /xbox|xbl/.test(s) ? 'xbl' : /\bpc\b|ubisoft|uplay/.test(s) ? 'uplay' : null;
  }
  function platSlug(cfg, plat) {
    const want = PLAT_IN[plat] || 'pc';
    const slugs = Object.keys(cfg.platforms || {});
    if (slugs.includes(want)) return want;
    return slugs.find((s) => platOut(cfg, s) === plat) || want;
  }
  const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5 };
  function rankDisplay(cfg, slug) {
    const k = cfg.constants && cfg.constants.slugs;
    if (!slug || (k && slug === k.unranked_rank)) return 'Unranked';
    const rk = (cfg.ranks || {})[slug] || {};
    if (rk.tier === 'unranked') return 'Unranked';
    const d = String(rk.display || slug);
    // Older seasons have one top rank with no divisions, which Stats.CC calls "Champions".
    if (rk.tier === 'champion' && !/\s(I|II|III|IV|V)$/.test(d)) return /legend/i.test(d) ? 'Legend' : 'Champion';
    const m = /^(.*?)\s+(I|II|III|IV|V)$/.exec(d);
    return m ? m[1] + ' ' + ROMAN[m[2]] : d;
  }
  // Rank image slugs are kept per season so older ranked systems show their own icons.
  const SLUGRE = /^[a-z0-9-]{1,60}$/;
  function rslug(cfg, slug) { return typeof slug === 'string' && SLUGRE.test(slug) ? slug : ''; }
  function pslug(cfg, slug) { const p = ((cfg.ranks || {})[slug] || {}).position_image_slug; return typeof p === 'string' && SLUGRE.test(p) ? p : ''; }
  function seasonInfo(cfg, slug) {
    const s = (cfg.seasons || {})[slug] || {};
    const num = (typeof s.year === 'number' && typeof s.season === 'number') ? (s.year - 1) * 4 + s.season : null;
    return { num, name: s.display || '', short: (s.year && s.season) ? 'Y' + s.year + 'S' + s.season : String(slug || '') };
  }
  function modeTotals(cfg, smr, seasonSlug, playlist) {
    const t = { kills: 0, deaths: 0, wins: 0, losses: 0, abandons: 0, matches: 0, headshots: 0, any: false };
    const per = (smr || {})[seasonSlug] || {};
    for (const [mode, rec] of Object.entries(per)) {
      const m = (cfg.modes || {})[mode];
      if (!m || m.playlist !== playlist || !rec) continue;
      t.any = true;
      for (const f of ['kills', 'deaths', 'wins', 'losses', 'abandons', 'matches', 'headshots']) t[f] += (typeof rec[f] === 'number' ? rec[f] : 0);
    }
    return t;
  }
  const pct = (a, b) => b > 0 ? (100 * a / b) : null;
  // Playlist slugs: Flex is the ranked playlist, Solo/Duo and Legend Division have their own.
  function soloPlaylist(cfg) {
    const l = Object.keys(cfg.playlists || {});
    return l.includes('ranked-solo') ? 'ranked-solo' : (l.find((p) => /solo/i.test(p + ' ' + ((cfg.playlists[p] || {}).display || ''))) || 'ranked-solo');
  }
  function legendPlaylist(cfg) {
    const l = Object.keys(cfg.playlists || {});
    return l.includes('legend-division') ? 'legend-division' : (l.find((p) => /legend/i.test(p + ' ' + ((cfg.playlists[p] || {}).display || ''))) || 'legend-division');
  }
  // How a match's queue is named in the match list and lobby view.
  function plLabel(cfg, slug, fallback) {
    const k = (cfg.constants && cfg.constants.slugs) || {};
    if (!slug) return fallback;
    if (slug === (k.ranked_playlist || 'ranked')) return 'Ranked - Flex';
    if (slug === soloPlaylist(cfg)) return 'Ranked - Solo / Duo';
    if (slug === legendPlaylist(cfg) || /legend/i.test(slug)) return 'Legends';
    // Older seasons use other playlist keys and names, so fall back to the name itself.
    const t = String(slug) + ' ' + String(fallback || '');
    if (/legend/i.test(t)) return 'Legends';
    if (/\branked\b/i.test(t)) return /solo|duo/i.test(t) ? 'Ranked - Solo / Duo' : 'Ranked - Flex';
    return fallback;
  }

  handle('tracker:lookup', async (name, platform) => {
    name = String(name || '').trim();
    const plat = ['uplay', 'psn', 'xbl'].includes(platform) ? platform : 'uplay';
    if (!name || name.length > 40) throw new Error('EINVAL: enter a player name');
    const key = loadKey(); if (!key) throw new Error('ENOKEY: add your Stats.CC key first');
    const cfg = await config(key);
    const r = await sccGet('/v2/profiles/' + encodeURIComponent(platSlug(cfg, plat)) + '/' + encodeURIComponent(name), key);
    if (r.status === 404 && r.body && r.body.kind === 'unknown_profile') return { found: false };
    if (r.status !== 200 || !r.body) throw fail(r, 'The lookup');
    const b = r.body, k = (cfg.constants && cfg.constants.slugs) || {};
    const cur = k.current_season, curInfo = seasonInfo(cfg, cur);
    const flexPl = k.ranked_playlist || 'ranked';
    const soloPl = soloPlaylist(cfg), legendPl = legendPlaylist(cfg);

    const out = { found: true, provider: 'statscc', name: b.username || name, platform: plat, boards: [], seasons: [], history: [] };
    out.level = b.level;
    out.avatar = typeof b.avatar_url === 'string' && b.avatar_url.startsWith('https://') ? b.avatar_url
      : (typeof b.id === 'string' && UUID.test(b.id) ? 'https://ubisoft-avatars.akamaized.net/' + b.id + '/default_256_256.png' : '');
    out.fetchedAt = b.fetched_at;
    out.currentSeason = curInfo.num;
    out.ubiId = typeof b.user_id === 'string' && UUID.test(b.user_id) ? b.user_id.toLowerCase() : '';
    out.statsId = typeof b.id === 'string' && UUID.test(b.id) ? b.id : '';
    out.statsUrl = out.statsId ? 'https://stats.cc/siege/' + encodeURIComponent(out.name) + '/' + out.statsId : '';
    const bans = Array.isArray(b.bans) ? b.bans : [];
    out.banned = { isBanned: !!b.is_cheating_banned || bans.some((x) => x && !x.expired_at), alerts: bans.length };
    out.linked = [{ platform: plat, name: out.name }];
    for (const p of (Array.isArray(b.platform_profiles) ? b.platform_profiles : [])) {
      const po = p && platOut(cfg, p.platform);
      if (po && typeof p.username === 'string' && !out.linked.some((x) => x.platform === po)) out.linked.push({ platform: po, name: p.username.slice(0, 40) });
    }

    const board = (id, label, rec, pl) => {
      const t = modeTotals(cfg, b.season_mode_records, cur, pl);
      if (!rec && !t.any) return;
      out.boards.push({
        id, label, season: curInfo.num,
        rank: rankDisplay(cfg, rec && rec.rank), maxRank: rankDisplay(cfg, rec && rec.max_rank), rankPos: rec && Number.isInteger(rec.rank_position) ? rec.rank_position : null, maxRankPos: rec && Number.isInteger(rec.max_rank_position) ? rec.max_rank_position : null,
        rp: rec ? rec.rank_points : null, maxRp: rec ? rec.max_rank_points : null,
        kills: t.kills, deaths: t.deaths, wins: t.wins, losses: t.losses, abandons: t.abandons, matches: t.matches,
        hsPct: pct(t.headshots, t.kills)
      });
    };
    board('ranked', 'Ranked Flex', (b.ranked_season_records || {})[cur], flexPl);
    board('ranked_solo', 'Ranked Solo/Duo', (b.ranked_solo_season_records || {})[cur], soloPl);

    // One row per season the player has a record in. Flex, Solo/Duo and Legend Division each keep their own list.
    const seasonRows = (map, pl) => {
      const rows = [];
      for (const [slug, rec] of Object.entries(map || {})) {
        if (!rec) continue;
        const si = seasonInfo(cfg, slug), t = modeTotals(cfg, b.season_mode_records, slug, pl);
        rows.push({
          season: si.num, slug, name: si.name, short: si.short,
          rankSlug: rslug(cfg, rec.rank), maxSlug: rslug(cfg, rec.max_rank), rankPS: pslug(cfg, rec.rank), maxPS: pslug(cfg, rec.max_rank), rank: rankDisplay(cfg, rec.rank), maxRank: rankDisplay(cfg, rec.max_rank), rankPos: Number.isInteger(rec.rank_position) ? rec.rank_position : null, maxPos: Number.isInteger(rec.max_rank_position) ? rec.max_rank_position : null, rp: rec.rank_points, maxRp: rec.max_rank_points,
          kd: t.any ? (t.deaths ? t.kills / t.deaths : t.kills) : null, matches: t.any ? t.matches : null,
          winPct: t.any ? pct(t.wins, t.wins + t.losses) : null, timeMs: null
        });
      }
      return rows;
    };
    out.seasons = seasonRows(b.ranked_season_records, flexPl);
    out.seasonsSolo = seasonRows(b.ranked_solo_season_records, soloPl);

    // Legend Division: one rank for everyone, ranked by position on a region leaderboard.
    const regionName = (slug) => (slug && (cfg.regions || {})[slug] && (cfg.regions[slug].display || slug.toUpperCase())) || (slug ? String(slug).toUpperCase() : '');
    const legendRow = (slug, rec, t) => {
      const si = seasonInfo(cfg, slug);
      return {
        season: si.num, slug, name: si.name, short: si.short,
        rank: 'Legend', maxRank: 'Legend', rankSlug: rslug(cfg, rec.rank) || 'legend-division', maxSlug: rslug(cfg, rec.max_rank) || 'legend-division', rankPS: '', maxPS: '', rankPos: null, maxPos: null,
        rp: typeof rec.rank_points === 'number' ? rec.rank_points : null, maxRp: typeof rec.max_rank_points === 'number' ? rec.max_rank_points : null,
        pos: Number.isInteger(rec.position) ? rec.position : null, maxPosLb: Number.isInteger(rec.max_position) ? rec.max_position : null, region: regionName(rec.region),
        kd: t.any ? (t.deaths ? t.kills / t.deaths : t.kills) : null, matches: t.any ? t.matches : null,
        winPct: t.any ? pct(t.wins, t.wins + t.losses) : null, timeMs: null
      };
    };
    out.seasonsLegend = [];
    for (const [slug, rec] of Object.entries(b.legend_season_records || {})) {
      if (rec && typeof rec === 'object') out.seasonsLegend.push(legendRow(slug, rec, modeTotals(cfg, b.season_mode_records, slug, legendPl)));
    }
    // Only the current season's Legend record; earlier seasons are listed on the Seasons tab.
    const lc = (b.legend_season_records || {})[cur];
    out.legend = lc && typeof lc === 'object' ? Object.assign(legendRow(cur, lc, modeTotals(cfg, b.season_mode_records, cur, legendPl)), (() => {
      const t = modeTotals(cfg, b.season_mode_records, cur, legendPl);
      return { kills: t.kills, deaths: t.deaths, wins: t.wins, losses: t.losses, abandons: t.abandons, hsPct: pct(t.headshots, t.kills) };
    })()) : null;
    out.names = (Array.isArray(b.username_history) ? b.username_history : []).slice(0, 30)
      .filter((x) => x && typeof x.username === 'string').map((x) => ({ name: x.username, at: x.created_at || '' }));

    // Accounts the player chose to show on their own Stats.CC profile. Nothing is looked up elsewhere.
    const SOC = { twitch: /^https:\/\/(www\.)?twitch\.tv\//i, youtube: /^https:\/\/(www\.)?youtube\.com\//i, x: /^https:\/\/(www\.)?(x|twitter)\.com\//i, tiktok: /^https:\/\/(www\.)?tiktok\.com\//i };
    out.socials = (Array.isArray(b.socials) ? b.socials : []).filter((x) => x && SOC[x.type] && typeof x.url === 'string' && SOC[x.type].test(x.url) && typeof x.handle === 'string')
      .slice(0, 8).map((x) => ({ type: x.type, handle: x.handle.slice(0, 60), url: x.url.slice(0, 200) }));

    // Ranked sessions this season drive the RP graph. Optional: a failure here keeps the profile.
    if (out.statsId) {
      const s = await sccGet('/v2/profiles/' + out.statsId + '/sessions', key);
      lastRaw = { profile: b, sessions: s.status === 200 ? s.body : { status: s.status, body: s.body } };
      if (s.status === 200 && Array.isArray(s.body)) {
        for (const x of s.body) if (x && typeof x.rank_points === 'number' && x.rank_points > 0 && x.created_at) out.history.push({ t: x.created_at, rp: x.rank_points, rank: rankDisplay(cfg, x.rank) });
        out.history.sort((x, y) => Date.parse(x.t) - Date.parse(y.t));
      } else out.partial = true;
    }
    out.usage = usage();
    return out;
  });

  // ---- Match history ------------------------------------------------------------------
  const disp = (tbl, slug) => { const e = (tbl || {})[slug]; return (e && e.display) || String(slug || '').replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()); };
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
  function outcomeOf(cfg, sum, scores) {
    const slug = sum && sum.outcome, d = disp(cfg.profile_match_outcomes, slug);
    let res = /win|victor/i.test(slug + ' ' + d) ? 'win' : /abandon|leav/i.test(slug + ' ' + d) ? 'abandon' : /loss|lose|lost|defeat/i.test(slug + ' ' + d) ? 'loss' : '';
    if (!res && Array.isArray(scores) && sum && (sum.team === 0 || sum.team === 1)) {
      const me = num(scores[sum.team]), them = num(scores[1 - sum.team]);
      res = me > them ? 'win' : me < them ? 'loss' : 'draw';
    }
    return { res: res || 'other', label: d || '' };
  }
  function playerStats(x) {
    return {
      kills: num(x.kills), deaths: num(x.deaths), assists: num(x.assists), headshots: num(x.headshots),
      rounds: num(x.rounds), roundWins: num(x.round_wins), openingKills: num(x.opening_kills), openingDeaths: num(x.opening_deaths),
      clutches: num(x.clutch_1v1_wins) + num(x.clutch_1v2_wins) + num(x.clutch_1v3_wins) + num(x.clutch_1v4_wins) + num(x.clutch_1v5_wins),
      multi: num(x.kills_3k) + num(x.kills_4k) + num(x.kills_5k), aces: num(x.kills_5k),
      teamKills: num(x.team_kills), trades: num(x.trades), survivals: num(x.round_survivals)
    };
  }
  function isRankedPl(cfg, slug, name) { const l = plLabel(cfg, slug, name || ''); return !!slug && (l === 'Legends' || /^Ranked - /.test(l)); }
  function matchHead(cfg, m) {
    return {
      id: m.id, map: disp(cfg.maps, m.map), mode: disp(cfg.modes, m.mode), playlist: plLabel(cfg, m.playlist, disp(cfg.playlists, m.playlist)), playlistSlug: m.playlist || '', ranked: isRankedPl(cfg, m.playlist, disp(cfg.playlists, m.playlist)),
      voided: !!m.end_reason && m.end_reason === ((((cfg.constants || {}).slugs || {}).voided_end_game_reason) || 'invalid'),
      startedAt: m.started_at || '', endedAt: m.ended_at || '', scores: Array.isArray(m.scores) ? m.scores.map(num) : [],
      endReason: disp(cfg.end_game_reasons, m.end_reason), datacenter: disp(cfg.datacenters, m.datacenter)
    };
  }

  handle('tracker:matches', async (profileId, before, limit) => {
    if (typeof profileId !== 'string' || !UUID.test(profileId)) throw new Error('EINVAL: no Stats.CC profile id for this player');
    if (before != null && (typeof before !== 'string' || !UUID.test(before))) throw new Error('EINVAL: bad match id');
    const n = Math.max(1, Math.min(20, parseInt(limit, 10) || 10));
    const key = loadKey(); if (!key) throw new Error('ENOKEY: add your Stats.CC key first');
    const cfg = await config(key);
    const r = await sccGet('/v2/profiles/' + profileId + '/matches?limit=' + n + (before ? '&before=' + before : ''), key);
    if (r.status !== 200 || !Array.isArray(r.body)) throw fail(r, 'Loading match history');
    const matches = r.body.filter((m) => m && typeof m.id === 'string').map((m) => {
      const sum = m.player_summary || {}, o = outcomeOf(cfg, sum, m.scores), sc = Array.isArray(m.scores) ? m.scores.map(num) : [];
      const t = sum.team === 0 || sum.team === 1 ? sum.team : 0;
      const sess = m.ranked_session || m.ranked_solo_session || null, lsess = m.legend_session || null;
      return Object.assign(matchHead(cfg, m), {
        result: o.res, resultLabel: o.label, team: t, myScore: sc[t] != null ? sc[t] : null, theirScore: sc[1 - t] != null ? sc[1 - t] : null,
        rpDelta: sess && typeof sess.rank_points_delta === 'number' ? sess.rank_points_delta : (lsess && typeof lsess.rank_points_delta === 'number' ? lsess.rank_points_delta : null),
        rpAfter: sess && typeof sess.rank_points === 'number' && sess.rank_points > 0 ? sess.rank_points : (lsess && typeof lsess.rank_points === 'number' && lsess.rank_points > 0 ? lsess.rank_points : null),
        stats: playerStats(sum), rank: sess ? rankDisplay(cfg, sess.rank) : (lsess && typeof lsess.rank_points === 'number' && lsess.rank_points > 0 ? lsess.rank_points.toLocaleString('en-US') + ' RP' : '')
      });
    });
    return { matches, more: r.body.length >= n, usage: usage() };
  });

  handle('tracker:match', async (matchId) => {
    if (typeof matchId !== 'string' || !UUID.test(matchId)) throw new Error('EINVAL: bad match id');
    const key = loadKey(); if (!key) throw new Error('ENOKEY: add your Stats.CC key first');
    const cfg = await config(key);
    const r = await sccGet('/v2/matches/' + matchId, key);
    if (r.status !== 200 || !r.body) throw fail(r, 'Loading the match');
    const m = r.body, profs = {};
    for (const p of (Array.isArray(m.profiles) ? m.profiles : [])) if (p && p.id) profs[p.id] = p;
    const parties = Array.isArray(m.parties) ? m.parties : [];
    const partyOf = (id) => { const i = parties.findIndex((g) => Array.isArray(g) && g.includes(id)); return i < 0 ? 0 : i + 1; };
    const players = (Array.isArray(m.player_summaries) ? m.player_summaries : []).filter(Boolean).map((x) => {
      const p = profs[x.profile_id] || {}, sess = p.ranked_session || p.ranked_solo_session || null;
      const hidden = !!(x.hidden || p.hidden);
      return {
        profileId: typeof x.profile_id === 'string' ? x.profile_id : '', ubiId: typeof p.user_id === 'string' ? p.user_id.toLowerCase() : '',
        name: hidden ? (x.privacy_username || 'Hidden player') : (p.username || x.username || x.privacy_username || 'Unknown'),
        nameInMatch: x.username || '', hidden, platform: platOut(cfg, p.platform) || '', level: num(p.level),
        team: x.team === 1 ? 1 : 0, party: partyOf(x.profile_id), outcome: outcomeOf(cfg, x, m.scores).res,
        banned: !!p.is_cheating_banned, flagged: !!p.is_cheating_flagged, lifetimeHs: typeof p.hs === 'number' ? p.hs : null,
        rank: sess ? rankDisplay(cfg, sess.rank) : '', pos: sess && Number.isInteger(sess.top_rank_position) ? sess.top_rank_position : null, rp: sess && typeof sess.rank_points === 'number' ? sess.rank_points : null,
        stats: playerStats(x)
      };
    });
    return Object.assign(matchHead(cfg, m), { rounds: Array.isArray(m.rounds) ? m.rounds.length : 0, players, usage: usage() });
  });

  // Players this profile has shared matches with (3+ matches, last 90 days by default). One request per list.
  handle('tracker:encounters', async (profileId, type, limit, season) => {
    if (typeof profileId !== 'string' || !UUID.test(profileId)) throw new Error('EINVAL: bad profile id');
    const t = type === 'team' ? 'team' : 'enemy';
    const n = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const key = loadKey(); if (!key) throw new Error('ENOKEY: add your Stats.CC key first');
    const cfg = await config(key);
    let sq = '';
    if (season != null && season !== '') {
      if (typeof season !== 'string' || !/^[a-z0-9][a-z0-9-]{0,60}$/.test(season)) throw new Error('EINVAL: bad season');
      if (cfg.seasons && typeof cfg.seasons === 'object' && !cfg.seasons[season]) throw new Error('EINVAL: unknown season');
      sq = '&season=' + season;
    }
    const r = await sccGet('/v2/profiles/' + profileId + '/encounters?type=' + t + '&limit=' + n + sq, key);
    if (r.status !== 200 || !Array.isArray(r.body)) throw fail(r, 'Loading encounters');
    const list = r.body.filter((x) => x && x.profile && typeof x.profile.id === 'string').map((x) => {
      const p = x.profile, rec = p.ranked_season_record || p.ranked_solo_season_record || null, bans = Array.isArray(p.bans) ? p.bans : [];
      return {
        profileId: p.id, ubiId: typeof p.user_id === 'string' ? p.user_id.toLowerCase() : '',
        name: p.username || 'Unknown', platform: platOut(cfg, p.platform) || '', level: num(p.level),
        count: num(x.count), lastAt: typeof x.last_played_at === 'string' ? x.last_played_at : '',
        rpDelta: typeof x.rank_points_delta === 'number' ? x.rank_points_delta : null, rpMatches: num(x.rank_points_matches),
        rank: rec ? rankDisplay(cfg, rec.rank) : '', pos: rec && Number.isInteger(rec.rank_position) ? rec.rank_position : null, hs: typeof p.hs === 'number' ? p.hs : null,
        banned: !!p.is_cheating_banned || bans.some((b) => b && !b.expired_at), flagged: !!p.is_cheating_flagged
      };
    }).sort((a, b) => b.count - a.count);
    return { type: t, season: sq ? season : '', list, usage: usage() };
  });

  // Ranked leaderboard. One request returns up to 100 players; the page shows them 25 at a time without asking again.
  const LB_STATS = ['rp', 'wins', 'kills'];
  function lbSeasons(cfg) {
    return Object.keys(cfg.seasons || {}).map((slug) => ({ slug, info: seasonInfo(cfg, slug), t: Date.parse((cfg.seasons[slug] || {}).started_at) || 0 }))
      .filter((x) => x.info.num).sort((a, b) => (b.info.num - a.info.num) || (b.t - a.t)).slice(0, 8)
      .map((x) => ({ slug: x.slug, name: x.info.name, short: x.info.short, season: x.info.num }));
  }
  // Season list straight from the saved game data. Never makes a request.
  handle('tracker:lbmeta', async () => {
    let c = cfgMem;
    if (!c) { try { c = JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch (e) { c = null; } }
    const cfg = c && c.data;
    if (!cfg) return { seasons: [], current: '' };
    return { seasons: lbSeasons(cfg), current: (cfg.constants && cfg.constants.slugs && cfg.constants.slugs.current_season) || '' };
  });
  handle('tracker:leaderboard', async (platform, season, stat, page) => {
    const pf = ['pc', 'console', 'all'].includes(platform) ? platform : 'pc';
    const st = LB_STATS.includes(stat) ? stat : 'rp';
    const pg = Math.min(50, Math.max(1, parseInt(page, 10) || 1));
    const key = loadKey(); if (!key) throw new Error('ENOKEY: add your Stats.CC key first');
    const cfg = await config(key);
    let sq = '';
    if (season != null && season !== '') {
      if (typeof season !== 'string' || !/^[a-z0-9][a-z0-9-]{0,60}$/.test(season)) throw new Error('EINVAL: bad season');
      if (cfg.seasons && typeof cfg.seasons === 'object' && !cfg.seasons[season]) throw new Error('EINVAL: unknown season');
      sq = '&season=' + season;
    }
    const r = await sccGet('/v2/leaderboards/ranked?stat=' + st + '&platform=' + pf + '&page=' + pg + '&per_page=100' + sq, key);
    if (r.status === 503 && r.body && r.body.kind === 'incomplete_leaderboard') throw new Error('EIO: Stats.CC is still building this leaderboard. Try again later');
    if (r.status !== 200 || !r.body || !Array.isArray(r.body.entries)) throw fail(r, 'Loading the leaderboard');
    const b = r.body;
    const entries = b.entries.filter((e) => e && e.profile && typeof e.profile.id === 'string').map((e) => {
      const p = e.profile, rec = p.ranked_season_record || null, rc = e.record || {}, bans = Array.isArray(p.bans) ? p.bans : [];
      return {
        position: num(e.position), delta: typeof e.position_delta === 'number' ? e.position_delta : null,
        profileId: p.id, ubiId: typeof p.user_id === 'string' ? p.user_id.toLowerCase() : '',
        name: p.username || 'Unknown', platform: platOut(cfg, p.platform) || '', level: num(p.level),
        rank: rec ? rankDisplay(cfg, rec.rank) : '', pos: rec && Number.isInteger(rec.rank_position) ? rec.rank_position : null, value: typeof e.value === 'number' ? e.value : null,
        kd: typeof rc.kd === 'number' ? rc.kd : null, wr: typeof rc.wr === 'number' ? rc.wr : null, matches: num(rc.matches),
        wins: num(rc.wins), kills: num(rc.kills),
        banned: !!p.is_cheating_banned || bans.some((x) => x && !x.expired_at), flagged: !!p.is_cheating_flagged
      };
    });
    const pgn = b.pagination || {};
    const sl = typeof b.season === 'string' ? b.season : sq ? season : '';
    return {
      entries, page: num(pgn.page) || pg, totalItems: num(pgn.total_items), totalPages: num(pgn.total_pages), perPage: num(pgn.per_page) || 100,
      lastUpdated: typeof b.last_updated === 'string' ? b.last_updated : '', stat: st, platform: pf, season: sl,
      seasonName: sl ? (seasonInfo(cfg, sl).short + (seasonInfo(cfg, sl).name ? ' · ' + seasonInfo(cfg, sl).name : '')) : '',
      seasons: lbSeasons(cfg), current: (cfg.constants && cfg.constants.slugs && cfg.constants.slugs.current_season) || '', usage: usage()
    };
  });

  // Writes the last Stats.CC replies (public stats only, never the key) to the Desktop so problems can be checked.
  handle('tracker:debugdump', async () => {
    if (!lastRaw) throw new Error('EINVAL: search a player first, then save the debug file');
    const c = (cfgMem && cfgMem.data) || {};
    const file = path.join(app.getPath('desktop'), 'tracked-debug.json');
    fs.writeFileSync(file, JSON.stringify({ savedAt: new Date().toISOString(), config: { constants: c.constants, platforms: c.platforms, playlists: c.playlists, modes: c.modes, ranks: c.ranks, seasons: c.seasons }, reply: lastRaw }, null, 1));
    return { file };
  });

  // Profile link for the Stats.CC button and the Copy ID fallback.
  handle('tracker:statslink', async (name, platform) => {
    name = String(name || '').trim();
    if (!name || name.length > 40) throw new Error('EINVAL: enter a player name');
    const key = loadKey(); if (!key) throw new Error('ENOKEY: add your Stats.CC key first');
    const cfg = await config(key);
    const r = await sccGet('/v2/profiles/search?username=' + encodeURIComponent(name) + '&platform=' + encodeURIComponent(platSlug(cfg, platform)) + '&limit=1&include_aliases=true', key);
    if (r.status !== 200) throw fail(r, 'Stats.CC search');
    const row = Array.isArray(r.body) ? r.body.find((x) => x && x.profile && typeof x.profile.id === 'string') : null;
    if (!row) return { url: null };
    return { url: 'https://stats.cc/siege/' + encodeURIComponent(row.profile.username || name) + '/' + encodeURIComponent(row.profile.id) };
  });
};
