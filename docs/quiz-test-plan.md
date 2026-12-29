# Quiz-derived test plan

Source: [Blood on the Clocktower quiz selection](https://quiz.bloodontheclocktower.com/select), accessed 2026-12-29. Cases below are paraphrased test ideas, not executable tests. IDs refer to the order of questions within a quiz at the time of review; the source may change. Apply the relevant edition and character rules for each fixture. This is a Storyteller companion for physical games: assert prompts, allowed choices, recorded state and warnings where supported; do not assume the application enforces all social or discretionary rules.

The plan covers all nine English quiz sheets: 24 Fundamentals, 23 Travellers, 13 Fabled, 23 Trouble Brewing Easy, 21 Trouble Brewing Intermediate, and 25 each for Bad Moon Rising Easy and Intermediate and Sects & Violets Easy and Intermediate.

For each implementation, arrange the game state, perform the action at the stated phase, then assert both the result and any relevant state transition. A manual item can become a UI test only if the app provides the relevant prompt or record; otherwise keep it as a future feature or out-of-scope acceptance criterion.

Run the 204 named cases with `node --test tests/quiz.test.js`. They also run in `npm test`; `npm run check` includes the browser coverage. Sections without IDs use the prefixes TB-E, TB-I, BMR-E, BMR-I, SV-E, SV-I, T-E and FA-E, followed by the item number. The test runner reports four unimplemented Fabled workflows as TODOs. Cases involving spoken clues, madness, or discretionary rulings check the instructions and records the app actually provides.

## Fundamentals – Easy

| ID | Setup and action | Expected assertion / scope |
| --- | --- | --- |
| F-E-01 | Execute the Imp while an ordinary evil Minion is alive; no succession applies. | Good wins when the Demon dies. Include a separate Scarlet Woman succession case before asserting a general rule. |
| F-E-02 | Reduce the living players to two, including a living Imp. | Evil wins, subject to any special abilities or simultaneous effects that alter the outcome. |
| F-E-03 | With seven living players, a nominee receives four votes. | The nominee is on the block; execution is resolved at the end of the day, not immediately after the vote. |
| F-E-04 | In a ten-player vote, successive nominees receive four, five and seven votes. | The seven-vote nominee is on the block and is the execution candidate at day's end, assuming no further nominations or effects. |
| F-E-05 | Two nominees each receive five votes, tied for the highest tally. | No player is on the block from that tie; absent a later higher tally, nobody is executed. |
| F-E-06 | Three players remain alive, including the Imp, after a night death. | Do not declare an automatic evil victory merely because three players remain. |
| F-E-07 | A living player nominates someone, then attempts another nomination that day. | Flag or prevent the second nomination under ordinary rules. |
| F-E-08 | A living player votes on one nomination, then votes on another. | A living player's earlier vote does not consume their ability to vote again that day. |
| F-E-10 | A healthy living Fortune Teller acts at night. | Show the correct night step and allow two target selections; waking and communicating silently at the physical table is a Storyteller procedure. |
| F-E-11 | Start a game containing a Monk and advance from the first to the second night. | Do not schedule the Monk's selection on the first night; schedule it on subsequent nights while applicable. |
| F-E-12 | Execute an Empath. | Record the death without exposing their secret role or alignment through public-facing output. |
| F-E-13 | A player dies. | Retain the player in the game and seating; conversation at the physical table is outside the app's control. |
| F-E-14 | Execute the Empath, then advance to night. | Do not schedule the dead Empath's ordinary information action, absent an ability that changes this. |
| F-E-15 | A dead player attempts a nomination and uses their remaining vote. | A dead player cannot nominate; their dead vote can be used once, then is unavailable. |
| F-E-16 | Prepare an eight-player game with no setup-modifying abilities. | The bag contains five Townsfolk, one Outsider, one Minion and one Demon. |
| F-E-17 | Set up an eleven-player game with a Demon and two Minions. | First-night guidance identifies the Demon to Minions and Minions to the Demon; assert only the information the app actually presents. |
| F-E-18 | Prepare first-night Demon information in a standard game with seven or more players. | Offer three not-in-play good character bluffs; account for perceived characters such as the Drunk and relevant setup effects. |
| F-E-19 | Change a Poisoner into an Imp during play. | Subsequent ability scheduling follows the new character, not the previous Poisoner ability. Verify existing effects separately using their actual durations. |
| F-E-20 | Poison an Empath before their night information. | Mark the information as impaired and permit false information; poisoning does not require a false answer. |
| F-E-21 | Poison a Soldier and have the Imp attack them. | The Soldier's protection does not prevent the attack while poisoned; absent another protection, record the death. |
| F-E-22 | Add a good Scapegoat Traveller to an ongoing game. | Their Traveller character is public but their alignment is secret. If unsupported, track as a future Traveller feature. |
| F-E-23 | Add an evil Scapegoat Traveller to an ongoing game. | The evil Traveller learns the Demon, not the identity of every evil player. If unsupported, track as a future Traveller feature. |
| F-E-24 | Add the Angel Fabled to help a new player. | Fabled is a game-level aid, not a character assigned to a player. Track as a future feature if the app has no Fabled support. |
| F-E-25 | Set up six players with a Demon and Minion. | Standard first-night Minion/Demon introductions and Demon bluffs are omitted in a five- or six-player game. |

## Trouble Brewing – Easy

Each entry describes the fixture and assertion. Healthy abilities and no unmentioned modifiers are assumed.

1. Washerwoman clue: mark an Empath and a decoy; offer those two players with Empath as the learned character.
2. Librarian clue: mark a Saint and a decoy; offer Saint for that pair.
3. Investigator clue: mark a Baron and a decoy; offer Baron for that pair.
4. Chef: arrange the quiz fixture with no adjacent evil pairs; the truthful count is zero.
5. Empath: arrange two good living neighbours; the truthful count is zero.
6. Fortune Teller: choose the Demon and another player; the truthful result is yes.
7. Undertaker: execute the Investigator; the next-night result is Investigator.
8. Monk: protect the Imp's target; the target survives that attack.
9. Ravenkeeper: kill the Ravenkeeper at night, who chooses the Washerwoman; reveal Washerwoman.
10. Virgin: a Townsfolk nominates the unused healthy Virgin; execute the nominator immediately.
11. Slayer: shoot the Imp; the Demon dies and normal victory handling follows.
12. Soldier: the Imp attacks the healthy Soldier; the Soldier survives.
13. Mayor: with three living players including a healthy Mayor, end the day without execution; good wins.
14. Butler: select a master, then attempt votes; the Butler may vote only when the master votes, and is not obliged to vote.
15. Drunk as Empath: wake for a perceived Empath clue; allow any valid count, true or false.
16. Drunk as Slayer: shoot the Demon; the shot has no mechanical effect.
17. Undertaker examines executed Recluse: permit Recluse or an eligible evil character through registration.
18. Execute a healthy Saint; evil wins.
19. Poison the Ravenkeeper before their night death; allow an arbitrary character as their information.
20. Spy wakes: present the complete grimoire privately to the Storyteller for showing the Spy.
21. Execute the Imp with six living players before death and a healthy Scarlet Woman alive; she becomes the Imp.
22. Nine-player Baron setup: substitute two Townsfolk with Outsiders, yielding four Outsiders.
23. Imp attacks a living unprotected Empath; record the death and continue if no end condition applies.

## Trouble Brewing – Intermediate

1. Washerwoman shown an Empath and Spy: permit any Townsfolk character through Spy registration.
2. Drunk believing they are Librarian: allow arbitrary valid player pair and Outsider information.
3. Investigator shown a Recluse and another player: permit a Scarlet Woman clue via Recluse registration.
4. Chef with Spy and Recluse adjacent to the Imp: permit counts zero, one or two according to registration choices.
5. Fortune Teller chooses the red herring and another non-Demon; permit the truthful yes.
6. Imp kills itself at night: an eligible Minion becomes the Imp.
7. Monk protects an Imp who attacks itself: the Imp survives and no starpass occurs.
8. Poisoned Recluse is chosen by a healthy Ravenkeeper: show Recluse, without the disabled registration ability.
9. Spy nominates the unused healthy Virgin: allow the Storyteller to register the Spy as Townsfolk and execute them, or not.
10. Slayer shoots Recluse: allow a Demon registration and consequent death; this death is not an execution.
11. Mayor attacked at night: permit a redirect to an eligible player, applying that player's protections.
12. Redirect the Imp's attack from Mayor to healthy Soldier: no death from that attack.
13. Redirect the Imp's attack from Mayor back to the Imp: if it dies to its own ability, resolve starpass.
14. Butler accidentally votes without their master: record the Storyteller's ruling without publicly revealing the Butler; the quiz recommends a private reminder and counting the vote.
15. Poison the Drunk who believes they are Undertaker: their perceived information can still be arbitrary and must not reveal their real role automatically.
16. Execute a Drunk who believes they are Mayor: healthy Undertaker learns Drunk.
17. Recluse registers as Scarlet Woman for Ravenkeeper, then is executed: a later Undertaker clue can register them as Baron independently.
18. Poisoner poisons Undertaker, then becomes the Imp: remove the former Poisoner's poisoning effect.
19. Imp dies with exactly five living players before death and healthy Scarlet Woman alive: succession applies.
20. Healthy Imp acts on a later night: its normal action requires a target.
21. Imp selects an already-dead player: accept the target and do not create a second death.

## Bad Moon Rising – Easy

1. Grandmother first-night clue: identify a good Professor and their character.
2. Sailor makes their chosen player drunk, remains sober, then is executed: the Sailor survives.
3. Chambermaid selects two players, exactly one of whom woke to act: report one.
4. Exorcist chooses the Shabaloth: tell the Demon who chose them and suppress their attack wake that night.
5. Innkeeper protects one of three Po targets: that target survives; resolve the other attacks normally.
6. Gambler guesses Tea Lady for the Godfather: the Gambler dies.
7. Healthy Gossip makes a true public statement and remains able at night: a Storyteller-selected player dies.
8. Courtier chooses Pukka: apply drunkenness for the ability's specified three days and nights.
9. Professor chooses a dead Gambler: revive that Townsfolk.
10. A Minion dies by execution while Minstrel is healthy: apply Minstrel drunkenness to everyone else until dusk tomorrow.
11. Tea Lady has two good living neighbours; execute one: they survive.
12. Execute a good player with healthy Pacifist in play: allow the Storyteller to save them or not.
13. Po attacks an unused healthy Fool: prevent the first death and consume the Fool's protection.
14. Tinker is alive on the second night: allow a Storyteller-selected death, subject to protection.
15. Moonchild dies, chooses a living good player on learning of death: resolve that player's death the following night.
16. Zombuul is the first to choose Goon that night: Zombuul becomes drunk, Goon becomes evil and survives the disabled attack.
17. Lunatic believes they are Po and selects a target; real Po attacks another: only the real attack can kill, absent other effects.
18. Lunatic dies during the day: schedule the healthy Godfather's additional kill that night.
19. Assassin uses their once-per-game attack on a protected Sailor: Sailor dies despite that protection.
20. Devil's Advocate protects an executed player: execution occurs but that player survives; don't reveal the cause publicly.
21. Mastermind extends play after the Demon is executed; next day execute a good Courtier: evil wins.
22. Execute a healthy Zombuul for the first time: they remain alive while registering as dead.
23. Pukka selects a player on night one: poison immediately; resolve delayed death on the following night.
24. Shabaloth previously chose two players: allow at most one of those selected players to be regurgitated, not an unrelated executed player.
25. Po deliberately chose nobody last night: require three choices tonight.

## Bad Moon Rising – Intermediate

1. Demon kills Grandmother's grandchild: the Grandmother dies too.
2. Assassin kills the protected grandchild: Assassin bypasses Innkeeper, but Grandmother does not die because the Demon did not kill the grandchild.
3. Sailor chooses a player but becomes drunk themself, then is executed: Sailor dies.
4. Exorcist selects Po; Chambermaid selects both: count the Exorcist, not the suppressed Po attack wake.
5. Exorcist prevents Po from waking after Po previously attacked: a skipped wake is not a deliberate choice of nobody and does not charge three attacks.
6. Exorcist suppresses Pukka's new selection: the prior poisoned victim still dies from the delayed effect.
7. Innkeeper is first to choose Goon among two targets: Innkeeper becomes drunk before applying their protection or drunkenness.
8. Po sequentially attacks protected Grandmother, Innkeeper, then protected Exorcist: first survives, Innkeeper dies, then Exorcist dies after protection ends.
9. Gossip makes a true statement but dies before night: no Gossip death.
10. Gossip is drunk when making a true statement but sober when it resolves: a player dies.
11. Drunk Assassin uses their once-per-game attack: no kill; the use is spent.
12. Courtier makes Assassin drunk, then Courtier becomes poisoned: Courtier's effect ceases while impaired.
13. A Minion is executed while Minstrel is drunk: no Minstrel effect triggers, even if Minstrel later sobers.
14. Execute an already-dead Minion: no Minstrel trigger because the Minion did not die.
15. Fool survives first execution through Devil's Advocate, then is executed without that protection: Fool's own unused protection saves them.
16. Exorcist first chooses Goon, then Shabaloth chooses Goon: Exorcist becomes drunk and Goon may die to the later attack.
17. Lunatic believing they are Pukka receives first-night Minion information: allow Storyteller-selected players as apparent Minions.
18. Lunatic selects a victim: tell the actual Demon the Lunatic's identity and selection.
19. Godfather first night: show which Outsider characters are in play.
20. First Zombuul execution causes apparent death: treat it as a death for Zombuul's next-night wake condition.
21. First apparent Zombuul death does not end the game: do not activate Mastermind's extra day.
22. Apparent-dead Zombuul and two other living players remain: game continues with three actually alive.
23. Pukka poisons Fool, then delayed death resolves: Fool's impaired ability does not prevent death.
24. Innkeeper protects the Pukka's previous victim: prevent death, then remove Pukka poison according to its timing.
25. Pukka is made drunk after poisoning Sailor and later becomes sober: resume the pending poison and delayed death when applicable.

## Sects & Violets – Easy

1. Clockmaker: arrange the nearest Minion two seats from the Demon; report two.
2. Dreamer selects Barber: offer Barber and one evil character, subject to registration and impairment.
3. Snake Charmer selects Fang Gu: swap characters and alignments; poison the new Snake Charmer.
4. Mathematician: poisoned Clockmaker gets false information while poisoned Seamstress gets true information; count one abnormal ability.
5. Demon voted today: healthy Flowergirl learns yes.
6. Only Townsfolk, Demon and Outsider nominated today: healthy Town Crier learns no Minion nominated.
7. Four dead players include two evil players: Oracle learns two.
8. Savant receives two statements: one true and one false in the fixture without Vortox.
9. Seamstress selects good Juggler and evil Fang Gu: report different alignments.
10. Philosopher chooses Artist while Artist is in play: Philosopher gains Artist ability and the Artist becomes drunk.
11. Healthy Artist asks whether the actual Evil Twin is Evil Twin: answer yes.
12. Juggler makes four first-day guesses, two correct: report two that night.
13. Demon kills Sage: show the Sage the Demon and one other player.
14. Mutant is mad as an Outsider: allow Storyteller execution; if executed, end the day.
15. Sweetheart dies: make one other Storyteller-selected player drunk for the game.
16. Barber dies; Demon selects themself and another player: swap characters, preserving alignments.
17. Dead Klutz publicly chooses a living evil Demon: the Klutz's team loses.
18. Execute the good twin while the Evil Twin lives: evil wins.
19. Witch selects a player, who nominates next day: that player dies immediately; the day continues.
20. Cerenovus imposes madness as Clockmaker; recipient instead claims Sage: allow discretionary execution, ending the day if used.
21. Pit-Hag chooses a player and an out-of-play Mutant: change that player to Mutant.
22. Fang Gu first attacks an Outsider: attacker dies and target becomes an evil Fang Gu.
23. Vigormortis kills Pit-Hag: the dead Minion retains their ability while the applicable effect persists.
24. No Dashii's nearest Townsfolk include a dead Flowergirl and a living Philosopher: both are poisoned; do not skip the dead neighbour.
25. Vortox in play, Artist asks if the actual Demon is Demon: answer falsely.

## Sects & Violets – Intermediate

1. Under Vortox, Dreamer selects Sage: offer one good and one evil character, neither the target's actual character.
2. Drunk Dreamer selects a player under Vortox: still enforce Vortox's false-information requirement.
3. Snake Charmer selects Vortox: resolve the normal character and alignment swap.
4. Former Demon is the poisoned Snake Charmer and selects the new Vigormortis: no swap.
5. Barber swaps away a self-poisoned Snake Charmer: the new holder is a fresh Snake Charmer and is not poisoned by that prior self-effect.
6. Evil Snake Charmer selects an evil Fang Gu: swap characters; both remain evil.
7. Pit-Hag nominates then changes character before Town Crier acts: the nomination counts as a Minion nomination at the time it occurred.
8. Under Vortox, Savant's two statements must both be false.
9. Philosopher gains Artist, making the existing Artist drunk, then dies: the Artist is no longer drunk from that Philosopher.
10. Pit-Hag creates a Juggler on day three; the Juggler guesses on their first day as Juggler: schedule information that night.
11. Evil Twin and good twin wake together: each learns the other's identity and character.
12. Execute Evil Twin, then later execute the good twin: do not apply the good-twin execution loss after the Evil Twin is dead.
13. With Demon and both twins as final three, execute Demon: good cannot win while both twins live; resolve evil victory at two living players.
14. Pit-Hag changes No Dashii's poisoned Townsfolk neighbour into Witch: poison shifts to the next eligible Townsfolk on that side.
15. Pit-Hag creates a good Evil Twin: pair them with an opposing evil player; don't automatically change their alignment.
16. A good Evil Twin paired with an evil player is executed: the good player's team loses under the twin condition.
17. Evil Twin's good twin becomes evil: end that pairing and choose a new opposing twin.
18. Cerenovus targets a dead player, then dies: dead players can be affected, but the dead Cerenovus cannot cause the madness execution after its ability ends.
19. Pit-Hag attempts to create a Sweetheart already in play: no character change.
20. Pit-Hag creates a Demon: allow Storyteller-arbitrary deaths that night rather than assuming a fixed count.
21. Fang Gu already used its Outsider conversion and attacks another Outsider: resolve a normal kill without another conversion.
22. Vigormortis kills Pit-Hag: poison one eligible Townsfolk neighbour of that Minion, chosen by Storyteller.
23. Vigormortis and Witch swap characters after Vigormortis killed Pit-Hag: end the old Vigormortis effect that retained the dead Minion's ability.
24. Vortox is in play and no execution occurs during the day: evil wins.
25. Drunk Klutz fails to cause a loss and Vortox changes Dreamer information; self-poisoned Snake Charmer also fails: Mathematician counts two, excluding the self-caused abnormality.

## Travellers – Easy

1. Nine living players include a Traveller: an ordinary execution nomination needs five votes.
2. Only two non-Travellers remain alive alongside four Travellers: evil wins under the ordinary two-player condition.
3. Nine total players, four alive, consider exile: five supporters are required, counting living and dead players.
4. Dead players support exile: do not consume their dead vote tokens.
5. Exile a Traveller: record death, loss of normal ability, inability to nominate and one remaining dead vote, subject to exceptions.
6. A good player is executed with a good Scapegoat in play: allow Scapegoat to be executed and die instead at Storyteller discretion.
7. After the first vote of the day, Gunslinger chooses someone who voted: that player dies immediately.
8. Dead player gives their vote token to Beggar: Beggar learns the giver's alignment and can use the token under their ability.
9. Thief marks one of four voters: count that player's vote as minus one, for a total of two.
10. Bureaucrat marks one of two voters: their vote counts as three, producing a total of four.
11. Bureaucrat-marked player supports exile: count them as one supporter, not three.
12. Evil Apprentice gains a Minion ability; good Apprentice gains a Townsfolk ability.
13. Matron swaps A with B, then B with C: apply seat swaps sequentially using the current seating.
14. Judge forces another player's nomination to pass: execute the nominee immediately.
15. Judge forces the leading nomination to fail: discard that nomination's tally and restore the prior eligible leader where applicable.
16. Voudon in play: only Voudon and dead players may vote; those votes do not spend dead vote tokens.
17. Evil Bishop in play: Storyteller nominates and must include at least one good player before ending the day.
18. After a first execution, Butcher nominates another player who gets sufficient votes: execute that player immediately.
19. Bone Collector selects a dead Dreamer at night: restore their ability until dusk without reviving them.
20. Harlot chooses a player who agrees: reveal that player's character to Harlot and allow the Storyteller to kill both immediately.
21. Barista makes Vigormortis act twice: allow two attacks, with each resolved in order.
22. Barista grants a player sobriety, health and true information: Storyteller selects the recipient and effect, not the Barista.
23. Deviant is judged funny today and everyone supports exile: Deviant cannot die from that exile.

## Fabled – Easy

1. Good Saint invokes Doomsayer: select a good player, not either evil player in the fixture, to die.
2. Angel protects a new player who is executed: allow a Storyteller-selected consequence for the player most responsible; the consequence is discretionary.
3. Buddhist affects two veteran players: prompt that those players must not speak during the first two minutes of each day.
4. A player speaks over the Storyteller despite a call for silence while Hell's Librarian is active: allow a discretionary consequence.
5. Revolutionary pairs neighbouring players; first draws Demon: assign the second an evil character, a Minion in this fixture.
6. Invoke Fiddler to finish early: Demon secretly selects a good challenger; all players vote on which side wins.
7. Toymaker in a six-player game: provide normal Demon and Minion introductions and Demon bluffs.
8. Toymaker is active, Demon has attacked every previous night and three remain: enforce its required missed attack before the game ends.
9. Fibbin affects an Empath with two evil neighbours: give a false valid number, zero or one, and consume the once-per-game effect.
10. Duchess visitors include one evil player: give two visitors the correct count of one and one visitor a false count.
11. Sentinel in an eight-player game: allow zero, one or two Outsiders before other setup modifications.
12. Spirit of Ivory is active and Fang Gu already created an extra evil player: prevent Goon from becoming a second extra evil player.
13. Both jinxed characters appear on the script but neither is in play: include the jinx in setup guidance for the Storyteller to read.
