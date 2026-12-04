"""Start a fresh loopback ledger with the London map. Pass --test to exercise creation."""
import argparse
import json
import os
import re
from pathlib import Path
import signal
import socket
import subprocess
import tempfile
import time
from urllib.request import urlopen
from urllib.error import URLError

from map_roots import MAPS, map_root

ROOT = Path(__file__).resolve().parents[2]
ENDPOINT = "http://127.0.0.1:3030"
# Public devnode genesis fixture used by Leo. Only the temporary contract copy uses this owner.
DEV_KEY = "APrivateKey1zkp8CZNn3yeCseEtxuVPbDCwSyhGW6yZKUYKfgXmcpoGPWH"
DEV_OWNER = "aleo1rhgdu77hgyqd3xjj8ucu3jj9r2krwz6mnzyd80gncr5fxcwlh5rsvzp9px"
OPPONENT = "aleo1s3ws5tra87fjycnjrwsjcrnw2qxr8jfqqdugnf0xzqqw29q9m5pqem2u4t"


def read(path):
    with urlopen(ENDPOINT + "/testnet/" + path, timeout=5) as response:
        return json.load(response)


def run(project, *args, rejection=None):
    result = subprocess.run(
        ["leo", *args, "--endpoint", ENDPOINT, "--network", "testnet", "--devnet", "--broadcast", "--yes"],
        cwd=project, env={**os.environ, "PRIVATE_KEY": DEV_KEY},
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=600,
    )
    if rejection:
        if "confirmed!" in result.stdout or rejection not in result.stdout:
            raise RuntimeError(result.stdout[-2000:])
    elif result.returncode or "confirmed!" not in result.stdout:
        raise RuntimeError(result.stdout[-2000:])
    return result.stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--test", action="store_true")
    parser.add_argument("--create", nargs=3, metavar=("GAME_ID", "STATION", "DETECTIVE"),
                        help="Submit a creation transaction to the running local fixture.")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="yard-ledger-") as directory:
        project = Path(directory)
        (project / "src").mkdir()
        (project / "program.json").write_bytes((ROOT / "contracts/program.json").read_bytes())
        source = (ROOT / "contracts/src/main.leo").read_text()
        owner = next(line for line in source.splitlines() if line.startswith("const PROGRAM_OWNER:"))
        (project / "src/main.leo").write_text(source.replace(owner, f"const PROGRAM_OWNER: address = {DEV_OWNER};"))
        if args.create:
            game, station, detective = args.create
            run(project, "execute", "create_game", f"{int(game)}u64", f"{int(station)}u8", "0u64", detective)
            print(f"Game {game} confirmed on the local ledger.")
            return
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 3030))
        node = subprocess.Popen(
            ["npx", "--yes", "@provablehq/aleo-devnode@0.4.0", "start", "--socket-addr", "127.0.0.1:3030",
             "--private-key", DEV_KEY], cwd=project, start_new_session=True,
            stdout=subprocess.DEVNULL,
        )
        try:
            for _ in range(240):
                if node.poll() is not None:
                    raise RuntimeError("The devnode exited during startup.")
                try:
                    read("block/height/latest")
                    break
                except URLError:
                    time.sleep(.25)
            else:
                raise TimeoutError("Devnode startup timed out.")
            print("Deploying the local Scotland Yard fixture…", flush=True)
            run(project, "deploy")
            run(project, "execute", "publish_map", map_root(MAPS / "scotland_yard.csv"), "--skip-execute-proof")
            if args.test:
                check = ["node", str(ROOT / "frontend/tests/local-creation.mjs")]
                start, occupied = json.loads(subprocess.check_output([*check, "before"], text=True))
                run(project, "execute", "create_game", "0u64", f"{occupied}u8", "0u64", OPPONENT, rejection="'assert.neq' failed")
                accepted = run(project, "execute", "create_game", "0u64", f"{start}u8", "0u64", OPPONENT)
                run(project, "execute", "create_game", "0u64", f"{start}u8", "0u64", OPPONENT,
                    "--skip-execute-proof", rejection="Transaction rejected.")
                transaction = re.search(r"transaction ID: '(at1\w+)'", accepted).group(1)
                subprocess.run([*check, "after", transaction], check=True)
            print("Local Scotland Yard ledger ready at " + ENDPOINT + "/testnet. Press Ctrl-C to stop.", flush=True)
            node.wait()
        finally:
            if node.poll() is None:
                os.killpg(node.pid, signal.SIGTERM)
                node.wait(timeout=15)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
