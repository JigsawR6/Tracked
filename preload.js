// Gives the page a small ipc helper, scoped to only the channels this app uses.
const { contextBridge, ipcRenderer } = require('electron');

const call = async (channel, ...args) => {
  const r = await ipcRenderer.invoke(channel, ...args);
  if (r && r.__err) throw new Error(r.__err);
  return r.v;
};

contextBridge.exposeInMainWorld('jtApp', {
  update: () => call('app:update'),
  resetUpdate: () => call('app:reset'),
  info: () => call('app:info'),
  tracker: {
    status: () => call('tracker:status'),
    saveKey: (key) => call('tracker:savekey', key),
    clear: () => call('tracker:clear'),
    usage: () => call('tracker:usage'),
    lookup: (name, platform) => call('tracker:lookup', name, platform),
    statsLink: (name, platform) => call('tracker:statslink', name, platform),
    debugDump: () => call('tracker:debugdump'),
    matches: (profileId, before, limit) => call('tracker:matches', profileId, before, limit),
    match: (matchId) => call('tracker:match', matchId),
    encounters: (profileId, type, limit, season) => call('tracker:encounters', profileId, type, limit, season),
    lbMeta: () => call('tracker:lbmeta'),
    leaderboard: (platform, season, stat, page) => call('tracker:leaderboard', platform, season, stat, page)
  },
  me: {
    get: () => call('me:get'),
    set: (json) => call('me:set', json)
  },
  });
