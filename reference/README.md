# Reference Implementation

This directory contains the **HumiTime Protocol Reference Implementation** — a minimal, dependency-free JavaScript implementation of the six pure mathematical functions defined in the whitepaper.

## Scope

| File | Contents |
|------|----------|
| `core.js` | Six pure functions: quantization, boundary clamping, closure check, local-offset conversion |
| `epochs.js` | Verified epoch constants from Appendix A of the whitepaper |

## What This Is Not

This is **not** the production HumiTime engine.

The production engine includes:
- The full scanline sweep implementation
- Rule arbitration logic (weight comparator, event stream builder)
- Cross-language parity framework (PHP ↔ JavaScript)
- Persistence layer integration
- API surface

The reference implementation contains only the **mathematical invariant layer** — the functions whose correctness is directly verifiable from the whitepaper's formal definitions, and which the production engine composes internally.

## Usage

```js
import {
  SECONDS_PER_DAY,
  GRID_CELL_SIZE,
  alignFloor,
  alignCeil,
  clampFloor,
  clampCeil,
  checkClosure,
  toLocalOffset,
} from './core.js';
```

Node.js ≥ 18 required. No external dependencies.

## License

MIT — see `../LICENSE-CODE`
