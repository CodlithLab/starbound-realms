# Branch Protection

`main` is protected. These are the required status checks a pull request must
pass before it can be merged, as defined in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml),
[`.github/workflows/codeql.yml`](../.github/workflows/codeql.yml), and
[`.github/workflows/sdk-bundle-size.yml`](../.github/workflows/sdk-bundle-size.yml):

| Check | Workflow | What it verifies |
|---|---|---|
| `format` | CI | Code is formatted (`rustfmt`, Prettier) |
| `lint` | CI | Linting passes (`clippy`, ESLint) |
| `secret-scan` | CI | No secrets committed to the diff |
| `audit` | CI | No known-vulnerable dependencies (`cargo audit`, `npm audit`) |
| `contracts` | CI | Soroban contracts build and their test suites pass |
| `sdk` | CI | SDK builds and its test suite passes |
| `backend` | CI | Backend builds and its test suite passes |
| `frontend` | CI | Frontend builds and its test suite passes |
| `analyze` | CodeQL Security Analysis | Static security analysis finds no new alerts |
| `sdk-bundle-size` | SDK Bundle Size | SDK bundle size has not regressed beyond the configured threshold |

A PR cannot merge into `main` until every check above reports success. Adding
a new workflow job that should gate merges requires also adding it as a
required check in the repository's branch protection settings — CI passing
on its own does not block merges unless the check is listed there.
