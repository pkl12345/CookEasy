#!/usr/bin/env python3
"""Install an exported PEFT LoRA adapter from a ZIP into the local model directory."""

import argparse
import json
import shutil
import stat
import tempfile
from pathlib import Path, PurePosixPath
from zipfile import BadZipFile, ZipFile

DEFAULT_DESTINATION = Path(__file__).resolve().parent / "outputs/vietnamese_chef_lora"
ADAPTER_FILES = {
    "adapter_config.json",
    "adapter_model.safetensors",
    "tokenizer.json",
    "tokenizer_config.json",
    "special_tokens_map.json",
    "added_tokens.json",
    "vocab.json",
    "merges.txt",
    "tokenizer.model",
    "chat_template.jinja",
    "chat_template.json",
}


def read_config(config_path: Path) -> dict:
    with config_path.open(encoding="utf-8") as config_file:
        config = json.load(config_file)
    if not isinstance(config, dict) or config.get("peft_type") != "LORA":
        raise ValueError("adapter_config.json must declare a PEFT LoRA adapter.")
    base = config.get("base_model_name_or_path")
    if not isinstance(base, str) or not base.strip():
        raise ValueError("The adapter does not identify its base model.")
    return config


def install(archive: Path, destination: Path, adapter_dir: str | None) -> dict:
    if destination.exists():
        raise FileExistsError(f"Destination already exists: {destination}")

    with ZipFile(archive) as zip_file:
        roots = {
            PurePosixPath(entry.filename).parent
            for entry in zip_file.infolist()
            if not entry.is_dir() and PurePosixPath(entry.filename).name == "adapter_config.json"
        }
        if adapter_dir is not None:
            roots &= {PurePosixPath(adapter_dir)}
        if len(roots) != 1:
            candidates = ", ".join(sorted(map(str, roots))) or "none"
            raise ValueError(f"Select exactly one adapter directory with --adapter-dir. Found: {candidates}")
        root = roots.pop()

        destination.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=destination.parent) as temporary:
            staging = Path(temporary) / "adapter"
            staging.mkdir()
            for entry in zip_file.infolist():
                path = PurePosixPath(entry.filename)
                if entry.is_dir() or path.parent != root or path.name not in ADAPTER_FILES:
                    continue
                if stat.S_ISLNK(entry.external_attr >> 16):
                    raise ValueError(f"Symbolic link in adapter archive: {entry.filename}")
                with zip_file.open(entry) as source, (staging / path.name).open("xb") as target:
                    shutil.copyfileobj(source, target)

            config = read_config(staging / "adapter_config.json")
            if not (staging / "adapter_model.safetensors").is_file():
                raise ValueError("The archive must contain adapter_model.safetensors next to adapter_config.json.")
            staging.rename(destination)
    return config


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--destination", type=Path, default=DEFAULT_DESTINATION)
    parser.add_argument("--adapter-dir", help="Directory within ZIP if it contains multiple adapters")
    args = parser.parse_args()
    try:
        config = install(args.archive, args.destination, args.adapter_dir)
    except (BadZipFile, OSError, ValueError) as exc:
        parser.error(str(exc))
    print(f"Installed LoRA adapter: {args.destination}")
    print(f"Base model declared by the adapter: {config['base_model_name_or_path']}")
