#!/usr/bin/env python3
"""Fine-tune Model 1 (Qwen2.5-7B-Instruct) with Unsloth QLoRA on Kaggle."""

import argparse
import json
import subprocess
import sys
from pathlib import Path

from datasets import load_dataset


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fine-tune CookEasy Model 1 on Kaggle with Unsloth QLoRA."
    )
    parser.add_argument(
        "--base-jsonl",
        type=Path,
        default=None,
        help="Optional raw base_recipes_clean.jsonl to prepare train/val automatically.",
    )
    parser.add_argument(
        "--train-file",
        type=Path,
        default=Path("ml/recipe_llm/dataset/model1_train.jsonl"),
    )
    parser.add_argument(
        "--val-file",
        type=Path,
        default=Path("ml/recipe_llm/dataset/model1_val.jsonl"),
    )
    parser.add_argument(
        "--val-raw-file",
        type=Path,
        default=Path("ml/recipe_llm/dataset/model1_val_raw.jsonl"),
    )
    parser.add_argument(
        "--model-name",
        default="unsloth/Qwen2.5-7B-Instruct-bnb-4bit",
    )
    parser.add_argument("--max-seq-length", type=int, default=3072)
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--batch-size", type=int, default=2)
    parser.add_argument("--grad-accum", type=int, default=4)
    parser.add_argument("--learning-rate", type=float, default=2e-4)
    parser.add_argument("--lora-r", type=int, default=16)
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("ml/recipe_llm/outputs/qwen25-cookeasy-model1"),
    )
    parser.add_argument(
        "--save-merged",
        action="store_true",
        help="Also export merged 16-bit weights for vLLM/Transformers serving.",
    )
    return parser.parse_args()


def maybe_prepare_dataset(args: argparse.Namespace) -> None:
    if args.base_jsonl is None:
        return
    prep_script = Path(__file__).resolve().parent / "prepare_dataset.py"
    dataset_dir = args.train_file.parent
    subprocess.run(
        [
            sys.executable,
            str(prep_script),
            "--input",
            str(args.base_jsonl),
            "--output-dir",
            str(dataset_dir),
        ],
        check=True,
    )


def main() -> None:
    args = parse_args()
    maybe_prepare_dataset(args)

    if not args.train_file.is_file():
        raise FileNotFoundError(f"Training file not found: {args.train_file}")
    if not args.val_file.is_file():
        raise FileNotFoundError(f"Validation file not found: {args.val_file}")

    from unsloth import FastLanguageModel, is_bfloat16_supported
    from unsloth.chat_templates import get_chat_template, train_on_responses_only
    from transformers import DataCollatorForSeq2Seq
    from trl import SFTConfig, SFTTrainer

    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=args.model_name,
        max_seq_length=args.max_seq_length,
        dtype=None,
        load_in_4bit=True,
    )

    model = FastLanguageModel.get_peft_model(
        model,
        r=args.lora_r,
        target_modules=[
            "q_proj",
            "k_proj",
            "v_proj",
            "o_proj",
            "gate_proj",
            "up_proj",
            "down_proj",
        ],
        lora_alpha=args.lora_r,
        lora_dropout=0,
        bias="none",
        use_gradient_checkpointing="unsloth",
        random_state=42,
    )

    tokenizer = get_chat_template(tokenizer, chat_template="qwen-2.5")

    def formatting_prompts_func(examples: dict) -> dict:
        texts = [
            tokenizer.apply_chat_template(
                convo, tokenize=False, add_generation_prompt=False
            )
            for convo in examples["messages"]
        ]
        return {"text": texts}

    dataset = load_dataset(
        "json",
        data_files={"train": str(args.train_file), "validation": str(args.val_file)},
    )
    dataset = dataset.map(formatting_prompts_func, batched=True)

    args.output_dir.mkdir(parents=True, exist_ok=True)
    training_args = SFTConfig(
        output_dir=str(args.output_dir / "checkpoints"),
        per_device_train_batch_size=args.batch_size,
        gradient_accumulation_steps=args.grad_accum,
        warmup_steps=10,
        num_train_epochs=args.epochs,
        learning_rate=args.learning_rate,
        fp16=not is_bfloat16_supported(),
        bf16=is_bfloat16_supported(),
        logging_steps=10,
        eval_strategy="epoch",
        save_strategy="epoch",
        load_best_model_at_end=True,
        metric_for_best_model="eval_loss",
        optim="adamw_8bit",
        weight_decay=0.01,
        lr_scheduler_type="cosine",
        seed=42,
        dataset_text_field="text",
        max_seq_length=args.max_seq_length,
        report_to="none",
    )

    trainer = SFTTrainer(
        model=model,
        tokenizer=tokenizer,
        train_dataset=dataset["train"],
        eval_dataset=dataset["validation"],
        data_collator=DataCollatorForSeq2Seq(tokenizer=tokenizer),
        args=training_args,
    )

    trainer = train_on_responses_only(
        trainer,
        instruction_part="<|im_start|>user\n",
        response_part="<|im_start|>assistant\n",
    )

    train_stats = trainer.train()
    eval_metrics = trainer.evaluate()

    lora_dir = args.output_dir / "lora_adapter"
    model.save_pretrained(str(lora_dir))
    tokenizer.save_pretrained(str(lora_dir))

    if args.save_merged:
        merged_dir = args.output_dir / "merged_16bit"
        model.save_pretrained_merged(str(merged_dir), tokenizer, save_method="merged_16bit")

    summary = {
        "train_runtime_seconds": train_stats.metrics.get("train_runtime"),
        "train_loss": train_stats.metrics.get("train_loss"),
        "eval_loss": eval_metrics.get("eval_loss"),
        "lora_adapter_dir": str(lora_dir.resolve()),
    }
    (args.output_dir / "training_summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
