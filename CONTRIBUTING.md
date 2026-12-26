# Contributing to TrustLock

Use a branch for each change. Describe the behavior you want to change, how to reproduce it and the expected result. For sensitive findings, follow the [private reporting policy](SECURITY.md).

## Prepare a development checkout

Start with the [first-run guide](docs/getting-started.md). Activate the virtual environment from the repository root and install development dependencies.

```sh
. .venv/bin/activate
python -m pip install ruff==0.17.8
(cd backend && npm ci)
(cd frontend && npm ci)
```

Use a dedicated lab with simulated TLT. Preserve the existing deployment records and block history. Keep generated state under ignored networks/. Use synthetic evidence and test-only identities in fixtures.

## Test a change

Run the relevant checks from the repository root. The first group works without a running devnet after dependency installation.

```sh
ruff check cli scripts tests trustlock.py
python -m unittest discover -s tests
(cd contracts && npm run check && npm test)
(cd backend && npm run build)
(cd frontend && npm run build)
docker compose config --quiet
```

The integration checks require deployed contracts, healthy Compose services and Chrome. Rebuild the packaged app to include local changes. Backend tests write lab sessions, audit records and index checkpoints.

```sh
export LAB_UID="$(id -u)" LAB_GID="$(id -g)"
docker compose up --build -d --wait --wait-timeout 180
python scripts/security_checks.py --app
(cd backend && npm test)
(cd frontend && PLAYWRIGHT_BASE_URL=http://127.0.0.1:8080 npm test)
```

## Submit a pull request

- Include a regression test for changed behavior. For contract changes, cover invalid callers, deadline boundaries and token balances.
- Describe migrations, changes to public interfaces, restart requirements and recovery steps.
- Update the relevant guide and [unreleased changelog](CHANGELOG.md). Include a screenshot for visible changes after checking it for sensitive data.
- Review the staged diff and list checks run, skipped or failing. Keep secrets, private evidence and generated network files out of commits.

The [CI workflow](.github/workflows/ci.yml) provisions its own four-validator network. Review [licensing](LICENSING.md) before adding third-party code or assets.
