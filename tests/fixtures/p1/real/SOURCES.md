# P1.2–P1.4 real-video fixture sources and license

Retrieved: **2026-12-18** (Asia/Shanghai). These three clips are **test fixtures only**. They are not distributed as stock footage or as a standalone media library.

> **ASB-RELEASE-GATE-001 (2026-12-18) — LOCAL-ONLY, NOT IN PUBLIC RELEASE.** Because redistribution of stock footage inside a public repository carries legal ambiguity (Mixkit permits project distribution but forbids standalone/stock redistribution; legal review is not ours to give), **all six MP4 files in this directory and all derived stock-frame screenshots are excluded from the public release package and ignored by Git**. They remain on this local machine only as QA fixtures so the real-model E2E/perf/32-min soak can run; a clean public checkout does not contain them and the real-clip tests skip with an explicit reason. Do **not** upload them to the remote repository. The license/source record below is retained for transparency. Public-release checks must use the source/pose-only tests and original synthetic fixtures; real-clip validation requires locally obtained fixtures under the Mixkit terms or an original/CC0 replacement approved by the maintainer.

## License

All three clips are from [Mixkit](https://mixkit.co/) and were downloaded as **Stock Video Free License** items (the clip pages showed free downloads; the Mixkit license page distinguishes Stock Video Free from Restricted and states a specific license per item type).

- License hub: <https://mixkit.co/license/>
- Stock Video Free License text (modal): <https://mixkit.co/license/modal/videoFree/>
- Mixkit Terms: <https://mixkit.co/terms/>

Summary of the Mixkit Stock Video Free License (as read on 2026-12-18; the link above is authoritative):

- Free for **commercial and non-commercial projects**.
- Permitted: download, copy, modify, distribute, publicly perform and broadcast the item; rights are non-exclusive, worldwide, sub-licensable and ongoing.
- Attribution is **not required** (Mixkit appreciated); this document records the source.
- The item may not be redistributed or resold **as a standalone asset** (e.g. in a stock library), and the license does not grant trademark/endorsement rights. This repository uses the clips solely as local automated-test / manual-QA fixtures with real MediaPipe inference.
- No real household / camera footage is involved; these are public stock clips of actors/models in staged scenes.

## Clips

| Local file | Mixkit item | Title (source) | Resolution / duration | Bytes | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `person-sit-stand-720p.mp4` | 12866 | Back pain affects elderly man getting up from chair | 1280×720, 8.76 s | 2,693,858 | `7f08e531a637bbbf2f50aa1fc92a3027072bc152dca424bd4efdab693a3ea752` |
| `person-enter-leave-720p.mp4` | 27591 | Woman leaving her house | 1280×720, 19.08 s | 7,066,588 | `ea60b6c243d05d90c0b316370005f06bb4de3d925b7bd14019f199745a7963b5` |
| `person-walk-1080p.mp4` | 4855 | Young man walking listening to music from his headphones | 1920×1080, 11.88 s | 33,839,305 | `9cd010dbf88c86c9d22412edc8450e7dcd712d3bb0c8c6c365b86d79ad0085d3` |

### Download URLs used

- 12866: `https://assets.mixkit.co/videos/12866/12866-720.mp4` (720p download; the 1080p URL returned HTTP 403 on 2026-12-18)
- 27591: `https://assets.mixkit.co/videos/27591/27591-720.mp4` (720p; 1080p returned HTTP 403)
- 4855: `https://assets.mixkit.co/videos/4855/4855-1080.mp4` (1080p)

The 720p variants were selected because they are the highest publicly accessible downloads for those two items at retrieval time. Mixkit item pages are indexed by the numeric item id (e.g. `mixkit.co/free-stock-video/...-12866/`).

## Why these clips

- **12866** (single seated person, fixed camera, sitting → stand up → walking → sitting): exercises real detector + pose output, sitting/standing/walking posture rules, temporal confirmation, `person.sitting` / `person.stand_up` / `person.walking` events, `relax → relax → home → relax` scenes, and 3D sitting.
- **27591** (fixed camera, person enters through right-side doorway, walks toward camera, exits lower-left): exercises single-person tracking, ENTRY zone, `entered → walking → left`, home → away, exit-edge candidate and 3D avatar hiding at the door.
- **4855** (true 1920×1080 outdoor lateral walking): exercises 1080p playback/decoding + real local inference and the performance budget. AUTO is kept off in the functional test; G1 devices remain untouched.

These are **reference-layout** clips, not a general-purpose benchmark. Accuracy on other cameras / lighting / occlusions is not claimed beyond the reported tests; see `docs/p1/P1.2_P1.4_KNOWN_ISSUES.md`.

## Product-readiness additions (ASB-PRODUCT-READINESS-001, 2026-12-18)

All additions remain under the same **Mixkit Stock Video Free License** and are test fixtures only (not standalone stock redistribution).

### Real two-person clip (unmodified copy)

| Local file | Mixkit item | Title / description | Resolution / duration | Bytes | SHA-256 |
| --- | --- | --- | --- | ---: | --- |
| `person-two-720p.mp4` | 5559 | Nurse helps elderly woman stand up and walk (two people; unmodified 720p source copy) | 1280×720, 20.395 s | 5,787,571 | `6073500c468015e4ac7e97960e6edae6dcc1d3d75d99285dc95e66e1b4228b68` |

- Download URL: `https://assets.mixkit.co/videos/5559/5559-720.mp4`
- Usage: real multi-person detection/tracking test (EfficientDet returns 2 person boxes on some frames; single-primary policy keeps one primary; no second G1 person).
- The source file was copied byte-for-byte from the download; it was not re-encoded or edited.

### Derived real-footage fixtures (lost / reacquire)

Because no single suitable stock clip with a clean, repeatable non-exit occlusion/loss was available in the working set, two **derived real-footage** fixtures were generated from Mixkit 27591 using `scripts/generate-product-fixtures.mjs` (browser canvas → MediaRecorder; real 720p frames re-recorded, with real empty-scene frames from the same clip inserted as the loss gap). **They are edited concatenations, not single continuous takes, and are clearly named as derived.** No synthetic/mock person or fabricated model output is used: every person frame and every empty frame is real footage from the licensed source, and real MediaPipe inference runs on them.

| Local file | Derivation (source 27591 time ranges) | Total duration | Bytes | SHA-256 |
| --- | --- | ---: | ---: | --- |
| `person-lost-reacquire-720p.mp4` | 6.6–9.6 s (standing in entry) + 0.2–2.4 s (real empty scene) + 8.0–12.0 s (reappears at entry) | 9.421 s | 2,927,440 | `163449b2a8c391624629ffb3d33b48894f849f9bd1d0596081b19a16d3b8d83f` |
| `person-lost-away-720p.mp4` | 6.6–9.6 s (standing in entry) + 7.0 s real empty scene (0.2–2.55 s ×2 + 0.2–2.5 s) + 8.0–11.5 s (reappears at entry) | 13.884 s | 4,542,220 | `858eca9c6a1db45b96ad78bcc1d12464d1f7eedc1c4ef4e13a57e3ebc9b74206` |

- Purpose: real-model **lost → reacquire within the existing 6 s G1 grace** (first clip) and **lost → grace expires → away → re-enter → home** (second clip). The loss gap is a real no-person scene, not an app-level fake event.
- Known artifact: because concatenation is performed in real time at ~30 fps, frame timing is close to the source but not frame-identical; durations are reported from actual playback metadata. They are reliability fixtures, not accuracy benchmarks.
- Reproducibility: `node scripts/generate-product-fixtures.mjs` (requires `.tools/p1-media/mixkit-27591-720.mp4`, a working source directory excluded from deliverables). Output is deterministic in intent; MediaRecorder bytes can differ slightly per run, so recorded hashes match the committed files.
