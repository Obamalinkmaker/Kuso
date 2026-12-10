// Adds genre categories to the big catalogue from title keywords (heuristic: a game can land in up to 3). Run: node scripts/categorize-games.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const RULES = [
  ['Shooter', /\b(shoot|gun|sniper|fps|strike|warfare|battle ?royale|zombie|krunker|shell ?shockers?|bullet|combat|soldier|assault|cs\b|call of|1v1\.lol|paintball|tank)\b/i],
  ['Racing', /\b(race|racing|racer|drift|car|cars|truck|moto|bike|kart|rally|rider|speed|parking|drive|driving|burnout|traffic)\b/i],
  ['Sports', /\b(soccer|football|basketball|baseball|golf|tennis|hockey|boxing|wrestling|fifa|nba|nfl|bowling|cricket|ski|skate|pool|billiards|fishing|snooker|sports?|volley|rugby|dunk|penalty)\b/i],
  ['Platformer', /\b(platform|mario|sonic|run|jump|parkour|geometry dash|adventure ?time|fireboy|watergirl|\bovo\b|bloxorz|stickman|ninja|cube)\b/i],
  ['Horror', /\b(fnaf|five nights|horror|scary|haunted|creep|nightmare|backrooms|slender|granny|poppy|scream|ghost|evil|dead|death|virus|fear)\b/i],
  ['Sandbox', /\b(minecraft|sandbox|craft|build|builder|terraria|roblox|simulator|tycoon|survival|island|farm|zoo|town|city)\b/i],
  ['Idle', /\b(idle|clicker|cookie|tap|incremental|merge|upgrade|evolution|mining|miner|factory)\b/i],
  ['Adventure', /\b(adventure|quest|rpg|dungeon|legend|zelda|pokemon|temple|escape|story|hero|knight|dragon|kingdom|fantasy|rogue)\b/i],
  ['Multiplayer', /\b(io|\.io|multiplayer|online|2 player|two player|2p|versus|vs|agar|slither|surviv|bonk|krunker|diep)\b/i],
  ['Puzzle', /\b(puzzle|2048|sudoku|match|bubble|block|tetris|word|maze|logic|solitaire|mahjong|riddle|brain|trivia|jigsaw|sort|connect|memory|chess|checkers)\b/i],
  ['Strategy', /\b(tower defense|defense|defence|strategy|war|empire|civilization|rts|chess|commander|conquer|battle|siege|kingdom rush|bloons)\b/i],
  ['Action', /\b(fight|fighter|kombat|mortal|smash|brawl|battle|warrior|sword|slash|hunt|rage|rampage|beat|hack|assassin|attack|destroy|escape|blast|boom|run ?3)\b/i],
  ['Casual', /\b(cooking|dress|makeover|salon|girl|princess|cake|pizza|baby|pet|cat|dog|puppy|hair|nail|makeup|juice|ice cream|bakery|chef|restaurant|doll|fashion)\b/i],
];
const d = JSON.parse(readFileSync('data/games.json', 'utf8')); const tally = {};
for (const g of d.games) {
  const only = g.categories.length === 1 && g.categories[0] === 'Arcade';
  if (!only && !(g.categories.length === 1 && g.categories[0] === 'Classic' && g.tags?.includes('potatoland'))) continue;
  const hay = `${g.title} ${(g.url || '').split('/').slice(-2).join(' ')}`; const found = [];
  for (const [cat, re] of RULES) if (re.test(hay) && !found.includes(cat)) found.push(cat);
  if (found.length) { g.categories = found.slice(0, 3); for (const c of g.categories) tally[c] = (tally[c] || 0) + 1; }
}
writeFileSync('data/games.json', JSON.stringify(d)); console.log(tally);
