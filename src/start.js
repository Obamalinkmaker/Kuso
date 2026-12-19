



// Prevent Kuso from starting inside untrusted pages.
// Allow the designated Kuso SVG wrapper and the about:blank launcher.

// Temporary diagnostics
console.log('[Kuso] Referrer:', document.referrer);
console.log('[Kuso] Current URL:', location.href);
console.log('[Kuso] Is framed:', window.top !== window);

let nested = false;

try {
  if (window.top !== window) {
    const launcher =
      new URLSearchParams(location.search).get('launcher') === '1';

    let parentIsBlank = false;

    try {
      parentIsBlank =
        window.parent.location.href === 'about:blank';
    } catch {
      // Parent is on another origin.
    }

    let trustedWrapper = false;

    try {
      const referrer = document.referrer;
      const wrapperURL = new URL(referrer);

      trustedWrapper =
        wrapperURL.origin === 'https://cdn.jsdelivr.net' &&
        wrapperURL.pathname ===
          '/gh/Obamalinkmaker/Kuso-cdn@main/Kuso-test.svg';
    } catch {
      // Missing or invalid referrer.
    }

    nested = !(launcher && parentIsBlank) && !trustedWrapper;
  }
} catch {
  nested = true;
}

if (nested) {
  document.title = 'Kuso';
  document.body.textContent = '';

  const box = document.createElement('div');
  box.style.cssText =
    'font:16px system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.2rem;color:#222';

  const h = document.createElement('h1');
  h.textContent = 'Kuso can’t open inside itself';
  h.style.cssText = 'font-size:1.4rem;margin:0 0 .6rem';

  const p = document.createElement('p');
  p.textContent =
    'This page asked for the Kuso home page, so Kuso showed up inside the page you were using. It is blocked so you do not get a Kuso inside a Kuso. Close this, or open Kuso in its own tab.';

  const debug = document.createElement('pre');
  debug.style.cssText =
    'white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;background:#eee;padding:12px;border-radius:8px';

  debug.textContent =
    'Referrer: ' + (document.referrer || '(empty)') +
    '\nCurrent URL: ' + location.href +
    '\nIs framed: ' + (window.top !== window) +
    '\nLauncher: ' +
    (new URLSearchParams(location.search).get('launcher') === '1');

  const a = document.createElement('a');
  a.href = location.origin + '/';
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = 'Open Kuso in a new tab';

  box.append(h, p, debug, a);
  document.body.append(box);

  await new Promise(() => {});
}
