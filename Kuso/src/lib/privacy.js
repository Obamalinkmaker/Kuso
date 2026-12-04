// Privacy status and clearing of local session data (shown on the Proxy page).

/** What is and is not private right now, computed from real settings (not a claim about the websites). */
export function privacyStatus({ store, browser }) {
  const privateTabs = browser.tabs.some((t) => t.private);
  const items = [
    { id: 'referrer', ok: true, label: 'Pages do not receive Kuso as the referrer', detail: 'Frames are loaded with referrer policy no-referrer.' },
    { id: 'history', ok: store.get('settings.recordHistory', true) === false, label: store.get('settings.recordHistory', true) === false ? 'Browsing history is not recorded' : 'Browsing history is recorded on this device', detail: 'History never leaves this device (unless you save to an account).' },
    { id: 'private', ok: privateTabs, label: privateTabs ? 'A private tab is open (no history, not restored)' : 'No private tab is open', detail: 'Private tabs are not saved in history, the session or recently closed.' },
    { id: 'permissions', ok: browser.permissionSites().length === 0, label: browser.permissionSites().length ? `${browser.permissionSites().length} site(s) have extra permissions` : 'Camera, microphone and location are blocked for every site', detail: 'Change this under Site permissions in the browser.' },
  ];
  const warn = items.filter((i) => !i.ok && i.id !== 'private' && i.id !== 'history').length;
  const level = store.get('settings.recordHistory', true) === false && warn === 0 ? 'strong' : warn ? 'reduced' : 'standard';
  return { level, items, note: 'Websites you open can still see your IP address and set their own cookies. Kuso cannot clear or block those.' };
}

/** Clears chosen kinds of Kuso data. Returns what was cleared. (Other websites' cookies are not reachable from a web page.) */
export function clearSessionData(store, browser, downloads, kinds) {
  const done = [];
  if (kinds.includes('history')) { browser.clearHistory(); done.push('browsing history'); }
  if (kinds.includes('closed')) { browser.clearClosed(); done.push('recently closed tabs'); }
  if (kinds.includes('tabs')) { browser.closeAll({ keepPinned: false }); done.push('open tabs'); }
  if (kinds.includes('permissions')) { for (const h of browser.permissionSites()) browser.resetPermissions(h); done.push('site permissions'); }
  return done;
}
