# Local Besu policies

Use Python 3.11+ and install requirements.txt in a virtual environment. Run from the repository root.

- `python trustlock.py permissions --status` compares local public keys, static peers, allowlists and Compose flags. It cannot certify running containers.
- `python trustlock.py permissions --nodes` installs missing lists and enables node checks. It refuses inconsistent existing lists. Compose validation failures trigger rollback. Keep the generated backup private.
- `python trustlock.py start` reconciles the Compose project. Schedule downtime if several containers need recreation.
- `python trustlock.py status` and `python trustlock.py inspect-node 1` query live JSON-RPC. Use `start-node 1`, `stop-node 1` or `restart-node 1` for existing containers only.

Run isolated regression tests with `python -m unittest discover -s tests`.
