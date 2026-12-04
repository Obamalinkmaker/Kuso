# KUSO PotatoLand catalog integration

## What changed
- Merged the existing KUSO game catalog with the supplied PotatoLand HTML catalog. Existing entries remain first and are retained.
- Added source attribution to imported game records and to each game detail page. Imported games link to their external catalog URL; their source projects remain the hosts of the game content.
- Updated catalog de-duplication to remove duplicate IDs and URLs while allowing different editions with the same title to remain separate.
- Added settings category navigation and a Browser & tabs settings section. Tab density, corner style, accent color, and the page-initial marker are configurable and stored in the existing KUSO settings store.
- Existing browser, tabs, bookmarks, history, music, accounts, saved progress, themes, search, apps, and game collections remain in the project.

## Catalog accounting
- PotatoLand source entries parsed: 35,300 across 48 source labels.
- New PotatoLand entries added to KUSO: 33,070.
- Existing KUSO entries retained: 428.
- Combined catalog records: 33,498.
- Duplicate URL entries skipped: 1,639 (including overlaps with existing KUSO records).
- Entries not imported: 588 whose titles clearly identified weapon-use or gambling content, plus 1 record with a missing/invalid HTTPS URL and 2 records whose titles normalized to empty values.
- 12,642 imported entries did not include a cover image; those entries use KUSO's existing fallback tile.

## Important limitations
- Catalog links and images are external. This package does not copy or rehost game source code. Availability, embedding permission, and ownership/licensing of each external game were not independently verified. Some publishers block iframe embedding; those entries may need to open in a new tab.
- The catalog was structurally validated, but all 33,072 external game URLs were not live-tested. A game being listed does not guarantee that its host is currently reachable.
- Source labels from the supplied catalog are preserved as attribution metadata. A source label is not a substitute for a verified license. Please honor publisher terms and remove content on a valid rights-holder request.
- Deceptive tab disguises, cloaking, panic-page and freeze-screen behavior from the reference HTML were intentionally not copied. KUSO includes ordinary tab appearance controls only.

## Settings credits
Settings now includes a PotatoLand game-library credit with a link to PotatoLand's games page and all 48 source labels present in the supplied catalogue. The supplied catalogue does not include verified destination URLs or license details for every source label; the Settings text explicitly explains this limitation rather than inventing links or claiming independent verification.
