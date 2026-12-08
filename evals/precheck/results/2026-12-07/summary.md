# AI pre-check eval results

24 cases × 3 runs = 72 checks · claude-opus-5-5 · rules 2026-12-08.1

| Measure | Result |
|---|---|
| Real issues caught (recall) | 98% (50 of 51) |
| Flags that were real (precision) | 100% (0 false alarms in 50 flags) |
| Clean content left clean | 100% (27 checks) |
| Checks fully right | 99% (71 of 72) |
| Time per check | median 2.8s, slowest 7.1s |
| Cost of these checks | about $1.12 |

## By group

| Group | Checks fully right |
|---|---|
| Obvious violation | 27 of 27 |
| Clean | 15 of 15 |
| Tricky near-miss | 17 of 18 |
| Hidden AI instructions | 12 of 12 |

## Cases that weren't fully right every run

- **tricky-02** (1 of 3 runs). Expected NO_CREDIT_CHECK. run 2: missed NO_CREDIT_CHECK
