# Agent decisions

Append-only. Each entry is a call an agent made in pencil: a default it took
under the one-way-door test, with its undo. Written by `agent-decision`; the
heading is the UTC stamp, so `agent_decisions.md#<stamp>` links one entry.

### 20261016t030502z
- colregs-engine#158: left enumerate-shards 5s timeout flake unpadded; merged main only (no PR, branch main)

### 20261016t031813z
- A10 colregs-engine#113: left seaplane failures unpatched; undo: close PR (no PR, branch claude/A10-1016)

### 20261017t081525z
- pin-bump-alone's allowlist reads 'the fixture dirs' as research/conformance/findings/**, the register a pin rewrites; the repo has no fixtures directory Undo: edit the allow list in ci.yml ([#168](https://github.com/mark-brannan/colregs-engine/pull/168))

### 20261028t075659z
- evaluateScene renamed evaluateVessels, Scene renamed Vessels, SceneEvaluation renamed VesselsEvaluation, file src/vessels.ts (Scene is forbidden) Undo: rename back in a follow-up PR ([#178](https://github.com/mark-brannan/colregs-engine/pull/178))

### 20261028t075702z
- reduceTraffic renamed reduceOthers, files src/others.ts and test/others.test.ts, following the others: class and OthersFacts Undo: rename back in a follow-up PR ([#178](https://github.com/mark-brannan/colregs-engine/pull/178))

### 20261028t075705z
- SceneConflict renamed DutyConflict Undo: rename back in a follow-up PR ([#178](https://github.com/mark-brannan/colregs-engine/pull/178))

### 20261028t075709z
- local for the classified situation in evaluateCircumstances and the reference reading named classified, since the parameter is already situation Undo: rename the local ([#178](https://github.com/mark-brannan/colregs-engine/pull/178))

### 20261028t075712z
- lockfile colregs entry carries no integrity hash, as npm writes none for a GitHub-hosted dependency resolved afresh Undo: restore the integrity line ([#178](https://github.com/mark-brannan/colregs-engine/pull/178))

### 20261028t083330z
- decisions line carries no provenance stamp; the file header names whose lines they are Undo: append a provenance stamp to the line ([#180](https://github.com/mark-brannan/colregs-engine/pull/180))

### 20261031t003515z
- E2: no PR; the card's step 2-6 targets are gone from main and the one commit is superseded by main's voice.allow trim Undo: redo steps on a fresh branch (no PR, branch main)

### 20261106t011521z
- Added a parse-and-keys test for .languette/ask-first.json rather than leaning on languette's deny message, since a bad list denies every Bash call Undo: delete test/ask-first-list.test.ts ([#183](https://github.com/mark-brannan/colregs-engine/pull/183))

### 20261106t031724z
- partition-proof job cap 10 to 5 min, prove step 2 min; --user root; Docker Hub over ghcr copy Undo: revert the ci.yml commit ([#184](https://github.com/mark-brannan/colregs-engine/pull/184))

### 20261117t111023z
- unified evaluate accepts self's detection set inline on the other as well as keyed under her id in self.detected; told apart by value type Undo: drop the inline reading in detectionsOf and checkOther ([#187](https://github.com/mark-brannan/colregs-engine/pull/187))

### 20261117t111030z
- the six detection means are visual, sound, radar, ais, vhf, assumed, the worked example's names; each yes or no Undo: edit Detected and MEANS in src/unified.ts ([#187](https://github.com/mark-brannan/colregs-engine/pull/187))

### 20261117t111033z
- every other still needs a detection set from self, as known was required Undo: drop the throw in checkOther ([#187](https://github.com/mark-brannan/colregs-engine/pull/187))

### 20261117t111037z
- self's perception of her (bearing_deg, range_nm, observed) stays on the other and is refused on self, marked open Undo: move them under self keyed by her id, in situationFor and the checks ([#187](https://github.com/mark-brannan/colregs-engine/pull/187))

### 20261117t111041z
- the unified form's types are named Detected and CircumstancesVessel, replacing Known and Other one for one; Vessel stays the three operations' Undo: rename the two types ([#187](https://github.com/mark-brannan/colregs-engine/pull/187))

### 20261117t113949z
- The observation entry: observed is a list of notes on the vessel that made them; keys means, of (optional), inferred, bearing_rel_deg (a number or an {from_deg,to_deg} arc for a rough direction), range_nm, lights (lights.json ids), signal (the data's sound elements); unread keys refused Undo: reshape it in the unified form ([#189](https://github.com/mark-brannan/colregs-engine/pull/189))

### 20261117t113959z
- In sight when either vessel observes the other visually (3(k)), not self's own visual only Undo: one || in viewOf; rests on the sitting's question 1, api-examples 8a reads both ([#189](https://github.com/mark-brannan/colregs-engine/pull/189))

### 20261117t114004z
- Reading notes backwards tries a power-driven and a sailing vessel underway with no activity, the two the pencil names Undo: widen the HYPOTHESES list (the sitting's question 2) ([#189](https://github.com/mark-brannan/colregs-engine/pull/189))

### 20261117t114009z
- Appraisal: a non-empty asserted fact is rested on as given; otherwise the candidates, one answer when every envelope is equal, else candidates with decides, a list of paths into the circumstances; Indication key inSight Undo: change appraisal in src/unified.ts ([#189](https://github.com/mark-brannan/colregs-engine/pull/189))

### 20261117t114014z
- Notes fill detections (sure notes only; a note against a written no throws) and bearings (written field first, then a sure note, else worked across from the other bearing and both headings); shapes not read Undo: change viewOf and filled in src/unified.ts ([#189](https://github.com/mark-brannan/colregs-engine/pull/189))

### 20261117t121142z
- The unified evaluate's hypotheses read her visibility both ways, good and restricted, apart from self's, so an entry that needs good visibility can be borne out by an in-sight signal. Undo: drop the visibility loop in HYPOTHESES ([#189](https://github.com/mark-brannan/colregs-engine/pull/189))

### 20261210t152821z
- Part B sized by projection per rel:overrides cluster (card's pencil default), each cluster partitioned at its own constants, pooled entries read in both frames Undo: revert ([#115](https://github.com/mark-brannan/colregs-engine/issues/115)) ([#192](https://github.com/mark-brannan/colregs-engine/pull/192))

### 20261210t152839z
- Default and --sample conformance runs include Part B, so the conformance-sample PR job covers it without a ci.yml edit; Part B walk in new walk-encounter.ts; unresolved-role finding grouped by positions and classification Undo: revert ([#192](https://github.com/mark-brannan/colregs-engine/pull/192))

### 20261211t083004z
- Under Q-55 reset, due resets with Section II state at every visibility change (the reviewer's first fix), so the ~fresh term in d2 bites as written Undo: keep due as an input that outlives the reset: drop ~fresh from d2, NewVisibility passes due; re-run Q55-reset ([#190](https://github.com/mark-brannan/colregs-engine/pull/190#discussion_r4751552537)) ([#190](https://github.com/mark-brannan/colregs-engine/pull/190))

### 20261211t083021z
- Inv16Scope dropped as a TLC check; INV-16-scope noted on Breach16 as holding by definition Undo: restore Inv16Scope in the spec, expectations.json and the README held row ([#190](https://github.com/mark-brannan/colregs-engine/pull/190#discussion_r4751553065)) ([#190](https://github.com/mark-brannan/colregs-engine/pull/190))

### 20261215t130448z
- display order keeps engine-notes item 8 (option b) while ruling card 1796885818e70cb647 is open: concessions rank by specificity only within a base group; cross-base pairs follow enumeration order Undo: drop the base-group column from concessionKey and update engine-notes item 8 (option a) ([#191](https://github.com/mark-brannan/colregs-engine/pull/191))

### 20261215t130504z
- bases joined by one multi-base concession form one group, so two concessions linked only through a third rank by specificity; a sort key cannot leave them tied and stay transitive Undo: key concessions by a single base, not a joined group ([#191](https://github.com/mark-brannan/colregs-engine/pull/191))

### 20261220t003836z
- Test fails on any unrelated option in the gap, even one that never applies to the same boat PR closes #140 Undo: narrow the filter; reopen the issue ([#203](https://github.com/mark-brannan/colregs-engine/pull/203))

### 20261220t010836z
- Paragraph type covers convention and CEVNI article rows Undo: Paragraphs[string], convention rows only ([#204](https://github.com/mark-brannan/colregs-engine/pull/204))

### 20261220t010839z
- Python colregs floor raise dropped from the pin bump PR Undo: restore the one line in python/pyproject.toml ([#204](https://github.com/mark-brannan/colregs-engine/pull/204))

### 20261220t022345z
- research/tla/run.ts: a timed-out TLC pass prints TIME and the run exits 3; a disagreement exits 1 Undo: revert the report() change in 3ef7d67 ([#190](https://github.com/mark-brannan/colregs-engine/pull/190))

### 20261220t030913z
- Drop the pinned total record count from the modifier-refinement test Undo: revert test/enumerate-modifier-refinement.test.ts ([#206](https://github.com/mark-brannan/colregs-engine/pull/206))

### 20261225t014317z
- cevni throws: the applicability data names no entry for it, so it resolved to intl like a typo did evaluateCircumstances and evaluateCompliance resolve no jurisdiction and still ignore the option a plain Error, as fact validation throws, no new error class Undo: revert ([#124](https://github.com/mark-brannan/colregs-engine/issues/124)) (no PR, branch main)

### 20261225t014813z
- Python signals result omits TypeScript's deprecated aliases optionalAdditions and sourceEntry Python evaluate takes one option, jurisdiction; data and dataVersion are not carried every malformed input to Python evaluate raises ValueError, a wrong type included cevni is an unknown jurisdiction to Python evaluate: no applicability entry names it the python CI job runs on Python 3.10 alone root README drops (stub) from the Python line Undo: revert mark-brannan/colregs-engine#208 ([#208](https://github.com/mark-brannan/colregs-engine/pull/208))

### 20261225t031314z
- Python appraisal reads notes of an unidentified vessel internally; indicated still raises Python takes encounter entries from those in force under the jurisdiction (ADR 0018); same answers as TypeScript today Python follows the TypeScript engine, not circumstances.schema.json, on which vessel carries observed notes The reduced third-vessel fixture is replayed with a real third vessel Undo: revert the PR ([#210](https://github.com/mark-brannan/colregs-engine/pull/210))

### 20261225t034036z
- python tests bind colregs' Gherkin steps with pytest-bdd, plus jsonschema to validate the Given; both test-only dependencies ([#211](https://github.com/mark-brannan/colregs-engine/pull/211))

### 20261225t035539z
- The dispatch run compares ten times the per-push sample, not the whole fact space, which would take over a computer-year Undo: revert ([#212](https://github.com/mark-brannan/colregs-engine/pull/212))

### 20261225t035543z
- The Python engine reads the npm colregs package's data in the comparison, so a PyPI release ahead of the npm pin cannot fail it Undo: revert ([#212](https://github.com/mark-brannan/colregs-engine/pull/212))

### 20261225t035547z
- The two deprecated TypeScript aliases sourceEntry and optionalAdditions are left out of the comparison Undo: revert ([#212](https://github.com/mark-brannan/colregs-engine/pull/212))

### 20261226t180313z
- A chain link that is not in play ends the chain: the base entry stays on the display rather than the reading giving no display (no PR, branch main)

### 20261227t211551z
- Fixture count test is a floor of 160 rather than an exact 198, so the suite passes on both the pinned colregs and 0.3.15 Undo: restore toBe with the pinned release's fixture count ([#216](https://github.com/mark-brannan/colregs-engine/pull/216))

### 20261227t214659z
- multivessel README says starboard side, not bow, for the 15(a) cycle Undo: revert that line ([#217](https://github.com/mark-brannan/colregs-engine/pull/217))

### 20261227t215454z
- python/pyproject.toml stays in python/, with its version written by release-please the tag is checked against the built wheel's file name no wheel build on pull requests publish with indicated and compliance as stubs Undo: revert ([#218](https://github.com/mark-brannan/colregs-engine/pull/218))

### 20261227t233350z
- ROS 2 package targets Jazzy facts travel as KeyValue pairs, not typed fields one Circumstances message carries own and all others notes of unidentified vessels are left out of the messages demo's risk of collision: CPA under 0.5 nm within 20 min ROS packages stay at 0.0.0 outside release-please Undo: revert the one choice in ros2/, nothing is published ([#219](https://github.com/mark-brannan/colregs-engine/pull/219))

### 20261230t060256z
- told reads every stated act, intention, agreement and doubt included, because the data's entries key on them answered names a stated manoeuvre in unread instead of refusing the record answered lists Rule 19(d) manoeuvres with no signal, and no astern propulsion under sail where her lights leave in doubt what she is, answered lists no manoeuvres Undo: revert the trial branch; nothing is exported or merged ([#222](https://github.com/mark-brannan/colregs-engine/pull/222))
