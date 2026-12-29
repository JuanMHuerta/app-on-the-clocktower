# Blood on the Clocktower — Storyteller app product specification

Status: first draft · 24 December 2026

This document is the product requirements and scope handoff. It contains the decisions needed to understand the project without the conversation that produced it. It is not a complete transcription of the game rules or an implementation design. Use the game references below to specify and verify rules behavior; where the rules or a product detail are unresolved, record the uncertainty rather than inventing behavior. The [market research](storyteller-app-market-research.md) is optional background, not a source of product requirements.

## Game context and reference material

Blood on the Clocktower is an in-person social deduction game. Players sit in a circle and receive secret characters with abilities and alignments; the Storyteller facilitates the game and privately maintains the true state. Play alternates between nights, when the Storyteller wakes players for abilities or information, and days, when players talk, nominate and vote. A grimoire is the Storyteller’s private record of players, characters and reminders. A script is the list of characters available for a game, not the list actually in play. The character bag is the set selected for distribution; it may differ from true roles because of setup effects. The Storyteller, not the app, physically communicates and administers the game.

Key terms: a **reminder** marks a condition or ability state; **drunk/poisoned** states can impair abilities and affect information; a **ghost vote** is a dead player’s limited vote; an **execution** and a **death** are distinct events; a **jinx** is an official interaction rule for particular characters. A **session** is a dated gathering with players; a **game** is one playthrough within it. Consult the [game glossary](https://wiki.bloodontheclocktower.com/Glossary) for authoritative definitions and exceptions.

The dedicated [Trouble Brewing alpha rules and content reference map](alpha-rules-references.md) lists the wiki pages for every alpha character, core rules, night-order sources and a verification checklist. An implementing agent must use it alongside this spec.

Rules and content references for implementation and testing:

- The group’s physical game rulebook, Trouble Brewing almanac, setup sheet and night sheet are the primary starting materials for the alpha. Identify the edition or snapshot used; do not infer complete rules from this product document.
- [Official wiki: setup](https://wiki.bloodontheclocktower.com/Setup) and [Trouble Brewing](https://www.wiki.bloodontheclocktower.com/Trouble_Brewing) provide game context and character references.
- [Publisher: custom scripts](https://bloodontheclocktower.com/pages/custom-scripts) and [wiki: script tool](https://www.wiki.bloodontheclocktower.com/Script_Tool) explain scripts and generated night sheets.

When sources differ, document the specific version and resolution before implementing the affected behavior. Full official character and variation coverage is a product goal, not an assertion that this document enumerates every rule.

## 1. Product vision

A Spanish-language digital grimoire and intelligent assistant for a Storyteller running Blood on the Clocktower in person. The app should handle as much game mechanics and record keeping as possible while the Storyteller remains in control of all decisions and the actual game. It should be fast, discreet and enjoyable to use while moving around a room with a phone or tablet.

This is a personal tool for the owner and a few friends, especially regular club sessions. It is not an online game or a player companion. The group owns and uses the physical game; role tokens are distributed physically.

## 2. Goals and product principles

- Provide a complete grimoire and in-person Storyteller assistant.
- Guide setup, nights, days and game completion, and maintain the true game state.
- Record as much useful structured data as possible through normal actions, without interrupting play. Details may be omitted permanently.
- Make reasonable rules-based changes automatically, explain their consequences and offer undo. Warn about conflicting manual changes but allow the Storyteller to proceed.
- Keep public information safe to display while moving around during the day; protect secret information whenever the device is shown to a player.
- Deliver a visual, dynamic, modern game experience. Usability and speed during play take precedence over decoration.
- Support offline play and local recovery across app closes and device restarts after the app and necessary content have been made available.

## 3. Audience, platform and scope

Designed for new and experienced Storytellers, primarily on Android phones and tablets. The first alpha can be an installable local web app. Spanish is the main app language. No additional language or accessibility requirements have been specified.

Full product scope includes all official characters, official scripts and official rules variations, plus custom scripts assembled from official content. Homebrew characters are out of scope. Content freshness is not a current requirement; the supported rules/content snapshot must nevertheless be identifiable so behavior can be understood.

The first playable alpha targets Trouble Brewing. It may be tested before complete official content coverage. Placeholder visual assets are acceptable.

Out of scope for now: player accounts, player companion interfaces, shared displays, co-Storyteller synchronization, online play, photo recognition, cloud sync and backup. Data export is not required for the alpha. The final platform and hosting approach remain open.

## 4. Sessions, players and setup

A session contains a date and a roster of players, and may contain multiple games. Player records have a reusable name and optional notes. Players may join or leave between games, and their seats can change. Starting another game with the previous game's players should be simple, while allowing roster and seating changes before the new game starts.

A game is set up before physical tokens are prepared and handed out:

1. Select or create a session and its players; arrange seats.
2. Choose an official or custom script and create a character setup. The app suggests a bag appropriate to player count and script; the Storyteller can change it.
3. Resolve setup choices, including characters that affect the bag. Show warnings where appropriate, but allow overrides.
4. Prepare the physical bag and distribute tokens outside the app.
5. The Storyteller privately enters each player's drawn character. The app maps it to the true role and initializes the game state.

For the Drunk, the Storyteller selects the presented Townsfolk character during setup. The bag contains that presented character's physical token. Assigning it to a player associates the player with the true Drunk role and their believed role; subsequent guidance uses the relevant true and perceived state.

The app may have only one active game at a time. A game must be completed or abandoned before another starts. Completed and abandoned games can be edited, with edits recorded in an audit history. Session records contain only date and players; game-specific information belongs to games.

## 5. Grimoire and visibility

The private grimoire shows seats and the complete true state needed to run the game: actual and perceived characters, alignment, life status, reminders, relevant effects and Storyteller notes. It supports quick navigation and reasonable direct edits throughout the game. Conflicts with the app's rules understanding produce warnings, not hard blocks. No explanation note is required for a manual edit.

The default daytime screen is suitable for nearby players to see while the Storyteller walks around: show public information such as player names and conceal roles, hidden effects and private notes. Private views must require a deliberate transition. Exact public fields and the transition mechanism are design decisions to validate during prototyping.

Player-facing screens must safely present the standard information needed by official characters and game procedures, including characters, players, numbers, binary answers and relevant prompts. They must not expose the grimoire behind them. Returning to private information requires a simple, clear deliberate action; no PIN is required. Test transitions, device rotation and app resumption for accidental disclosure.

## 6. Night assistant and game mechanics

The app has access to the complete true game state and provides a step-by-step night guide appropriate to the first and later nights. It identifies who to wake, what to say or show, the choices to offer, and how to enter those choices. The Storyteller can skip, revisit or add steps and manually update state as needed.

For information-gathering abilities, calculate and display the available valid answers from the current known game state. Where relevant, distinguish truthful answers from other answers available when an ability is impaired. The Storyteller may choose manually or request a random selection from the valid pool. Strategic recommendations are deferred.

After an action is recorded, apply known mechanical consequences and clearly show what changed. The app should detect apparent end-game conditions and propose ending the game; the Storyteller confirms or continues. The Storyteller remains responsible for the actual game and may override the app.

Rules guidance must make its assumptions and warnings understandable, especially when information is missing or the Storyteller has overridden state. Avoid silently treating an unknown value as a known one. Exact handling of conflicting or incomplete state should be specified in detailed rules and interaction design.

## 7. Day play

Provide a quick public-safe daytime view of the table and access to Storyteller actions. Record nominations, the nominator and nominee, and the final number of votes. Individual voters are not required. Support tracking relevant life and ghost-vote status, day events and manual changes. A total alone cannot identify which dead players spent their votes: permit the Storyteller to update ghost-vote status separately or leave it unknown, rather than inferring individual votes.

Record an execution and a death as distinct events. An executed player may survive, and a player may die independently of an execution. Apply known effects and protections when calculating consequences, and allow the Storyteller to correct either event.

## 8. History, statistics and edits

Capture structured information generated by normal use, including setup, roles played or presented, choices made, information shown, nominations, vote totals, executions, deaths, other state changes and game outcome where entered. Avoid requiring extra work that distracts from running the game. Unentered information can remain unknown indefinitely; do not invent missing events.

Retain enough per-game and per-player data for future analysis across games. The present priority is collecting useful data, not building a comprehensive statistics dashboard. Persistent players use names and optional notes, without accounts or complex setup. Completed or abandoned games are editable, and edits must be recorded, preserving what changed and when. Detailed audit presentation and retention policy are open design decisions.

Support a prominent undo/go-back action during play. An action and its automatically applied consequences should be reversible together; the interface should make clear what is being undone. Editing historical records and live undo should remain distinguishable in the stored history.

## 9. UX and visual direction

The product should feel like a contemporary game app, not a business dashboard or a bookkeeping ledger. Use a cohesive visual identity, clear game-state feedback, restrained motion and visual delight. Placeholder artwork is acceptable in the alpha.

Design around in-person operation: large touch targets, legible information on a moving phone or tablet, quick access to common actions, minimal typing and clear state changes. Common flows should be easy to operate while the Storyteller pays attention to the room. Responsive layouts should work on both phone and tablet. Visual effects must not slow down or obscure essential actions.

Daytime public-safe mode, private grimoire mode and player-facing reveal mode need visibly distinct states. Recovery and undo should be easy to find. Validate the interface during actual games and iterate on friction rather than assuming more data entry is always better.

## 10. Offline and reliability

After initial installation and availability of required content, starting, running, saving, completing and resuming a game should work without internet. Persist game state locally throughout play, including setup, history and pending state. Closing or restarting the app or device must not silently discard a game. Make save and recovery failures visible to the Storyteller.

Cloud hosting, synchronization, backup and export are deferred. Local-only storage means device loss, browser data clearing or storage failure may lose records; backup requirements should be decided before relying on the app as the only copy of valuable history.

## 11. Trouble Brewing alpha

The alpha should support a complete in-person Trouble Brewing game, including all Trouble Brewing characters and their relevant setup, first-night, subsequent-night and day interactions. It should implement the session, player, setup, physical distribution and role-entry workflows; private grimoire and safe day/reveal views; night guidance; manual and random valid-answer selection; action consequences and warnings; nomination and final vote counts; separate execution and death events; win-condition prompts; undo; local persistence; and editable completed/abandoned records with an audit history.

Test with a small group in real sessions. Use these criteria:

- Start a session, seat players, build a Trouble Brewing bag, assign physically drawn roles including the Drunk, and start a game.
- Run first and later nights with prompts and record choices; show standard private information without exposing secrets.
- Perform common daytime actions, record vote totals, and represent an execution where the player survives as well as a death without execution.
- Apply a supported consequence, inspect it, undo it, and manually override a warned state.
- Detect an apparent win and allow the Storyteller to confirm or continue.
- Close and reopen during offline play and recover the game; complete or abandon it and start another with an adjusted roster and seats.
- Edit a past game's record and verify the edit is recorded; leave optional data incomplete.
- Test the public daytime view and player-facing screens for secret disclosure on phone and tablet layouts.

The alpha requires a rules test suite and Storyteller playtesting, especially for impaired abilities, information validity, death prevention, setup and end conditions. Exact rule cases and expected outputs should be derived from an identified official rules snapshot before implementation.

## 12. Open decisions

- Exact UI for public/private transitions, night navigation, overrides and audit history.
- How to present uncertain state and calculate answer pools when data is incomplete or the Storyteller has overridden an effect.
- Content representation and source for official scripts, characters and rules; confirm applicable rights before any distribution beyond the intended private use.
- Technical stack, installation, local storage, eventual hosting and backup strategy.
- Which aggregate reports and visualizations to build after sufficient game data exists.
- Specific rules variations and detailed acceptance cases for full official-content support.
- Detailed behavior when a traveler joins or leaves during a game, and the exact scope of alpha support for travelers and optional rules; do not assume the between-game roster workflow covers these cases.
- How edited historical events affect later derived state and statistics, including how to expose inconsistencies without rewriting or inventing history.
