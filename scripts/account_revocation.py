"""Temporarily revoke the buyer across the seven-validator lab."""
from cli.accounts import identities
from cli.policy import manage, read_accounts
from scripts.account_permissioning import submit
from scripts.apply_accounts import roll
from trustlock import NETWORK, docker_command, permission_plan


def main():
    def load():
        return permission_plan(7)

    buyer = identities(NETWORK)["buyer"]
    original = read_accounts(load()[3])
    if not original or buyer not in original:
        raise ValueError("Expected an allowed buyer")
    submit("buyer", True)
    manage(NETWORK, load, docker_command, "remove-account", buyer)
    try:
        roll()
        for port in range(9545, 9552):
            submit("buyer", False, port)
    finally:
        manage(NETWORK, load, docker_command, "allow-account", buyer)
        if read_accounts(load()[3]) != original:
            raise RuntimeError("Review changed account policies before restarting")
        roll()
    submit("buyer", True)


if __name__ == "__main__":
    main()
