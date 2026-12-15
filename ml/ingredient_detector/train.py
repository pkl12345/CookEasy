import argparse
import tempfile
from pathlib import Path

import yaml
from ultralytics import YOLO


ROOT = Path(__file__).resolve().parent


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fine-tune a YOLO ingredient detector on a labeled dataset."
    )
    parser.add_argument("--data", type=Path, default=ROOT / "data.yaml")
    parser.add_argument("--model", default="yolo11n.pt")
    parser.add_argument("--epochs", type=int, default=80)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--device", default=None)
    parser.add_argument("--name", default="cookeasy-ingredients")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    data_file = args.data.resolve()
    if not data_file.is_file():
        raise FileNotFoundError(f"Dataset config not found: {data_file}")

    with data_file.open(encoding="utf-8") as file:
        dataset = yaml.safe_load(file)

    if not isinstance(dataset, dict) or not isinstance(dataset.get("path"), str):
        raise ValueError("Dataset config must define a dataset root in 'path'.")

    dataset_root = Path(dataset["path"])
    if not dataset_root.is_absolute():
        dataset_root = (data_file.parent / dataset_root).resolve()
    dataset["path"] = str(dataset_root)

    for split in ("train", "val"):
        image_dir = dataset_root / dataset.get(split, "")
        label_dir = image_dir.parent.parent / "labels" / image_dir.name
        if not image_dir.is_dir() or not any(image_dir.iterdir()):
            raise FileNotFoundError(f"Missing or empty {split} images: {image_dir}")
        if not label_dir.is_dir() or not any(label_dir.glob("*.txt")):
            raise FileNotFoundError(f"Missing YOLO labels for {split}: {label_dir}")

    if not isinstance(dataset.get("names"), dict) or len(dataset["names"]) < 2:
        raise ValueError("Dataset config must define at least two class names.")

    with tempfile.NamedTemporaryFile(
        mode="w",
        encoding="utf-8",
        suffix=".yaml",
        dir=ROOT,
        delete=False,
    ) as config_file:
        yaml.safe_dump(dataset, config_file, sort_keys=False, allow_unicode=True)
        resolved_config = Path(config_file.name)

    try:
        model = YOLO(args.model)
        model.train(
            data=str(resolved_config),
            epochs=args.epochs,
            imgsz=args.imgsz,
            batch=args.batch,
            device=args.device,
            patience=20,
            seed=42,
            project=str(ROOT / "runs"),
            name=args.name,
        )

        run_dir = Path(model.trainer.save_dir)
        best_weights = run_dir / "weights" / "best.pt"
        if not best_weights.is_file():
            raise FileNotFoundError(f"Training finished without best weights: {best_weights}")

        test_images = dataset_root / dataset.get("test", "")
        test_labels = dataset_root / "labels" / test_images.name
        has_test_data = (
            test_images.is_dir()
            and any(test_images.iterdir())
            and test_labels.is_dir()
            and any(test_labels.glob("*.txt"))
        )
        evaluation_split = "test" if has_test_data else "val"
        metrics = model.val(data=str(resolved_config), split=evaluation_split)

        print(f"Best weights: {best_weights}")
        print(f"Evaluation split: {evaluation_split}")
        print(f"mAP50: {metrics.box.map50:.4f}")
        print(f"mAP50-95: {metrics.box.map:.4f}")
        print(f"Precision: {metrics.box.mp:.4f}")
        print(f"Recall: {metrics.box.mr:.4f}")
        print(f"Training artifacts: {run_dir}")
    finally:
        resolved_config.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
