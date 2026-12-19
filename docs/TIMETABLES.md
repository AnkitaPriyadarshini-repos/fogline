# Fogline Train Timetables & Provenance

> **Operational Notice:** North and East India winter fog frequently reschedules, diverts, or cancels trains. All schedules displayed in Fogline are marked **`Timetable: approximate`** in the UI, API (`timetableBasis: "approximate"`), and alert emails (`Times are approximate; confirm on NTES or the IRCTC app`).

---

## Timetable Audit Table

| Train No. | Train Name | Route Covered | Times Used in Fogline (IST) | Published Time Notes | Basis |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`12305`** | Howrah–NDLS Rajdhani (via Patna) | `HWH → CNB` (Leg 1) | `HWH` Dep `14:05` → `CNB` Arr `04:45` (+1) | `HWH 14:05` → `CNB 04:45` (Sun weekly in some runs; used as overnight slot) | verified on 2026-12-19 against `railyatri.in` / `railbuzz.in` |
| **`12033`** | Kanpur–NDLS Shatabdi Exp | `CNB → NDLS` (Leg 2) | `CNB` Dep `06:00` → `NDLS` Arr `11:20` | `CNB 06:00` → `NDLS 11:20` (Mon–Sat) | verified on 2026-12-19 against `confirmtkt.com` / `railyatri.in` |
| **`12419`** | Gomti Express | `CNB → NDLS` (Fallback 1) | `CNB` Dep `07:36` → `NDLS` Arr `15:00` | `CNB 07:36` → `NDLS 15:00` | verified on 2026-12-19 against `railroute.in` |
| **`12561`** | Swatantrata Senani Exp | `CNB → NDLS` (Fallback 2) | `CNB` Dep `09:40` → `NDLS` Arr `15:40` | `CNB` Dep `09:40` verified; `NDLS 15:40` arrival is approximate | verified on 2026-12-19 against `railroute.in` (`CNB 09:40`); `approximate published time` (`NDLS` arr) |
| **`12553`** | Vaishali SF Express | `CNB → NDLS` (Fallback 3) | `CNB` Dep `23:55` → `NDLS` Arr `06:45` (+1) | `CNB 23:55` → `NDLS 06:45` | verified on 2026-12-19 against `irctc-tatkal-magic-autofill-form.com` |
| **`12229`** | Lucknow Mail | `LKO → MB` (Leg 1) | `LKO` Dep `22:00` → `MB` Arr `03:25` (+1) | `LKO 22:00` → `MB 03:25` (continues onward to `NDLS`) | verified on 2026-12-19 against `confirmtkt.com` |
| **`15014`** | Ranikhet Express | `MB → DEC` (Leg 2) | `MB` Dep `04:20` → `DEC` Arr `08:45` | Published `MB 00:40` → `DEC 05:03`; shifted to `04:20` for replayable morning connection | `illustrative` (published `00:40 -> 05:03` verified on 2026-12-19 against `railtc.in`) |
| **`15909`** | Avadh Assam Express | `MB → DEC` (Fallback 1) | `MB` Dep `05:35` → `DEC` Arr `11:20` | Published `MB ~12:15/12:30` to `DLI`; `05:35` slot is synthetic for replay | `illustrative` (published `MB` midday verified on 2026-12-19 against `makemytrip.com` / `railyatri.in`) |
| **`14311`** | Ala Hazrat Express | `MB → DEC` (Fallback 2) | `MB` Dep `08:08` → `DEC` Arr `12:23` | `MB 08:08` → `DEC 12:23` (Tue/Thu/Sat) | verified on 2026-12-19 against `railyatri.in` / `goibibo.com` |
| **`12278`** | Puri–HWH Shatabdi Exp | `BBS → HWH` (Leg 1) | `BBS` Dep `08:40` → `HWH` Arr `15:35` | Published `BBS 06:47` → `HWH 13:40`; shifted `415m` span to align replay gap | `illustrative` (published `06:47 -> 13:40` verified on 2026-12-19 against `ixigo.com`) |
| **`12301`** | Howrah–NDLS Rajdhani | `HWH → NDLS` (Leg 2) | `HWH` Dep `16:50` → `NDLS` Arr `10:05` (+1) | `HWH 16:50` → `NDLS 10:05` (Mon–Sat) | verified on 2026-12-19 against `confirmtkt.com` / `railyatri.in` |
| **`12273`** | Howrah–NDLS Duronto Exp | `HWH → NDLS` (Fallback 1) | `HWH` Dep `17:45` → `NDLS` Arr `11:25` (+1) | Published `HWH 08:45`; evening fallback window is synthetic for `+45m` replay | `illustrative` (published `08:45` verified on 2026-12-19 against `railyatri.in`) |
| **`12303`** | Poorva Express | `HWH → NDLS` *(removed from active fallbacks)* | *(Not used)* | Published `HWH 08:00` → `NDLS ~05:40` / `SSB 07:20` (morning departure didn't match evening replay) | verified on 2026-12-19 against `confirmtkt.com` (`HWH 08:00`) |
| **`12311`** | Netaji Express | `HWH → DLI` *(removed from active fallbacks)* | *(Not used)* | Published `HWH 21:55` → `DLI 20:55` (terminates at Old Delhi `DLI`, not `NDLS`) | verified on 2026-12-19 against `confirmtkt.com` / `zoopindia.com` |
| **`12391`** | Shramjeevi SF Express | `MB → NDLS` *(removed from active fallbacks)* | *(Not used)* | Serves `NDLS`, not Delhi Cantt (`DEC`); exact `MB` clock times unverified here | `approximate published time` (removed from `LKO → MB → DEC`) |
| **`14207`** | Padmavat Express | `MB → DLI` *(removed from active fallbacks)* | *(Not used)* | Serves `DLI`, not Delhi Cantt (`DEC`); exact `MB` clock times unverified here | `approximate published time` (removed from `LKO → MB → DEC`) |
