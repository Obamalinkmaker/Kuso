Put your own pages here.
One folder per Kuso page: music, chat, games, cloud, apps, notes, account, settings, history, home, proxy, profile.
Drop any .html file (with its own <script> and <style>) in that folder and reload Kuso: it appears at the bottom of that page.
Files run in a sandbox, so they can't read your Kuso account. Also accepted: a folder with an index.html, or a lone .js / .mjs / .css / .svg / .md / .txt file (it is wrapped in a page for you).

Special folders (these are added to Kuso's own lists instead of showing as panels):
  custom/games/  every .html file (or folder with index.html) becomes a game in Games. Name it with <title>; optional tags:
                 <meta name="description" content="...">  <meta name="kuso-category" content="Arcade">  <meta name="kuso-controls" content="...">  <meta name="kuso-thumb" content="/custom/games/pic.png">
  custom/cloak/  every .html file becomes a tab label in Settings. <title> is the tab title; <meta name="kuso-glyph" content="📚"> is an emoji icon (or kuso-icon with a data: image / /custom/... address).
File names in these two folders may use letters, numbers, dots, dashes and underscores only.

Decoy page: every file in custom/cloak/ can also be a decoy. In Settings, "Decoy page", pick it and set the seconds. When Kuso opens it shows that page full window first, then switches to Kuso. Make the file look like whatever page you want to show.

Files or folders whose names start with _ or . are ignored, so you can keep notes or drafts there (custom/music/_example.html is a small sample: rename it without the _ to see it).

BROWSER COVER PAGE (custom/browse/)
  Put a plain HTML page (for example notes or an article) in custom/browse/. From then on, every site you open in the Kuso browser
  shows that page first while the real site loads underneath. After 4 seconds the real site takes over. It is always on while the
  folder has a page; empty the folder to turn it off. With several pages, one is picked at random each time. Names starting with _ are ignored.
