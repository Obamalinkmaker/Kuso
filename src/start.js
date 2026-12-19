




// Kuso nested-page protection.
// Allows the about:blank launcher and the designated SVG wrapper handshake.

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
      // Cross-origin parent.
    }

    let trustedWrapper = false;

    if (!(launcher && parentIsBlank)) {
      trustedWrapper = await new Promise((resolve) => {
        let finished = false;
        let timeout;

        const finish = (result) => {
          if (finished) return;
          finished = true;
          window.removeEventListener('message', receive);
          clearTimeout(timeout);
          resolve(result);
        };

        const receive = (event) => {
          if (
            event.source === window.parent &&
            event.origin === 'https://cdn.jsdelivr.net' &&
            event.data?.type === 'KUSO_WRAPPER_HANDSHAKE' &&
            event.data?.version === 1
          ) {
            window.parent.postMessage(
              { type: 'KUSO_WRAPPER_ACK', version: 1 },
              'https://cdn.jsdelivr.net'
            );

            finish(true);
          }
        };

        timeout = setTimeout(() => finish(false), 4000);
        window.addEventListener('message', receive);
      });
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

  const a = document.createElement('a');
  a.href = location.origin + '/';
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = 'Open Kuso in a new tab';

  box.append(h, p, a);
  document.body.append(box);

  await new Promise(() => {});
}
