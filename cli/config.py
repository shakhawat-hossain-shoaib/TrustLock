"""Allocate non-overlapping local lab networks, including stopped projects."""
import ipaddress
import json
import re
import socket
import subprocess
from dataclasses import dataclass


@dataclass(frozen=True)
class Layout:
    name: str = "devnet"
    prefix: str = "172.29.0"
    base: int = 9544

    def __post_init__(self):
        if not re.fullmatch("[a-z][a-z0-9-]{0,30}", self.name):
            raise ValueError("Invalid network name")
        if not ipaddress.IPv4Network(self.subnet).is_private or not 1024 <= self.base <= 65435:
            raise ValueError("Invalid network layout")

    @property
    def subnet(self):
        return f"{self.prefix}.0/24"

    def ip(self, index):
        return f"{self.prefix}.{10+index}"

    def ports(self, count):
        return range(self.base+1, self.base+count+1)


def allocate(root, name, count):
    existing = []
    for path in root.glob("*/config/network.json"):
        config = json.loads(path.read_text())
        existing.append(Layout(path.parents[1].name, config.get("prefix", "172.29.0"),
                               config.get("base", 9544)))
    ids = subprocess.check_output(["docker", "network", "ls", "-q"], text=True).split()
    networks = json.loads(subprocess.check_output(["docker", "network", "inspect", *ids])) if ids else []
    used = [ipaddress.ip_network(item["Subnet"]) for n in networks
            for item in n["IPAM"]["Config"] or [] if item.get("Subnet")]
    used.extend(ipaddress.ip_network(layout.subnet) for layout in existing)
    for index in range(200):
        layout = Layout(name, "172.29.0" if index == 0 else f"10.203.{index}", 9544+index*100)
        if any(ipaddress.ip_network(layout.subnet).overlaps(net) for net in used):
            continue
        if any(abs(layout.base-other.base) < 100 for other in existing):
            continue
        try:
            for port in layout.ports(count):
                with socket.socket() as sock:
                    sock.bind(("127.0.0.1", port))
        except OSError:
            continue
        return layout
    raise RuntimeError("No free Docker subnet and RPC range")


def validate(root, config, layout, compose):
    genesis = json.loads((root / "config/genesis.json").read_text())["config"]
    if (genesis["chainId"] != config["chainId"] or
            genesis["qbft"]["blockperiodseconds"] != config["blockTime"] or
            compose["name"] != f"trustlock-{layout.name}" or
            compose["networks"]["besu-network"]["ipam"]["config"][0]["subnet"] != layout.subnet):
        raise ValueError("Genesis, metadata and Compose disagree")
    for i, port in enumerate(layout.ports(config["nodes"]), 1):
        service = compose["services"][f"node{i}"]
        if (service["ports"] != [f"127.0.0.1:{port}:8545"] or
                service["networks"]["besu-network"]["ipv4_address"] != layout.ip(i) or
                int(service["environment"]["BESU_NETWORK_ID"]) != config["chainId"]):
            raise ValueError(f"Invalid endpoints for node{i}")
