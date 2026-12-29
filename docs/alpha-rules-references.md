# Trouble Brewing alpha: rules and content reference map

Research date: 24 December 2026. Start at the [Blood on the Clocktower wiki main page](https://wiki.bloodontheclocktower.com/Main_Page). This map tells an implementing agent what to consult; it is not a rules engine specification or proof that all edge cases are settled. The [product spec](product-spec.md) defines scope and behavior. The physical game's rulebook, Trouble Brewing almanac, setup sheet and both sides of its night sheet are additional references and should be compared with the wiki before implementation.

## Core rules

- [Setup](https://wiki.bloodontheclocktower.com/Setup): table setup, physical grimoire and starting a game. Use the physical setup sheet for player-count distributions and verify all applicable count modifications.
- [Rules Explanation](https://wiki.bloodontheclocktower.com/Rules_Explanation): day and night flow, nominations, voting, execution and the dead player experience.
- [Glossary](https://wiki.bloodontheclocktower.com/Glossary): definitions including registration, neighbors, execution, nominations, ghost votes, first night and win conditions.
- [Abilities](https://wiki.bloodontheclocktower.com/Abilities): timing, loss and restoration of ability, changes of character and the interaction of immediate triggers with night order.
- [States](https://wiki.bloodontheclocktower.com/States): life and death, alignment and character, drunkenness and poisoning, and consequences of changing states.
- [Teensyville](https://wiki.bloodontheclocktower.com/Teensyville): small-game context. Verify the exact applicable 5–6-player rules and evil-team information against the physical rulebook and night sheet; do not infer them solely from this page.
- [Script Tool](https://wiki.bloodontheclocktower.com/Script_Tool): context for scripts and their generated night sheets. For the alpha use the actual Trouble Brewing first-night and other-night sheets from the physical game; character pages also describe individual timings. Do not assume a generic custom-script order is identical to the edition's order.

## Trouble Brewing character content

The [Trouble Brewing index](https://wiki.bloodontheclocktower.com/Trouble_Brewing) links each character. Read every character's ability, how-to-run guidance, setup instructions, reminders, timing, examples and relevant interaction notes, rather than relying only on a one-line ability. Capture the source version for each entry.

- Townsfolk: [Washerwoman](https://wiki.bloodontheclocktower.com/Washerwoman), [Librarian](https://wiki.bloodontheclocktower.com/Librarian), [Investigator](https://wiki.bloodontheclocktower.com/Investigator), [Chef](https://wiki.bloodontheclocktower.com/Chef), [Empath](https://wiki.bloodontheclocktower.com/Empath), [Fortune Teller](https://wiki.bloodontheclocktower.com/Fortune_Teller), [Undertaker](https://wiki.bloodontheclocktower.com/Undertaker), [Monk](https://wiki.bloodontheclocktower.com/Monk), [Ravenkeeper](https://wiki.bloodontheclocktower.com/Ravenkeeper), [Virgin](https://wiki.bloodontheclocktower.com/Virgin), [Slayer](https://wiki.bloodontheclocktower.com/Slayer), [Soldier](https://wiki.bloodontheclocktower.com/Soldier), [Mayor](https://wiki.bloodontheclocktower.com/Mayor).
- Outsiders: [Butler](https://wiki.bloodontheclocktower.com/Butler), [Drunk](https://wiki.bloodontheclocktower.com/Drunk), [Recluse](https://wiki.bloodontheclocktower.com/Recluse), [Saint](https://wiki.bloodontheclocktower.com/Saint).
- Minions: [Poisoner](https://wiki.bloodontheclocktower.com/Poisoner), [Spy](https://wiki.bloodontheclocktower.com/Spy), [Scarlet Woman](https://wiki.bloodontheclocktower.com/Scarlet_Woman), [Baron](https://wiki.bloodontheclocktower.com/Baron).
- Demon: [Imp](https://wiki.bloodontheclocktower.com/Imp).

[Travellers](https://wiki.bloodontheclocktower.com/Travellers) and [Fabled](https://wiki.bloodontheclocktower.com/Fabled) are reference points for broader official support. Whether and which of them are required for the initial alpha remains open in the product spec; do not silently claim coverage.

## Implementation and verification checklist

1. Record the wiki access date and permanent revision links or equivalent identifiers for each source used, plus the physical edition and night-sheet version. The wiki can change; the links above are starting points, not a pinned complete snapshot.
2. Extract structured Trouble Brewing character data, setup effects and reminders, and derive first-night and later-night steps from the chosen edition's actual night sheet. Capture initial evil information and bluffs, with player-count exceptions verified against primary material.
3. Specify valid targets and answers, including Storyteller discretion, false information, possible registration, and the distinction between true and perceived roles. An app can know the recorded state yet still have multiple legal outcomes; do not force a single one.
4. Model timing, source and expiration of conditions; death and loss of ability; immediate triggers; role changes; protection; execution versus death; nominations, vote thresholds and ties; and end conditions. Preserve manual overrides and uncertainty as specified in the product document.
5. Translate examples and interactions into independent rules tests. Cover at least Drunk setup and perceived wake, Poisoner timing, Spy/Recluse registration, Fortune Teller red herring, Monk protection, Soldier, Ravenkeeper, Virgin, Slayer, Butler, Mayor, Saint, Scarlet Woman, Baron and Imp succession, including impaired states and relevant player-count boundaries. Cover each remaining character as well; this list is not exhaustive.
6. Where wiki, physical references or editions disagree, document the discrepancy and select a version with the Storyteller before claiming complete support. If a source is inaccessible or insufficient, mark the affected behavior unresolved; avoid manufacturing a rule or declaring full coverage.
