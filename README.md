# token-radar-01-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/eyan7h/token-radar-01-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/eyan7h/token-radar-01-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A pre-token radar that reads the sealed DefiLlama snapshot and ranks protocols by an implied value derived only from their own figures: TVL, seven-day TVL change, and the time their record has carried no token. The dashboard is a self-contained static page with a sortable board, category filters, a live-token view and a per-protocol farm plan with costs and holding times. No name is special-cased.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

The program writes `out/board.json`, `out/data.js`, the dashboard, three screenshots and `out/dossier.json`. It uses Node 22's TypeScript stripping and the standard library only.

---

<sub>Entered on [make.fun](https://make.fun/?ref=x69b8byr&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
