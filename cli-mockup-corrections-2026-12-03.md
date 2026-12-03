# CLI mockup corrections, checked 2026-12-03 07:47 WIB, updated for mockup v2 at 07:52 WIB

Mockup v1 file: ~/workspace/cantarella-build/media-generation-cantarella-cli-mockup-0-09c047e2-b0fd-4b4e-bf3f-90d73c0f8014.webp
Mockup v2 files: ~/workspace/cantarella-build/media-generation-cantarella-cli-mockup-v2-main-0-daa746e4-d313-48bb-8f0f-41447c5e1792.webp (main menu) and media-generation-cantarella-cli-mockup-v2-goodb-0-bb1778dd-d969-4d69-854c-a5cf21c7d209.webp (GoodBye screen)
Arief gave mockup v1 feedback 2026-12-03 ~07:50 WIB and v2 was made from it. This note only corrects the mockups. No code was changed, and no coding starts until Arief says so.

## Fixed in v2, no longer an issue

Teal Miku colour #39C5BB replaces the rejected green. Exit is now option 9 at the bottom of the main menu. The selected row keeps its number, "> 5) Exploitation". The GoodBye screen is centred teal "GoodBye!" with "Thanks for using Cantarella Framework." underneath, matching the agreed exit behaviour.

## Verified correct in the mockup

Banner: large blocky "Cantarella Framework" in teal Miku #39C5BB in v2, the second banner Arief chose.
Info block: Version 1.20.0, Author 21xthSerenade, Modules 186 (127 wrappers, 59 native).
Checked against the repo: 186 module.json files, 127 with kind wrapper, 59 with kind native (58 native plus the hello example module). The numbers add up.
Footer keys match what Arief asked: Up/Down navigate, Enter select, / search, Esc back, q quit.
Prompt line: canta >

## Issue 1, still open in v2: the menu shows 8 of 22 categories

The v2 menu still lists only Recon, Web, Network, OSINT, Exploitation, Forensics, Cloud, Blue Team, plus Exit.
The repo has 22 categories. The 14 missing ones hold 100 modules, so those modules would have no way in from the main menu if the menu ships like the mockup. The real CLI already lists every category: interactive() in packages/cli/src/cli.ts builds its menu from CATEGORIES in packages/core/src/categories.ts, and menu.ts supports arrow keys plus a / search filter over the full list.

Full category list with module counts, counted from modules/*/module.json on 2026-12-03:

api 8, automation 5, blue-team 6, bug-bounty 4, cloud 10, code-audit 10, devsecops 10, exploitation 9, forensics 11, incident-response 10, internal 8, lab 5, mobile 7, network 12, osint 7, password 9, recon 15, reporting 7, threat-intel 5, vuln-management 5, web 16, wireless 7. Total 186.

Suggested fix for the mockup: show all 22 categories in two columns of 11, or one scrollable list with a visible "more below" indicator, keeping arrow key navigation. Keep the category names the repo already uses, so the menu matches the real module layout.

## Issue 2, still open in v2: "External tools: 42/55 ready" is not a real number

The figure 42/55 appears nowhere in the repo, docs, or memory, and v2 kept it unchanged. The real count from the manifests is 127 external tool entries across the wrapper modules, 126 distinct commands. A ready count can only come from running the doctor check and caching it, the same cache Arief already agreed for the info block. The real CLI header is honest about this today: it prints "External tools: not checked yet" until a check runs.

Suggested fix for the mockup: show "External tools: 127 wrapped" and only add a ready count once a cached doctor result exists, for example "External tools: 127 wrapped, 42 ready (cached)". Do not hardcode 42/55.

## Issue 3, minor and still open in v2: the banner is not diagonal yet

Agreed spec: two line banner, second line "Framework" indented so its F sits under the T of "Cantarella". In the v2 image both lines start at the same left edge, so F sits under C, not under T. Small spacing fix for the next mockup round: indent the second line by about three characters.

## Issue 4, minor: tight spacing on the selected row

V2 fixed the missing number, but the row reads "> 5)Exploitation" with no space after the closing bracket. Cosmetic only.

## Decision for Arief

Two things still to fix before the design is approved: show all 22 categories in the menu (two columns of 11, or one scrollable list with a "more below" indicator, matching the real CLI which already lists every category), and replace the made up 42/55 with the real 127 wrapped tools plus a ready count only once a cached doctor result exists. The banner indent and the "> 5) Exploitation" spacing are small fixes for the same redraw. Still no coding until he says so.
