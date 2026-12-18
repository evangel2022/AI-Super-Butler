# README media — provenance and license

These images and badges support the public README landing page. They are **project-owned original assets**, licensed under the project's MIT license (see [LICENSE](../../../LICENSE)); they contain **no third-party stock footage, no Mixkit frames, and no personal data**.

## Screenshots

All three screenshots are copies of verified **G1 runtime captures** in `docs/screenshots/` (Chrome 160, 1920×1080, original 3D room/person assets, simulation layer only). They are not Blender renders and are not AI-generated. They intentionally show the simulation layer: the real-video/perception overlay used local-only Mixkit footage that is **not** part of the public release and is therefore not shown here. To try local video and the real pose model, supply your own local MP4.

| README file | Original capture | SHA-256 (identical copy) | What it shows |
| --- | --- | --- | --- |
| `hero-3d-living-room.png` | `docs/screenshots/01-first-screen-day.png` | `6702753972da536d35f9225a13bc297926b12f3a576c0ca342ca79d46129792f` | Interactive 3D living room — first screen, day / Home, simulation mode |
| `interactive-device-controls.png` | `docs/screenshots/04-light-interaction.png` | `84778f432617f5e9895a88c2093c0cdb95fa1cb85459285eaa4939436eb6232b` | Virtual device control — pendant light brightness and manual-control priority |
| `auto-mode-relax.png` | `docs/screenshots/11-auto-mode.png` | `64cc8f3a3eafd7bd326e590326b540ef9c874a09639f43867c8fc01ffb422f04` | AUTO mode — simulated sitting event drives the Relax scene (TV, lighting, AC, curtains) |

Captured 2026-12-18 with the original G1 build (pre-P1 inventory); these are the project's verified, distributable runtime screenshots. They illustrate the 3D room, virtual devices, scenes and AUTO/simulation UI, which remain part of the product. They are **not** presented as screenshots of the real-video/perception overlay or of the latest audit UI.

## Badges

Badges are **local hand-authored SVGs** (no third-party badge service, no external request) linked to verifiable project artifacts:

| Badge | Link target | Claim / evidence |
| --- | --- | --- |
| `badge-license-mit.svg` | [LICENSE](../../../LICENSE) | MIT project license |
| `badge-verification.svg` | [Final release gate report](../../release-gate/FINAL_RELEASE_GATE_REPORT.md) | 105 unit tests and 32 end-to-end tests were run and passed in the full local verification (real-clip tests require local-only fixtures); in a clean public checkout without fixtures, 21 pass / 11 skip / 0 fail. Not a continuously running CI status badge. |
| `badge-release-gate.svg` | [Final release gate report](../../release-gate/FINAL_RELEASE_GATE_REPORT.md) | Current documented release-gate verdict: CONDITIONAL GO (public source package + local demo scope; conditions are listed in the report). Not a GitHub release or marketplace badge. |

## Reuse

MIT — reuse with attribution to the project. Screenshots must not be presented as real smart-home hardware, real-video inference output, or third-party endorsements.
