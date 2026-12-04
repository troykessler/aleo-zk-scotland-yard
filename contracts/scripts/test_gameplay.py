"""Run stateful Leo gameplay tests against an isolated copy of the contract."""

from pathlib import Path
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def run_tests(project):
    result = subprocess.run(["leo", "test", "--offline"], cwd=project, check=False)
    if result.returncode:
        raise SystemExit(result.returncode)


def main():
    # The regular tests exercise the unmodified program first.
    run_tests(ROOT)

    with tempfile.TemporaryDirectory(prefix="scotlandyard-gameplay-") as directory:
        project = Path(directory)
        (project / "src").mkdir()
        (project / "tests").mkdir()
        shutil.copy(ROOT / "program.json", project / "program.json")

        source = (ROOT / "src/main.leo").read_text()
        fixture = (ROOT / "tests/gameplay_fixture.leo.txt").read_text()
        source = (source.rsplit("}", 1)[0] + fixture + "\n}\n")
        source = source.replace("\nstruct ", "\nexport struct ")

        # A test wrapper calls the entry functions from another program. Using
        # signer here gives those calls the same identity as a direct player call.
        source = source.replace("std::ctx::caller()", "std::ctx::signer()")

        # Leo 4.4.6 cannot import array types sized with another program's consts.
        for name, value in (
            ("MAX_MOVES", "24u8"),
            ("GAME_DETECTIVES", "4u8"),
            ("MAP_MERKLE_ROOT_DEPTH", "9u8"),
        ):
            source = re.sub(r"^const " + name + r":[^\n]*\n", "", source, flags=re.MULTILINE)
            source = re.sub(r"\b" + name + r"\b", value, source)

        (project / "src/main.leo").write_text(source)
        (project / "tests/gameplay.leo").write_text(
            (ROOT / "tests/gameplay_cases.leo.txt").read_text()
        )
        run_tests(project)


if __name__ == "__main__":
    main()
