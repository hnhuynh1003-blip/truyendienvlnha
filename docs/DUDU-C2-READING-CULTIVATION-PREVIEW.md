# C2 — Reading lineage to cultivation (2026-12-08)
Status: PROPOSAL / NOT OWNER APPROVED / NO RUNTIME ACTIVATION. Related #53, #55 and draft #72. Parent fcd593e27c0a826e0e6c36a8ae62edd08b707e41.

## Single lineage
Only the existing P2B accepted-reading transaction may supply cultivation credit. Preserve same UID, account EXP, level, Xu, inventory, existing gear and Honor. Source cursor: floor(lifetimeObservedMs/60000)*2 under personal-reading-v1 (2 EXP/min, 180 min/UTC day). Never convert account exp/level or loot, quest, shop or Arcade XP. Tu Vi is progression derived from this lineage, not another reward wallet. This unimported simulator does not authenticate a UID or attest a producer.
Proposed prospective activation: initialize cursor at existing eligible reading lineage, before accepting new slots in the same existing transaction. Preserve earlier account EXP/level/receipts. Historical credit of eligible P2B time is a separate owner decision; no raw EXP conversion. Real adapter needs same UID, source policy/epoch validation, monotonic cursor and atomic retry-safe state. No extra reward pipeline or read/write loop. No new Rules/collection without authorization.

## Draft balancing
Approved nine realms, ten stages each. Base costs [20,40,70,110,160,230,330,470,650]. Cost = 2*ceil(base*(10+zeroBasedStage)/20). Increasing within each realm and increasing entry costs; the first layer after a breakthrough may cost less than the previous barrier, deliberately providing a relief period. Minor stages automatically promote; major boundaries 1–8 require manual action. Final stage 90 can complete, no tenth realm. Overflow carries forward. First-attempt successes assumed below:
| Realm | units per realm | cumulative units | cumulative reading minutes |
|---|---:|---:|---:|
| Luyện Khí | 290 | 290 | 145 |
| Trúc Cơ | 580 | 870 | 435 |
| Kim Đan | 1020 | 1890 | 945 |
| Nguyên Anh | 1600 | 3490 | 1745 |
| Hóa Thần | 2320 | 5810 | 2905 |
| Luyện Hư | 3340 | 9150 | 4575 |
| Hợp Thể | 4790 | 13940 | 6970 |
| Đại Thừa | 6820 | 20760 | 10380 |
| Độ Kiếp | 9430 | 30190 | 15095 |
Failure preview deducts 15% of barrier cost rounded up from available progress, never lifetime; seven valid failures same barrier guarantee the eighth. Supplied outcome is explicitly simulation only. Exact probabilities, cooldown, injury, cap, overflow, historical activation, final behavior, curve and future stat/Honor mapping require owner review. Real attempt must check eligibility and durable unique attempt receipt, stable outcome on retry, cooldown/injury; no consumption of account EXP. No real RNG or stat/gear/Honor award.

## Next gate
C2 owner balance and historical-cursor review. C3 atomic reading projection + breakthrough persistence and tests, then C4 committed-state UI in Tu Tien and Phone; coordinate with #72 and preserve it unchanged. All three authenticated accounts only after explicit release and Firebase Rules verification. No live Firebase action, UI change, merge, deploy, migration or reset in this candidate.
