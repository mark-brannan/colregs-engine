# Changelog

## [0.1.15](https://github.com/mark-brannan/colregs-engine/compare/v0.1.14...v0.1.15) (2026-12-31)


### Added

* **python:** publish colregs_engine to PyPI ([#218](https://github.com/mark-brannan/colregs-engine/issues/218)) ([0022426](https://github.com/mark-brannan/colregs-engine/commit/0022426292a46d53e07866143608130cf6062bbd))
* **python:** the appraisal reading of evaluate(circumstances) ([#210](https://github.com/mark-brannan/colregs-engine/issues/210)) ([d9ecc56](https://github.com/mark-brannan/colregs-engine/commit/d9ecc56dc83c56354db9e8b5d5068f3ebe295fbf))
* **python:** the signals reading of evaluate(circumstances) ([#208](https://github.com/mark-brannan/colregs-engine/issues/208)) ([8c9371a](https://github.com/mark-brannan/colregs-engine/commit/8c9371a8837cceefb1ba6705726d932c4132fa08))
* **research:** three vessels in TLA+, and the circular duty ([#225](https://github.com/mark-brannan/colregs-engine/issues/225)) ([c46087d](https://github.com/mark-brannan/colregs-engine/commit/c46087d6a5cdfcebc0ea842d2a69ab5c71b38ce2))
* **research:** three-vessel sector model in Alloy ([#220](https://github.com/mark-brannan/colregs-engine/issues/220)) ([25fa13b](https://github.com/mark-brannan/colregs-engine/commit/25fa13b06ed62ebac783070ac411e80baca9dc7a))


### Fixed

* **circumstances:** read two-vessel entries by jurisdiction ([#215](https://github.com/mark-brannan/colregs-engine/issues/215)) ([f6ce740](https://github.com/mark-brannan/colregs-engine/commit/f6ce740293e1c9578cbca321581513bfdec4ef3b))
* **evaluate:** throw on an unrecognized jurisdiction ([#207](https://github.com/mark-brannan/colregs-engine/issues/207)) ([077c3d6](https://github.com/mark-brannan/colregs-engine/commit/077c3d6be3492f803cf26c342d3c02b2f26bced7))

## [0.1.14](https://github.com/mark-brannan/colregs-engine/compare/v0.1.13...v0.1.14) (2026-12-20)


### ⚠ BREAKING CHANGES

* **unified:** `Observed` is now one note, and `observed` a list of them on the vessel that made them; the record of lights, shapes and sounds on the other vessel is gone. `Indication` gains `inSight`, `means` per candidate and `decides`; `AppraisalOfOther` gains `candidates` and `decides`.

### Added

* **python:** stubbed colregs_engine package under python/ ([#199](https://github.com/mark-brannan/colregs-engine/issues/199)) ([7fa5d83](https://github.com/mark-brannan/colregs-engine/commit/7fa5d83e7d1491d64a351256d157f385ad3d416c))
* **research:** first TLA+ spec, two vessels under Rules 13-19 ([#190](https://github.com/mark-brannan/colregs-engine/issues/190)) ([b6f6797](https://github.com/mark-brannan/colregs-engine/commit/b6f6797115799131f731f6706b5580ccee2f3545))
* **unified:** observing before the appraisal, both ways in doubt ([#189](https://github.com/mark-brannan/colregs-engine/issues/189)) ([195cec4](https://github.com/mark-brannan/colregs-engine/commit/195cec49503ac056065f8060e34b2bc1f828b306))

## [0.1.13](https://github.com/mark-brannan/colregs-engine/compare/v0.1.12...v0.1.13) (2026-12-15)


### ⚠ BREAKING CHANGES

* **unified:** an other vessel's detection is optional ([#198](https://github.com/mark-brannan/colregs-engine/issues/198))
* **unified:** `Known` and `Other` are gone from the unified form's types; `Detected` and `CircumstancesVessel` take their places.

### Added

* **conformance:** Part B checks, one walk per rel:overrides cluster ([#192](https://github.com/mark-brannan/colregs-engine/issues/192)) ([4c54fde](https://github.com/mark-brannan/colregs-engine/commit/4c54fde29acf87f31e49de7d8fa28ce3d4891df3))
* **research:** three-vessel harness and give-way cycle catalogue ([#196](https://github.com/mark-brannan/colregs-engine/issues/196)) ([fd35a72](https://github.com/mark-brannan/colregs-engine/commit/fd35a72d6d01bf6e06064085f74a6484fafd40e7))
* **unified:** an other vessel's detection is optional ([#198](https://github.com/mark-brannan/colregs-engine/issues/198)) ([f3928a1](https://github.com/mark-brannan/colregs-engine/commit/f3928a1a28dab604cb1f3d927663094e590654c6))
* **unified:** detections as a set, one shape for every vessel ([#187](https://github.com/mark-brannan/colregs-engine/issues/187)) ([7798bf2](https://github.com/mark-brannan/colregs-engine/commit/7798bf20f35d554ff510cdc1b13f02ec1544b9a0))
* **vessels:** write reduceOthers and evaluateVessels ([#194](https://github.com/mark-brannan/colregs-engine/issues/194)) ([646bd07](https://github.com/mark-brannan/colregs-engine/commit/646bd07462e630dd062ca2c707291ccc701c2f7c))


### Fixed

* **conformance:** fail fast on a bad --sample ([#193](https://github.com/mark-brannan/colregs-engine/issues/193)) ([f2dd6f8](https://github.com/mark-brannan/colregs-engine/commit/f2dd6f8433ce881b60c06546817e6cc645a23315))

## [0.1.12](https://github.com/mark-brannan/colregs-engine/compare/v0.1.11...v0.1.12) (2026-10-31)


### ⚠ BREAKING CHANGES

* **api:** evaluateDisplay is removed; call evaluateSignals. CircumstancesEvaluation.encounter is now situation, with values situation:head-on|crossing|overtaking|none.

### Added

* **api:** follow colregs [#229](https://github.com/mark-brannan/colregs-engine/issues/229) — evaluateSignals, situation, VesselRole ([#178](https://github.com/mark-brannan/colregs-engine/issues/178)) ([5e1cb2a](https://github.com/mark-brannan/colregs-engine/commit/5e1cb2aa56fb0156403cf83975c01b8dda20539f))

## [0.1.11](https://github.com/mark-brannan/colregs-engine/compare/v0.1.10...v0.1.11) (2026-10-17)


### Added

* evaluate(circumstances), the unified form beside the three operations ([#172](https://github.com/mark-brannan/colregs-engine/issues/172)) ([91c5389](https://github.com/mark-brannan/colregs-engine/commit/91c5389733c48dc22475e8aaa4411b1d9fb07091))

## [0.1.10](https://github.com/mark-brannan/colregs-engine/compare/v0.1.9...v0.1.10) (2026-10-17)


### ⚠ BREAKING CHANGES

* evaluateCompliance, evaluateCircumstances, Vessel, others; four exports ([#166](https://github.com/mark-brannan/colregs-engine/issues/166))

### Changed

* evaluateCompliance, evaluateCircumstances, Vessel, others; four exports ([#166](https://github.com/mark-brannan/colregs-engine/issues/166)) ([e653831](https://github.com/mark-brannan/colregs-engine/commit/e653831125dba42bd409e5644d74fefd656fd3ac))

## [0.1.9](https://github.com/mark-brannan/colregs-engine/compare/v0.1.8...v0.1.9) (2026-10-16)


### Added

* **conformance:** an act: axis in the situation enumerator, so Rule 34 signal entries are exercised ([#157](https://github.com/mark-brannan/colregs-engine/issues/157)) ([1bdb5bf](https://github.com/mark-brannan/colregs-engine/commit/1bdb5bff89584bae98546af7c93953e1d1cf2710))

## [0.1.8](https://github.com/mark-brannan/colregs-engine/compare/v0.1.7...v0.1.8) (2026-10-16)


### Added

* adopt colregs 0.3.4 — jurisdiction resolution (ADR 0018/0020) and the excluded drop (ADR 0019) ([#123](https://github.com/mark-brannan/colregs-engine/issues/123)) ([840ca8a](https://github.com/mark-brannan/colregs-engine/commit/840ca8ad1b2c4ba32ee6cc2d70fae1602142263c))
* **api:** the root is the manifest -- six operations, one per thing, no companions (colregs ADR 0023) ([#133](https://github.com/mark-brannan/colregs-engine/issues/133)) ([30c7590](https://github.com/mark-brannan/colregs-engine/commit/30c7590f468a548b00fbb88d1d45d11662e2d4a3))
* apply the Rule 20(c) modality shift in evaluateDisplay (ADR 0021) ([#130](https://github.com/mark-brannan/colregs-engine/issues/130)) ([103e726](https://github.com/mark-brannan/colregs-engine/commit/103e7260956292baa42958430474b9c8a6816e3e))
* **claude:** ask before any local conformance run ([#149](https://github.com/mark-brannan/colregs-engine/issues/149)) ([#150](https://github.com/mark-brannan/colregs-engine/issues/150)) ([eeb4f08](https://github.com/mark-brannan/colregs-engine/commit/eeb4f082757f41366db8543c9cf99e089b718d32))
* **conformance:** allocate FIND-nn once from findings/ids.json, never reuse ([#148](https://github.com/mark-brannan/colregs-engine/issues/148)) ([5e5ab5f](https://github.com/mark-brannan/colregs-engine/commit/5e5ab5f77556c439231f976cab1d9b467da198a5))
* **conformance:** sample by default, resumable --full, partial results ([#153](https://github.com/mark-brannan/colregs-engine/issues/153)) ([4afc8c6](https://github.com/mark-brannan/colregs-engine/commit/4afc8c605feaba088136039a3c02a70180752db4))
* **conformance:** shard the exhaustive walk across processes and CI runners ([#129](https://github.com/mark-brannan/colregs-engine/issues/129)) ([c936c7b](https://github.com/mark-brannan/colregs-engine/commit/c936c7bb079654cc08a6ee086e8e0de6d99f9000))
* emit day shapes beside lights in evaluateDisplay ([#132](https://github.com/mark-brannan/colregs-engine/issues/132)) ([f1f88cd](https://github.com/mark-brannan/colregs-engine/commit/f1f88cdfe551cf28f27eb231dadba74957f3faf6)), closes [#118](https://github.com/mark-brannan/colregs-engine/issues/118)
* evaluateEncounter reads roles from both frames, pooled (ADR 0016) ([#110](https://github.com/mark-brannan/colregs-engine/issues/110)) ([99b2d55](https://github.com/mark-brannan/colregs-engine/commit/99b2d5590eef8752a6da75daee5d3401360e0036))
* rank displays[] most specific concession first, base rule last ([#138](https://github.com/mark-brannan/colregs-engine/issues/138)) ([f40b26c](https://github.com/mark-brannan/colregs-engine/commit/f40b26c79c4cb3f666aeef3ccc3daa43082c5d56))
* **research:** situation enumerator and the ADR 0016 reference read ([#117](https://github.com/mark-brannan/colregs-engine/issues/117)) ([bb1f236](https://github.com/mark-brannan/colregs-engine/commit/bb1f23651cbf69e5a04a4f7968135126ecbf5562))
* scaffold the Rule 20(c) modality shift mechanism (ADR 0021) ([#128](https://github.com/mark-brannan/colregs-engine/issues/128)) ([f331fb0](https://github.com/mark-brannan/colregs-engine/commit/f331fb019ded17b657b482d2808f8c8bedfad0e3))


### Fixed

* **ci:** hold publish on npm 11, not latest ([#161](https://github.com/mark-brannan/colregs-engine/issues/161)) ([04fc442](https://github.com/mark-brannan/colregs-engine/commit/04fc442a199d02ab3f92082907d83724b4b58e42))
* **conformance:** fail closed on a broken environment or an implausible walk ([#149](https://github.com/mark-brannan/colregs-engine/issues/149)) ([#151](https://github.com/mark-brannan/colregs-engine/issues/151)) ([c5bc245](https://github.com/mark-brannan/colregs-engine/commit/c5bc245339e7e9903a304b1d3ad3092d8c778d83))

## [0.1.7](https://github.com/mark-brannan/colregs-engine/compare/v0.1.6...v0.1.7) (2026-09-17)


### Added

* consume colregs' operations manifest (ADR 0014) ([#95](https://github.com/mark-brannan/colregs-engine/issues/95)) ([18207a5](https://github.com/mark-brannan/colregs-engine/commit/18207a5ecae393e2c1317f5a9138e3c2840c54d5)), closes [#86](https://github.com/mark-brannan/colregs-engine/issues/86)
* relation reach and import reads follow colregs ADR 0019 ([#98](https://github.com/mark-brannan/colregs-engine/issues/98)) ([#100](https://github.com/mark-brannan/colregs-engine/issues/100)) ([b6e7d07](https://github.com/mark-brannan/colregs-engine/commit/b6e7d07d46c1337522e89793565074c5f09d3c25))
* stub traffic facts on Situation and the n-vessel Scene ([#82](https://github.com/mark-brannan/colregs-engine/issues/82)) ([#90](https://github.com/mark-brannan/colregs-engine/issues/90)) ([9563b67](https://github.com/mark-brannan/colregs-engine/commit/9563b6749e3dc90535b5b5d54b50c38e18f88ad6))

## [0.1.6](https://github.com/mark-brannan/colregs-engine/compare/v0.1.5...v0.1.6) (2026-09-16)


### Added

* **research:** partition-soundness lemma in Rocq, compiled in CI ([#88](https://github.com/mark-brannan/colregs-engine/issues/88)) ([d85869a](https://github.com/mark-brannan/colregs-engine/commit/d85869a97908b619b4f00abcefda0e1881b24a78))


### Fixed

* **conduct:** read the 13(d) latch ahead of the role in phaseAt ([#85](https://github.com/mark-brannan/colregs-engine/issues/85)) ([00ba762](https://github.com/mark-brannan/colregs-engine/commit/00ba76235749efb10c5d3cf4d111312ff724d14f))

## [0.1.5](https://github.com/mark-brannan/colregs-engine/compare/v0.1.4...v0.1.5) (2026-09-15)


### Added

* add category, status alphabet and provenance to the display envelope ([#57](https://github.com/mark-brannan/colregs-engine/issues/57)) ([215fcb6](https://github.com/mark-brannan/colregs-engine/commit/215fcb6f39a5890e4665218388981b678e9f9cb4))
* build evaluateEncounter, partial evaluateConduct and evaluateRule2Departure ([#71](https://github.com/mark-brannan/colregs-engine/issues/71)) ([90f38d6](https://github.com/mark-brannan/colregs-engine/commit/90f38d65d5f00240fdbba192c5612e4ff5ae1b0a))

## [0.1.4](https://github.com/mark-brannan/colregs-engine/compare/v0.1.3...v0.1.4) (2026-09-12)


### Added

* stub first — export the three unbuilt verbs, and amend ADR 0002 to say so ([#60](https://github.com/mark-brannan/colregs-engine/issues/60)) ([7628a0c](https://github.com/mark-brannan/colregs-engine/commit/7628a0c1e3b450e67a23d7f6911f31d87ad3ea6a))

## [0.1.3](https://github.com/mark-brannan/colregs-engine/compare/v0.1.2...v0.1.3) (2026-09-09)


### ⚠ BREAKING CHANGES

* evaluate, appliedEntries, and the Evaluation type alias are removed from the public API. Use evaluateDisplay, appliedDisplayEntries, and DisplayEvaluation instead.

### Added

* remove deprecated evaluate/appliedEntries/Evaluation aliases ([#51](https://github.com/mark-brannan/colregs-engine/issues/51)) ([35a149a](https://github.com/mark-brannan/colregs-engine/commit/35a149a6e670c9b162cee09ecda296e36e1cd2b1))

## [0.1.2](https://github.com/mark-brannan/colregs-engine/compare/v0.1.1...v0.1.2) (2026-09-08)


### Fixed

* **ci:** publish workflow skips prose-budget like CI does ([#44](https://github.com/mark-brannan/colregs-engine/issues/44)) ([523c923](https://github.com/mark-brannan/colregs-engine/commit/523c923b52adaa771903b00a90fb4ff15217a1e0))
* enforce enum-only refinement targets, constrain modifiers in Z3 theory ([#42](https://github.com/mark-brannan/colregs-engine/issues/42)) ([757f007](https://github.com/mark-brannan/colregs-engine/commit/757f0077dd87b4b99ae1f4039afe6bfc047875d7))

## [0.1.1](https://github.com/mark-brannan/colregs-engine/compare/v0.1.0...v0.1.1) (2026-09-08)


### Added

* rel:overrides displaces lights in evaluateDisplay ([#36](https://github.com/mark-brannan/colregs-engine/issues/36)) ([40e77bb](https://github.com/mark-brannan/colregs-engine/commit/40e77bb2d4cc17e33c281103777bb6e72456ce10))


### Fixed

* **conformance:** enumerate modifiers only where they refine; expected-empty carve-out for position:moored ([#38](https://github.com/mark-brannan/colregs-engine/issues/38)) ([919c8ee](https://github.com/mark-brannan/colregs-engine/commit/919c8ee4728331ba6bea0dd6d86e0d72850cb395))
