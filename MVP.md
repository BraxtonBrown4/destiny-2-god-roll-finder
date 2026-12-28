# Destiny 2 God Roll Finder — MVP

**Status:** Finalized v1.14 · MVP scope approved · Repository bootstrap in progress (initial iPhone smoke launch successful)

This document is the approved MVP baseline. Stretch goals are outside the MVP. Future scope changes should be explicitly agreed and recorded in GitHub before implementation.

## 1. Product goal

Build a mobile Destiny 2 weapon reference and God Roll Finder that lets players look up individual weapons and discover weapons with desired perk combinations.

## 2. MVP requirements

### 2.1 Weapon Search

- A dedicated Weapon Search page, separate from the God Roll Finder.
- A text search bar for weapon names.
- Include exotic and non-exotic weapons in Weapon Search; the God Roll Finder exclusion does not apply to this page.
- Support case-insensitive partial weapon name matches, ignoring leading and trailing whitespace (e.g., `mountain` matches `The Mountaintop`).
- Require an explicit Search button press to execute or refresh the name search; typing does not automatically refresh weapon results.
- Display matching weapon names and weapon icons, sorted alphabetically by name (A–Z).
- Retain all distinct weapon versions with the same name as separate results, including older and unobtainable versions, using available version information to distinguish them where possible. Do not deduplicate by weapon name or filter by availability or crafting status in the MVP.
- After a successful search with no matching weapons, display: “No weapons matching your search were found.”
- Use the shared search loading and failure behavior described below where applicable.
- Selecting a result opens the shared Weapon Details page for that specific weapon version.

### 2.2 God Roll Finder

#### Toggle filters

All four filter groups support selecting multiple options:

- Weapon type (e.g., auto rifle, trace rifle, grenade launcher).
- Ammo type (primary, special, heavy).
- Weapon slot (kinetic, energy, power/heavy).
- Element / damage type.

Include all non-exotic weapons, including older and currently unobtainable weapons, subject to the selected filters and valid perk combinations. Retain all distinct weapon versions, including original releases and reissues, as separate results. Do not exclude versions based on availability or crafting status in the MVP. For example, if the installed Manifest contains three distinct versions of The Mountaintop, all three are eligible to appear when they match the search. Always exclude exotic weapons from the God Roll Finder, regardless of selected filters. Do not provide an Include Exotics toggle, a general rarity multi-select, or a separate exotic perk/catalyst search filter. Exotic weapons remain available through the dedicated Weapon Search.

#### Searchable multi-select filters

Provide three independent searchable multi-select inputs:

1. Weapon frame / archetype.
2. First trait perk column (typically weapon perk column 3).
3. Second trait perk column (typically weapon perk column 4).

Within each filter group, selected options are alternatives (OR). Across different filter groups, requirements are combined (AND). An empty group imposes no restriction.

Example: select Attrition Orbs or Demolitionist in the first trait column, and Frenzy or Vorpal Weapon in the second trait column. A weapon must support at least one selected perk from each column in a valid roll. The example illustrates the search logic, not verified weapon perk pools.

#### Search autocomplete

- As the user types in any of the three searchable multi-select inputs, display matching names and icons from local game data.
- Restrict trait perk suggestions to perks that can appear in the corresponding trait column on eligible non-exotic weapons. Exclude exotic-only perks and catalysts from God Roll Finder suggestions; shared perks remain eligible if they appear on non-exotic weapons.
- Selecting a suggestion adds it to that group; selected options can be removed individually.
- Autocomplete updates suggestions only, not the weapon search results.
- Treat normal and enhanced versions of the same perk as one logical autocomplete selection. Selecting it matches either version in the applicable trait column, without requiring separate selections. See section 2.9.

#### Filter selection and reset controls

- Each toggle filter group (weapon type, ammo type, weapon slot, and element) has its own Toggle All control. If all options are selected, it deselects all; otherwise, it selects all.
- Each searchable multi-select (weapon frame, first trait column, second trait column) has its own Clear All control, which removes only that group's selections.
- A global Clear All Filters button resets all seven filter groups only after the user confirms. Canceling leaves all selections unchanged.
- Individual group controls do not require confirmation. Filter selection and reset actions do not execute a new results query; the user initiates the search separately.
- Selecting all options and selecting none are both unrestricted for the corresponding toggle group. The group-level controls are interpreted as Toggle All for the four toggle groups and Clear All for the three searchable groups.

#### Search execution

- Apply all selected filters together before executing the results query.
- Execute the filtered search against the local SQLite database, consistent with the previously selected architecture; do not fetch weapon results from Bungie for each search.
- Provide a manual Search button on the God Roll Finder. The user must press it to execute the query or refresh weapon results. Changing filters, selecting autocomplete suggestions, and clearing filters do not automatically refresh results.
- Count individual unapplied filter selections added or removed relative to the last successfully executed search (or the initial default selection state before the first search). Undoing a change reduces the count; group controls can change multiple selections. Do not query weapon results merely to calculate this count.
- When the pending count is greater than zero, display Apply Filters to Search (N). After a successful search, including one returning zero weapons, reset the pending count to zero and return the button label to Search. Manual search remains available.

#### Search loading and failure states

- While a manually initiated weapon search is running, display a loading indicator and prevent duplicate search submissions.
- If the query fails, display a clear error message and allow the user to retry with the Search button.
- Preserve the last successful results and pending filter changes on failure. Only reset the pending count after a successful query.
- Distinguish failed queries from successful searches with no matching weapons.

#### Search results

- Group matching weapons by weapon type.
- Sort weapon type groups alphabetically (A–Z).
- Sort weapons alphabetically by name (A–Z) within each weapon type group.
- Display a matching weapon count next to each weapon type group (e.g., Trace Rifles (18)).
- Allow each weapon type group to be collapsed and expanded independently without changing filters or executing a query.
- After a successful search with no matching weapons, display: “No weapons matching your filters were found.” Do not display this message before the first search or for a failed query.
- Display weapon names and icons.
- Display only the trait perk icons that match the last successfully applied search filters, organized by their respective trait columns. Do not display nonmatching perks in the search results. If a weapon matches multiple selected perks in a column, display all of those matching perks. Pending filter changes do not affect displayed matches until a successful search.
- Identify matching enhanced perk variants with a gold visual indicator, as described in section 2.9.
- An unfiltered trait column has no matching perk icons to display; the complete perk pool is always displayed on Weapon Details. This is the working interpretation for unfiltered columns.
- Selecting a weapon opens the same Weapon Details page used by Weapon Search.

#### Search result performance

- Use virtualized result lists on Weapon Search and God Roll Finder to render visible rows and a small surrounding buffer rather than mounting every matching weapon simultaneously.
- Use a grouped virtualized list (e.g., React Native SectionList) for God Roll Finder, preserving alphabetical ordering, group counts, independent collapse/expand behavior, and search-state restoration.
- Make all matching weapon versions accessible by scrolling; do not impose an arbitrary result limit or require user-facing pagination or Load More controls.

### 2.3 Shared Weapon Details

- Use one reusable page/component for both Weapon Search and God Roll Finder results.
- Display the selected weapon's complete available perk pool, organized by perk column, along with its stats and associated weapon information.
- Display all available perks regardless of whether the user arrives from Weapon Search or the God Roll Finder and regardless of applied search filters. The matched-perks-only display rule applies exclusively to God Roll Finder search results.
- Allow users to tap a perk or weapon frame icon to view its name and in-game description without leaving Weapon Details.
- Use descriptions provided by Bungie's game data. Additional community-researched mechanics and exact damage percentages are not required for the MVP.
- Display the weapon name, thumbnail, rarity, weapon type, frame, damage type, ammo type, and equipment slot.
- Display applicable weapon stats with numeric values and visual bars where appropriate; omit stats that do not apply to the weapon.
- Display all available perk columns, including barrel, magazine/battery, trait columns, and origin traits where applicable. Adjust the presentation to the weapon type.
- Display the weapon version or release identifier where available, without requiring drop-source information.
- Support exotic weapons in the same reusable details page. Display their intrinsic traits, unique perks, and associated catalysts (including available names, icons, descriptions, and effects supplied by the Manifest). Handle fixed and selectable sockets as represented in game data without assuming ordinary trait columns. Omit catalyst information when none exists.
- Drop sources are not required for the MVP.
- **Future expansion note:** The approved Weapon Details MVP remains unchanged. Possible masterworks and a more exhaustive presentation of all available weapon stats are deferred to stretch goals (section 3).

### 2.4 Navigation

- After startup data verification or an allowed skip, open a dedicated Home page.
- Use a hamburger button and a swipeable side navigation drawer instead of bottom navigation. Opening and closing the drawer must be possible without gestures, including via accessible controls. Proposed gesture behavior: swipe right from the left edge to open and swipe left to close; validate gesture conflicts and accessible controls during implementation. Exact drawer behavior and Home content remain open for review.
- The drawer provides access to Home, Weapon Search, God Roll Finder and Settings. Perk Search remains a stretch goal; plan its future position without requiring it in the MVP.
- Weapon Search and God Roll Finder are separate pages.
- Both navigate to the shared Weapon Details page.
- Only one browser-style tab/view is open at a time. Multiple concurrently open weapon or finder tabs are not part of the MVP.

### 2.5 Persistent search state

- When returning from Weapon Details to either Weapon Search or God Roll Finder, restore the previous search text, selected filters (where applicable), search results, and scroll position.
- Preserve the last applied filters and pending selections when returning from Weapon Details, so the pending count remains accurate.
- Persistence across app restarts is not required by this navigation requirement.

### 2.6 Game data initialization and refresh

- On every fresh app launch, request the current Bungie Manifest version and compare its identifier with the successfully installed local version. If they match, open the app without downloading the Manifest again. Do not interrupt navigation with repeated prompts during the same session.
- At startup, show the app title and a meaningful status (e.g., Checking for updates…) with indeterminate progress when no measured percentage is available. Navigate as soon as the version check permits; do not introduce artificial delays or fabricated progress percentages. Keep the navigation drawer unavailable during mandatory initialization.
- On first launch with no usable local database, require initial data installation before weapon search can be used. Display download and processing progress; offer Retry on failure. Skipping is unavailable until a usable database exists.
- If the remote version differs and a usable local database exists, display an update prompt with **Update Now** and **Skip Update**, preceded by the warning: “Your app’s Manifest is out of date. Weapons, perks, and stats may be missing, outdated, or incorrect until you update.”
- Update Now downloads, processes, and validates the new game data with a waiting/progress screen. Replace the previous working database only after successful validation and record the new installed version only after success.
- Skip Update opens the app using the existing database, leaves its installed version unchanged, and prompts again on the next fresh launch if still outdated.
- While the installed Manifest is known to be outdated, display a persistent, nonblocking warning near the bottom of the app across its main pages: “Your Manifest is out of date. Weapons, perks, and stats may be missing, outdated, or incorrect until you update.” Remove the warning after a successful update or confirmation that the installed version is current.
- If a version check or update fails, preserve the last working database and offer **Retry** and **Skip** when usable local data exists. If no usable database exists, offer Retry only. When the version cannot be verified, indicate that game data may be outdated rather than claiming a newer version is confirmed. Keep the known-outdated warning if an update was already detected.
- Provide a manual check/update option in Settings.
- After explicit permission for persistent image storage, synchronize artwork during initial installation and Manifest updates as described in section 2.7. Until then follow the [provisional implementation amendment](#4-scope-notes-and-implementation-decisions). Missing artwork alone must not invalidate otherwise usable game data.

### 2.7 Image storage and synchronization

**Provisional scope:** The persistent image requirements below remain the full MVP target, but implementation and completion are deferred until permission is obtained. Provisional work uses the shared image service with synthetic assets or permitted remote images without persistent caching. See the [provisional implementation amendment](#4-scope-notes-and-implementation-decisions).

- Download and retain weapon thumbnails, perk icons, weapon frame icons, element icons, origin trait icons, and exotic catalyst icons needed by Weapon Details in persistent local application storage.
- Deduplicate artwork by its source image path; reuse existing local files across Manifest updates and download only new, missing, or changed images.
- Remove artwork no longer referenced by the installed Manifest only after the new database has been successfully installed, so a failed or skipped update cannot remove artwork needed by the current database.
- Display readable names and accessible inspection for missing functional perk/frame icons and placeholders for missing decorative artwork; allow retrying failed artwork downloads when permitted without invalidating otherwise usable game data.
- Do not download full-size weapon screenshots as part of the MVP.
- Measure actual artwork storage requirements during development; no fixed storage target has been approved.

### 2.8 Settings and data management

**Provisional scope:** The persistent-image storage measurement and missing-image download action are conditional on clearance. Other Settings requirements remain in scope. See the [provisional implementation amendment](#4-scope-notes-and-implementation-decisions).

- Display the installed Manifest version, update status (current, outdated, or unable to verify), and last successful update date.
- Provide a manual Check for Updates action using the version-check and update flow in section 2.6.
- Display local storage usage for the weapon database, downloaded artwork, and total game data.
- Provide a Retry Missing Images action to download missing or failed artwork without replacing usable game data.
- Provide a Repair Game Data action to re-download, process, and validate game data, requiring confirmation before proceeding. Preserve any existing usable database until a validated replacement is ready.
- Display the application version, unofficial companion-app identification, and the exact Bungie copyright/trademark notice in section 6. Make attribution readily accessible in Settings / About / Legal; first-run display is also proposed pending confirmation of placement requirements.

### 2.8.1 Developer diagnostics

- Provide debugging logs for application operations and failures, visible only through a developer mode. Keep technical logs out of ordinary user-facing screens and errors.
- Follow the shared logger, redaction, testing and enforcement requirements in `CODING_STANDARDS.md`. Use local diagnostics; no paid logging service or remote telemetry is required. Proposed implementation is opt-in developer mode in development builds; exact access and viewer design are to be finalized during engineering review.

### 2.9 Normal and enhanced perk handling

- Treat normal and enhanced variants of a perk as one logical perk for God Roll Finder filtering. A selection matches either variant where it is supported by the weapon and selected trait column.
- Preserve the distinction between actual normal and enhanced variants in the game data. Display enhanced variants using a gold icon treatment or other clear gold indicator; do not mark a normal variant as enhanced merely because an enhanced version exists elsewhere.
- Apply this indicator consistently on Weapon Details and God Roll Finder results. Results still display only matching perks; Weapon Details still displays the complete applicable perk pool.
- When displaying a perk description, use the Manifest description corresponding to the actual normal or enhanced variant being inspected. Do not substitute a normal description for an enhanced variant or vice versa.
- Verify normal/enhanced variant relationships and weapon-specific availability during implementation; do not rely solely on identical names or assume every weapon can enhance a perk.
- The future Perk Search page must also distinguish enhanced variants with the same gold indicator and display their corresponding descriptions. The page itself remains outside MVP scope.

### 2.10 Offline behavior

**Provisional scope:** Full offline artwork remains a target, conditional on permission. Provisional offline testing covers local game data and readable functional-icon fallbacks; it does not satisfy the full offline artwork requirement. See the [provisional implementation amendment](#4-scope-notes-and-implementation-decisions).

- After successful initial game data installation, all core MVP features must work without internet access, including Weapon Search, God Roll Finder, autocomplete, Weapon Details (including exotic catalysts), perk inspection, and locally stored artwork.
- Internet access is required only for network-dependent data operations: checking for updates, downloading or updating game data, repairing game data, and retrieving missing artwork.
- If the current remote Manifest version cannot be verified, allow continued use of the last usable local database and display a warning that game data may be outdated; do not claim an update is available unless one has been confirmed. Retain any already-known outdated status until a successful update or verification resolves it.
- If no usable local database exists, initial setup requires internet access and a successful game data installation. Follow the retry behavior in section 2.6.
- Use readable functional-icon name fallbacks and decorative placeholders when offline; retry permitted downloads when internet access is available. Network failure must not prevent use of otherwise valid local game data.

### 2.11 Data accuracy and validation

- Identify each weapon version by its unique Bungie item hash, not by weapon name.
- Return only weapons capable of supporting the requested perk combinations in a valid roll, following the OR-within-group and AND-across-groups rules in section 2.2.
- Validate trait column assignments and weapon-specific normal/enhanced perk availability; do not infer compatibility from names alone.
- Accurately represent the installed Manifest's weapon stats and perk descriptions, including variant-specific descriptions. Correctly associate exotic catalysts with their respective weapons.
- Validate newly processed game data before activating it or recording the new Manifest version. Preserve the last usable database if validation fails.
- Display N/A or an equivalent unavailable indicator for missing applicable information rather than inventing values; omit nonapplicable stats as specified in section 2.3.
- Maintain automated regression tests using synthetic deterministic examples of weapon versions, valid and invalid perk combinations, perk columns, enhanced variants, exotic exclusions/catalyst associations, and database validation. Separately verify against the real unmodified Manifest in private local integration where permitted; record its version and sanitized findings without committing or uploading actual content.

## 3. Stretch goals (outside MVP)

- **Android phone and tablet support:** Deferred by the owner on December 11, 2026. Evaluate compatibility, persistent storage, navigation, responsive layouts, automated UI testing and costs before implementing support. Track feasibility in [#20](https://github.com/BraxtonBrown4/destiny-2-god-roll-finder/issues/20); no Android testing or release is required for the MVP.
- **Drop sources:** Show where weapons can be acquired, either on Weapon Details or a page reachable from it.
- **Weapon-type browsing in God Roll Finder:** Use the existing God Roll Finder, not a separate browser page. Select exactly one weapon type and leave the other filter groups unrestricted; pressing Search lists every eligible weapon of that type, including distinct versions and unobtainable weapons. The existing MVP filter semantics already support this for non-exotic weapons; do not create duplicate functionality or change MVP requirements. Whether a future browse mode includes exotics needs separate owner approval; the existing exotic exclusion remains in force.
- **Loot Finder (concept — needs refinement):** Add a dedicated search page alongside Weapon Search, God Roll Finder and future Perk Search/Armor Finder. Browse all known drops and filter by one or more applicable in-game sources, including planets/destinations, public events, strikes, dungeons, raids, seasonal events and other activities. Aim to cover all reward types, including weapons, armor, cosmetics, materials and other items where reliable records exist. Refine source hierarchy, encounter-specific pools, historical versus current availability and filter behavior before implementation. Reuse acquisition data from the Drop sources stretch goal; identify incomplete or unverified loot pools and do not claim completeness without evidence.
- **Database-grounded AI finder (concept — needs refinement):** Provide a narrowly scoped natural-language lookup assistant for finding existing app records, such as armor with a described passive or weapons with a desired effect. Return structured, validated results linked to actual database item identifiers, distinguishing exact matches, clearly labeled similar matches and no verified match. Include a tappable in-app link on every exact or similar item result that opens its corresponding details page using the validated item identifier. Reuse the existing details routes (including future armor and other supported item details); never fabricate a route or item link, and explicitly indicate when a details page is not available. Restrict the assistant to read-only allowlisted, parameterized retrieval through existing repository/search interfaces, with bounded queries and response sizes; do not permit arbitrary SQL, writes, app-control actions, general-purpose chat or unsupported factual claims. Use installed database records as the sole factual authority; model-generated text must not invent items or effects. Investigate a local Llama-family or other suitable model and retrieval approach (not necessarily custom training), device performance, model licensing, privacy, grounding and cost before implementation. No paid service or dedicated backend is approved. Armor, perk and loot results depend on the relevant future data coverage.
- **Multiple tabs:** Browser-style tabs for Weapon Search, God Roll Finder, and weapon details, allowing users to keep multiple weapons/views open.
- **Grouped weapon versions across search and details (concept — needs refinement):** Group related releases, reissues and variants into one weapon result across all weapon-returning search types, including Weapon Search, God Roll Finder and future applicable search views. In shared Weapon Details, provide a way to cycle through or select the individual versions (for example, a version selector, tabs or a multi-select-style control; exact interaction remains undecided). Preserve each version's unique item hash, stats, image references, availability and actual compatible perk pools; never combine perks or stats across versions to imply a roll that cannot exist. Investigate reliable grouping identity beyond matching names, treatment of Adept and other variants, group eligibility when only some versions match applied filters, how to identify matching versions in details, counts, ordering and initial selection. Preserve the existing exotic exclusion in God Roll Finder. MVP searches continue returning each distinct version separately; no grouping implementation or new storage is authorized by this concept.
- **Weapon stat comparison:** Compare stats of two selected weapons.
- **Weapon release date:** Display the original release date of the specific weapon version on Weapon Details where reliable data is available. Investigate date sources; do not substitute the Manifest update date or invent an exact date.
- **Additional weapon filters:** Allow users to narrow weapon versions by availability (currently obtainable or currently unobtainable), crafting/recrafting eligibility, enhanceable status, and Adept status. These are optional filters over the full set of eligible weapon versions, not default exclusions. Investigate reliable data sources and define the precise crafting/recrafting and availability semantics during stretch-goal planning. Do not assume availability can be determined from the Manifest alone.
- **Favorites / saved god rolls:** One unified Favorites page or tab, accessible through app navigation, for desired weapon rolls and armor to farm. Do not create a separate generic weapon bookmark collection. Save or unfavorite using the favorite icon on the corresponding Details page, and store the desired item version and compatible selected roll choices locally. The Favorites view displays each saved item icon and its desired roll; tapping the item icon opens its corresponding Details page. Allow individual unfavorite and multi-select removal. Confirm multi-select removal by default; cancelling leaves the collection unchanged. Provide a persistent Settings toggle to disable the multi-select removal confirmation, enabled by default. Armor support depends on the future Armor Finder and Armor Details functionality. Refine layout, armor roll representation and duplicate-roll behavior during stretch-goal design. No account or backend is required.
- **Owned-roll overlays on Weapon Details (concept — needs refinement):** With optional account authentication, display actual owned rolls of the selected weapon version across character inventories and Vault. Use distinct colored rings around perks to identify each owned weapon instance, including multiple indicators when instances share a perk. Refine the setting, instance selection, legend, overlap, accessible non-color identification and socket/roll semantics later. Verify OAuth, read permissions, privacy and data freshness before implementing; no login is required for the MVP.
- **Inventory and Vault Finder (concept — needs refinement):** Provide a separate authenticated view for searching owned weapons across characters and Vault by weapon name, perks, or both. Show where matching instances are stored and explore explicit user-authorized transfers between eligible locations to improve inventory management. Refine filters, layout, transfer behavior and constraints; verify API support, least-privilege read/write permissions, credential safety and privacy before implementation. No account access or transfers are part of the MVP.
- **Matching perk highlights on Weapon Details:** When opened from a God Roll Finder result with applied trait perk filters, highlight the matching perks in their respective columns on the full Weapon Details page. Use the applied search context rather than pending filters. Keep the complete perk pool visible; do not highlight perks when opened through ordinary Weapon Search.
- **Full-size weapon screenshots:** Display higher-resolution weapon artwork; download and caching strategy to be decided later.
- **Masterworks and comprehensive weapon stats:** Show all possible masterwork options for the specific weapon version where applicable, and expand Weapon Details to show all reliably available applicable weapon stats. Distinguish actual stats from potential masterwork bonuses; do not invent unavailable values. Investigate Manifest coverage and any additional data needed.
- **Optional weapon artwork background (provisional UI stretch goal):** Provide a user setting to use the selected weapon’s artwork as the Weapon Details background. Adapt foreground text and icons to local background contrast (light on dark, dark on light); use a subtle text shadow or translucent overlay (scrim) for mixed light and dark backgrounds when needed; switching between black and white text alone may not ensure sufficient readability. Use a more opaque content surface if necessary. Preserve readability and accessibility, support the normal layout when disabled or artwork is unavailable, and evaluate image storage/performance. Verify contrast (target WCAG AA), missing-artwork fallback and phone/tablet layouts. Off by default is a proposal, not a finalized setting. Final design may change during implementation review; not an MVP requirement.
- **Light and dark mode:** Support app-wide light and dark appearance options, selectable through Settings. Final theme colors, default appearance, system-theme following, persistence and selection control will be decided when implementing the stretch goal. Consider shared semantic color tokens during MVP visual implementation to facilitate future themes without requiring theme switching in the MVP. Maintain readable contrast across both themes, including the optional artwork background if implemented.
- **Automatic Manifest updates (Settings):** Add an opt-in Auto Update setting that automatically starts a confirmed available Manifest update on fresh app launch without requiring the Update Now confirmation. When disabled, retain the existing Update Now / Skip Update prompt. Keep update progress visible and preserve the failure recovery flow regardless of the setting: Retry remains available after a failed version check, installation or update, and Skip remains available whenever a usable local database exists. Never automatically skip an error, hide recovery controls, or enter an uncontrolled retry loop. With no usable local database, initial installation is required and only Retry is available on failure. Preserve the last working database and stale/unverified-data warnings as required by section 2.6. The exact setting label and default will be reviewed during stretch-goal implementation; manual updates remain available.
- **Automatic search results:** Improve the God Roll Finder UI by automatically refreshing weapon results when filters change, without requiring a manual Search button. Consider debouncing and efficient local queries during implementation.

- **Perk Search:** Add a separate page, similar to Weapon Search, that searches both perk names and descriptions/definitions so users can find perks by name or by their effects when they cannot remember the names. Display matching perk names, icons, and descriptions, distinguishing enhanced variants with the gold indicator and their own descriptions as described in section 2.9. Exact matching and ranking behavior will be defined later.

- **Armor Finder / Armor Search (concept — needs refinement):** Discover armor by name and by passive or effect, show where it drops or can be acquired, and provide a simple reusable Armor Details page with full in-game passive descriptions and all available visual variants, including ornaments where supported. Refine armor categories, set bonuses, exotic passives, filters, reliable acquisition data, visual variant grouping, artwork storage and layout before implementation.
- **Exact numerical perk and armor passive mechanics and hidden weapon stats (concept — needs refinement):** Extend the comprehensive weapon stats goal to cover hidden and derived stats. Show exact verified numerical effects for every weapon perk and applicable armor passive alongside its original description, including damage and stat bonuses, durations, cooldowns, activation conditions, stacking limits and relevant normal/enhanced, exotic, and PvE/PvP differences. Establish reliable data sources, licensing, patch-version provenance, validation and update strategy; explicitly identify unknown or unverified values rather than inventing numbers. Share the data across Weapon Details, perk inspection, future Perk Search and Armor Details.
- **Weapon damage/DPS calculator (concept — needs refinement):** Prefer an integrated addition to the existing Weapon Details page for the selected weapon version, rather than a separate mandatory page. Allow selection of compatible perks and applicable armor passives and other verified effects; estimate per-hit damage, burst and sustained DPS, total damage and comparisons using verified damage, fire rate, reload, duration, stacking and combat-context mechanics. Display inputs, assumptions, data version and limitations. Refine exact UI, calculation scenarios, reliable data, validation against in-game measurements and handling of unknown mechanics. Reuse the numerical mechanics and armor data above.

- **Conditional advertising:** Nonintrusive ads only after the MVP and written commercial-use permission from Bungie; see section 7.

## 4. Scope notes and implementation decisions

- **Approved technical amendment (December 8, 2026):** React Native with Expo and Expo Router, using TypeScript rather than JavaScript for application source. Start from Expo’s `blank-typescript` template, configure strict TypeScript checking, use `.ts`/`.tsx` and require `npm run typecheck` (`tsc --noEmit`) in CI. Validate external Manifest/API data at runtime. No product scope or cost change. See `CODING_STANDARDS.md` v1.2.

- Previously discussed features are not automatically carried into the new MVP. A general rarity filter and Include Exotics toggle are excluded. Exotic weapons are always excluded from God Roll Finder but supported in Weapon Search and Weapon Details, including catalysts. Offline support is confirmed in section 2.10; favorites remain a stretch goal. Launch-time Manifest version checking and user-approved updates are confirmed in section 2.6; persistent artwork storage and synchronization are confirmed in section 2.7; Settings and data management are confirmed in section 2.8.
- **Approved provisional implementation amendment (December 15, 2026):** Develop against two separate logical SQLite databases, app-owned state and the original unmodified read-only Bungie Manifest. Use repository contracts, isolated in-memory mapping and constructor injection. Stage and validate the original database before activation. Keep normalization and persistent image storage deferred pending explicit clearance; preserve those requirements in issues #145 and #146 and existing synchronization/cleanup tickets. Use synthetic fixtures in required CI and permitted private real-Manifest integration and physical-device benchmarks. See the [provisional architecture](ARCHITECTURE.md#provisional-read-only-manifest-plan-owner-approved-december-15-2026).
- For provisional development, section 2.7 persistent downloads, synchronization and offline artwork, and the associated Settings/retry and Definition of Done criteria, remain conditional and must not be implemented or marked complete before permission. The shared remote image service is permitted for real assets only to the extent authorized, with no persistent cache; otherwise use synthetic assets. Prioritize actual perk/frame icons for identification; use accessible perk/frame names and inspection when unavailable, and placeholders for decorative artwork. Core offline data queries remain a goal; missing offline icons are an explicit interim limitation, not full offline MVP completion. No new requirement to persist search state across restarts.
- After clearance, actual image files belong in the private persistent app filesystem, and their local references and synchronization status in app-owned SQLite. Download perk/frame icons first, then thumbnails and other permitted images; deduplicate by source path. Keep image synchronization independent of Manifest usability. No full-size screenshots or new paid services are authorized.
- **Recommendation #18 — UI design note:** Prefer collapsible God Roll Finder filter menus to conserve screen space, with compact icons or labels showing the number of selected options in each filter group (e.g., 2 elements, 3 weapon types). Collapsing menus should preserve selections and not execute a search. Final layout, iconography, default expansion state, and placement of the selection summaries are deferred to the relevant feature implementation; this is not a strict MVP acceptance criterion.
- Slot names use standard Destiny terminology to distinguish equipment slots from ammo types.
- The two perk inputs are interpreted as the first and second trait columns, rather than barrel and magazine columns. This mapping should be confirmed against the data model during implementation.

## 5. Deferred UI and implementation decisions

**Recommendation #4 — UI design notes (not strict acceptance criteria):**

- Initially expand all weapon type groups; preserve their collapsed/expanded state when navigating to Weapon Details and back.
- Show a distinct instructional state before the first search. No overall result count is required at this time; per-group counts are confirmed.

**Recommendation #13 — Resolved:** Exotic weapons are excluded from God Roll Finder; the proposed toggle and separate exotic search filter are removed. Exotic Weapon Details support, including catalysts, is approved. Verify exotic socket and catalyst representation during implementation.

## 6. Legal and release considerations

- Develop an independent, unofficial app using Bungie's documented API and Manifest, with original code, UI, and branding. Do not copy light.gg's proprietary content, code, or branding.
- Verify the current Bungie API terms, game-content usage rules, trademark requirements, attribution, and permission to store/display artwork before public release. Apple's review process may require documentation of third-party content rights.
- Include the following exact notice from Bungie's Game Content Usage Rules in the MVP's visible in-app legal attribution and README, alongside a separate unofficial-app disclaimer: “© Bungie, Inc. All rights reserved. Destiny, the Destiny Logo, Bungie and the Bungie logo are among the trademarks of Bungie, Inc.”
- Proposed placement is Settings / About / Legal, first-run setup and README. Confirm with Bungie whether these locations suffice and whether individual screens, images or third-party assets require additional notices. Attribution does not grant additional content-use rights; legal clearance remains a public-release gate.
- Bungie's current IP guidance requires permission and a license for profiting from its assets. Historical API terms also identify advertising as commercial use. The current full API terms could not be retrieved during this review; exact permissions and obligations remain to be verified. Do not assume that another fan app's advertising grants permission for this app.
- Resources: [Bungie IP guidelines](https://help.bungie.net/hc/en-us/articles/360049201911-Intellectual-Property-and-Trademarks), [Bungie Terms of Use](https://www.bungie.net/7/en/Legal/terms), [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

## 7. Conditional monetization (post-MVP)

- Advertising is an approved conditional stretch goal, not an MVP deliverable.
- Whenever monetization is proposed for this project, contact Bungie for prior written commercial-use permission covering the API, Manifest data and artwork before implementing or enabling any revenue-generating feature. Verify the current API terms and applicable licensing conditions. If permission is unavailable, do not monetize Bungie assets.
- Evaluate nonintrusive banner advertisements (e.g., Google AdMob), privacy disclosures, consent, age suitability, platform policies and costs. Avoid interrupting searches, updates or offline use. No advertising SDK or monetization feature is required for the MVP.
- A one-time ad-removal purchase and other revenue features remain unapproved future options; they require separate discussion and applicable permissions. Revenue depends on actual served impressions and effective CPM; do not assume profitability.
- Resources: [AdMob](https://admob.google.com/), [React Native Google Mobile Ads](https://docs.page/invertase/react-native-google-mobile-ads), [Apple privacy guidance](https://developer.apple.com/app-store/user-privacy-and-data-use/).

## 8. Definition of Done (approved)

**Provisional scope:** The original completion criteria below are preserved. Provisional development and verification do not count as completion of permission-dependent persistent image requirements. See the [provisional implementation amendment](#4-scope-notes-and-implementation-decisions).

### Functionality

- [ ] All approved MVP requirements implemented.
- [ ] Weapon Search and God Roll Finder fully functional.
- [ ] Weapon Details supports legendary and exotic weapons.
- [ ] Manifest updates and image synchronization functional.
- [ ] Settings and data management functional, including developer-only diagnostic logging.

### Quality assurance

- [ ] Every feature has accompanying automated tests where technically possible, with documented manual verification for remaining criteria; all required suites pass.
- [ ] Required code-quality and coverage gates pass, with any approved limitations documented.
- [ ] Perk combinations and weapon stats verified.
- [ ] No known critical or high-severity bugs.
- [ ] Loading, error and empty states tested.
- [ ] Offline functionality verified.
- [ ] Failed Manifest update recovery tested.

### Performance

- [ ] Search results load within an acceptable time.
- [ ] Smooth scrolling through large result sets.
- [ ] Actual database and image storage measured.
- [ ] No significant memory or stability issues.

### Release readiness

- [ ] Successfully tested on a physical iPhone and on the approved compatibility matrix, including iPad simulator coverage and physical iPad testing if available; Android coverage is outside the MVP.
- [ ] Project setup and architecture documented.
- [ ] All MVP GitHub tickets completed, linked to merged PRs, with verified acceptance criteria.
- [ ] Required GitHub Actions checks and merge protection configured and verified (section 9).
- [ ] Outstanding noncritical improvements documented.
- [ ] Legal requirements verified before public distribution.

Set measurable performance targets during development using actual device testing. MVP completion for personal use does not require public App Store distribution, paid developer membership, or monetization. Legal verification is a separate public-release gate. All checkboxes are initially unchecked because approval of the criteria does not establish implementation or verification.

## 9. Development workflow and merge quality gates

Use GitHub Issues, GitHub Projects, pull requests (PRs) and GitHub Actions. These are engineering requirements for the MVP, not end-user features. Configure the repository and demonstrate enforcement before feature development proceeds beyond repository bootstrap.

### 9.1 Ticket requirements

- Every implementation ticket needs explicit, individually verifiable acceptance criteria (AC).
- Use the issue template to describe scope, acceptance criteria and verification expectations. Review the linked ticket during technical review.
- Every implementation ticket must be linked to at least one PR before completion. Research tickets may link a PR containing documented findings. Parent epics/milestones are planning containers; their implementation child issues carry the PR requirements.
- Every PR targeting `main` must reference at least one valid, open implementation issue in the repository using a closing keyword (e.g., `Closes #42`) for work it completes. If multiple PRs are needed, interim PRs use a non-closing reference (e.g., `Refs #42`) and identify the specific criteria addressed; the final PR must verify all criteria and use the closing link. Do not close the ticket prematurely.

### 9.2 Acceptance criteria verification

- Link the ticket and explain how the evidence supports the applicable criteria. Use concise prose, test names, run links or observations as appropriate.
- Every new feature must include accompanying automated tests for its objectively testable behavior, including relevant success, failure and edge cases; tests should be delivered with the feature PR. Bug fixes must include regression tests where reproducible. Map tests to acceptance criteria; for behavior that cannot be reliably automated, document the reason and record manual verification (e.g., physical iPhone behavior, visual layout or accessibility). Research/documentation-only tickets require appropriate verification rather than artificial tests. Do not remove, skip or weaken tests just to pass CI. Existing required suites must continue to pass.
- All ticket AC must be met and verified before its closing PR can merge; all criteria in an interim PR's declared scope must be verified before that PR can merge. Require truthful evidence and maintainer review where available. A checked box is not proof that an AC is met.
- Technical review must confirm the current issue, criteria, scope, supporting evidence and PR title. Revisit changes before owner approval. No prescribed evidence layout is required.

### 9.3 Required CI and branch protection

- Run GitHub Actions on every PR into `main` and on new commits. Use synthetic deterministic test fixtures with explicit fixture versions; no live Bungie API, actual Manifest, downloaded assets or credentials in required CI. Private real-Manifest verification records the actual Manifest version separately.
- Required merge gates: branch and commit checks, dependency audits, secret scanning, the separate SonarQube quality gate, strict TypeScript checking, linting, and all established automated test suites (unit, component and database integration; add further suites as they are adopted). Use stable check names, fail on errors, and do not treat skipped or missing required suites as passing. Add an aggregate gate if needed to enforce this consistently.
- Use a GitHub branch ruleset or branch protection rule for `main`: require PRs, require successful status checks, require the branch to be current with `main`, prohibit force pushes and direct pushes, and avoid administrator bypasses for normal development. Guard changes to CI/validation logic against weakening the checks. If another reviewer is available, require independent review and dismiss stale approvals; do not configure a mandatory independent approval that would deadlock a solo developer.
- Close tickets only when their final linked PR merges and all acceptance criteria are verified. Keep GitHub Projects synchronized with issue/PR status where supported. Require manual evidence or review of device-specific criteria that CI cannot establish.
- Verify passing and failing automated checks on controlled PRs, including stale branches and test failures. Review missing ticket links or evidence as blockers during technical review. Document any bootstrap exception and repository setup steps.
- GitHub Free supports protected branches/rulesets on public repositories; a private personal repository requires GitHub Pro for these protections. If the repository remains private on Free, Actions can report failures but cannot reliably enforce the merge prohibition using these protections. The repository has been created as public; configure and verify hard enforcement during bootstrap; do not publish credentials or Bungie artwork/database dumps just to obtain free protections.
- References: [Issue forms](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-issue-forms), [Issue/PR linking](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue), [Protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), [Rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets).

### 9.4 Code quality and coverage (recommended tooling; validate during bootstrap)

- Evaluate SonarQube Cloud as the preferred free static-analysis service; integrate its PR analysis and quality gate with GitHub Actions if the selected repository and plan support it. Require a passing quality gate once adopted. SonarQube Cloud offers free public-project analysis and a limited free private-project plan (up to 50,000 analyzed lines across the organization, subject to other plan limits). The free self-hosted Community Build does not natively offer full branch/PR analysis and requires maintenance; do not add a dedicated server solely for it. Confirm the cloud plan's PR analysis limits and permissions during setup.
- Use ESLint with Expo's configuration for TypeScript/React rules, Prettier for formatting, Jest with jest-expo for unit tests and coverage, React Native Testing Library for component tests, and deterministic SQLite integration tests against real SQLite where feasible. Verify native Expo SQLite behavior on a simulator or physical device; do not present mocked database tests as real integration tests. Evaluate Maestro's local open-source runner for end-to-end testing; paid cloud device testing is not required.
- Initial new-code coverage target of at least 80% is approved; verify measurement during bootstrap. Approved quality conditions include at most 3% new-code duplication, zero unresolved blocking security issues, all required checks passing, and applicable reliability/security/maintainability conditions and security hotspot review. Exact measurement and configuration remain pending bootstrap. Measure and document coverage independently with Jest; validate approved coverage thresholds and agree on meaningful exclusions before implementing required checks. Coverage is not evidence that all AC are met. Sonar imports test coverage reports (e.g., LCOV); it does not run the tests itself.
- Evaluate free dependency and secret checks (npm audit, Dependabot alerts/updates, Gitleaks CLI) and require actionable security findings to be addressed or explicitly reviewed. Do not expose secrets, full Manifest dumps, downloaded artwork, or sensitive data to CI or third-party analysis services.
- Fallback if SonarQube Cloud is unavailable or exceeds free limits: retain required TypeScript checking, ESLint, Prettier, Jest coverage and tests; consider ESLint SonarJS rules and a local duplication checker such as jscpd. This is a practical free substitute, not full feature parity. No paid upgrade without explicit approval.
- References: [SonarQube Cloud plans](https://docs.sonarsource.com/sonarqube-cloud/administering-sonarcloud/managing-subscription/subscription-plans), [Sonar quality gates](https://docs.sonarsource.com/sonarqube-cloud/standards/managing-quality-gates/introduction-to-quality-gates), [Community Build GitHub integration](https://docs.sonarsource.com/sonarqube-community-build/devops-platform-integration/github-integration/introduction), [Expo testing](https://docs.expo.dev/develop/unit-testing/), [Expo ESLint and Prettier](https://docs.expo.dev/guides/using-eslint/).

## 10. Free-first development and cost disclosure

- Prefer free tools, local development and open-source alternatives. No paid subscription, upgrade, hosted service or spending without explicit approval. Each relevant ticket, architecture decision and setup guide must identify costs, free-tier limits, free alternatives and their limitations; explicitly state when no equivalent free alternative has been identified. Recheck pricing and eligibility before adopting a service.
- Target $0 incremental development/hosting cost using the existing Mac and iPhone. No dedicated application backend. Network access, hardware and possible licensing costs are not included in this target.

| Functionality                                  | Free approach                                                                                                                 | Limits / when payment may be necessary                                                                                                                                                                                                  |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source control, issues and project board       | GitHub Free                                                                                                                   | Public or private repositories; visibility decision remains open.                                                                                                                                                                       |
| Enforced PR-only merging and required checks   | Public repository on GitHub Free                                                                                              | For a private personal repository, GitHub Pro is needed for native protected branches/rulesets; no equivalent free native hard merge gate identified. Private Free Actions checks and manual discipline are not equivalent enforcement. |
| CI                                             | GitHub Actions standard runners for public repos; private repos have included quotas; local/self-hosted runners also possible | Keep usage within free allowances; disable paid overages or set a zero spending limit where available. Self-hosted runners require hardware and maintenance; do not expose an unsafe runner to untrusted public PRs.                    |
| Code quality                                   | SonarQube Cloud free plan, or local lint/coverage/duplication tools                                                           | Cloud quotas and capabilities vary; paid advanced features not required.                                                                                                                                                                |
| Tests                                          | Jest, jest-expo, React Native Testing Library, local SQLite and local device/simulator tests                                  | No paid testing service required; cloud device farms optional, not MVP.                                                                                                                                                                 |
| iOS development                                | Expo Go, Xcode, iOS Simulator, local development builds with a free Apple account                                             | Expo Go supports only bundled native modules; free personal signing has limitations including periodic renewal. Paid cloud builds are not required.                                                                                     |
| Public iOS App Store distribution / TestFlight | No equivalent free route for these specific distribution channels for this project identified                                 | Apple Developer Program normally US $99/year; not required for personal MVP testing. Recheck fee and eligibility before release.                                                                                                        |
| Game database and artwork                      | Bungie API and local SQLite/files                                                                                             | Subject to Bungie terms, API limits and content rights; commercial licensing costs unknown, if any.                                                                                                                                     |
| Advertising                                    | Not in MVP                                                                                                                    | Written Bungie permission required before monetization; fees and compliance obligations unknown.                                                                                                                                        |

References: [GitHub pricing](https://github.com/pricing), [Actions billing](https://docs.github.com/en/actions/concepts/billing-and-usage), [Protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches), [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/), [Apple developer membership](https://developer.apple.com/programs/).

Repository bootstrap must document the selected free plan, verify actual PR gates with failing and passing examples, and flag any costs or enforcement limitations before feature development. Engineering standards and the approved developer-only diagnostics amendment do not authorize paid services.

## 11. Coding standards (approved; implementation pending)

Follow the finalized companion `CODING_STANDARDS.md` v1.2. All eight engineering standards are approved, including naming, formatting, architecture, Git/PR, testing, compatibility, security, error handling, logging, documentation (no separate ADRs) and automated enforcement/quality gates. Enforce objective rules locally and in required CI wherever practical, following the free-first policy in section 10. The approved standards do not authorize expenses or establish that tools have been configured. Developer-only diagnostics are explicitly included in section 2.8.1.

### 11.1 Compatibility and UI testing requirements (approved)

- Before feature development, document the supported OS versions, device families and toolchain versions, and define a device/OS compatibility test matrix. Test the minimum and current supported OS versions where available, compact and large phone displays, and at least one physical iPhone. Exact support targets and runner implementation remain pending bootstrap; test cadence is approved in `CODING_STANDARDS.md`; do not claim untested platform support.
- Every UI feature requires accompanying automated component tests where feasible, plus end-to-end UI coverage for applicable user flows. Require applicable automated tests to pass before merging and document manual device/visual verification for criteria that cannot be automated. Verify app/dependency upgrades, database migrations and preservation of existing game data and settings.
- Use free local tools and CI within available quotas. Document and obtain approval for any limitations or functionality with no free equivalent. See `CODING_STANDARDS.md` sections 5.1–5.2 for approved execution policy and pending implementation details. No paid device farm is approved. iPhone and iPad are the MVP targets; Android phone and tablet support is deferred to stretch goals.

### 11.2 Device scope amendment (iPhone and iPad; Android deferred)

- MVP supports iPhone and iPad, with responsive layouts suitable for both phone and tablet screen sizes. Exact minimum iOS/iPadOS versions, orientations and matrix are decided during bootstrap. No separate tablet feature set is required.
- Android phone and tablet support is a stretch goal, not an MVP target. The owner approved this scope amendment on December 11, 2026. The feasibility spike in #20 is no longer a prerequisite for feature development. Retain existing MVP order identifiers; former order 18 is retired, leaving 74 numbered MVP tickets and 20 bootstrap milestones.
- Share React Native application logic and UI where practical. Test MVP platforms using local Xcode simulators, Maestro and physical devices where available. Android emulator and device verification is deferred with Android support. Record untested devices explicitly. Android store distribution is separate from MVP development and must follow the free-first policy.
- References: [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/), [Expo Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/), [Expo app configuration](https://docs.expo.dev/versions/latest/config/app/), [React Native window dimensions](https://reactnative.dev/docs/useWindowDimensions).

### 11.3 Incremental UI/UX review during implementation (approved)

- Design and review screens incrementally in Expo as their implementation tickets are developed. A separate pre-development wireframe or prototype phase and a separate UI design document are no longer required. Record approved UI decisions in this document or the applicable GitHub tickets, with UI acceptance criteria, tests and manual visual/device evidence. Obtain approval for scope changes.
- Suggested screen review order: startup/loading/updates, Home, hamburger drawer, Weapon Search, God Roll Finder, shared dynamic Weapon Details/perk inspection, Settings/developer mode, and cross-screen visual/accessibility review. Perk Search remains stretch only. This is a review sequence, not a mandatory user navigation sequence or a dependency schedule.
- Review phone and tablet layouts, navigation, visual system, update and offline warnings, accessibility and loading/error/empty states. Exact colors, logo, animation, typography and layout remain unapproved until reviewed. Use real progress when measurable, otherwise indeterminate feedback.
- Figma is optional and currently paused. [Existing Figma workspace](https://www.figma.com/design/RuUK4GjKvap8z6mE9ApnNY/Destiny-2-God-Roll-Finder) is retained for reference only (Wireframes, Visual Design, Components & Prototypes). The earlier bottom-navigation concept is superseded by the approved hamburger drawer. Existing mockups are not final design approvals. No paid design tooling authorized.
