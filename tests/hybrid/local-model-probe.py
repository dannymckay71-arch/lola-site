"""Run a public, small instruction model locally on the CI CPU.
No API inference, no account credentials, no learner data. The model
receives only gold-free requests. Strict JSON validation happens in JS.
"""
import argparse
import json
import os
import time
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("requests")
parser.add_argument("output")
args = parser.parse_args()

os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
os.environ["TOKENIZERS_PARALLELISM"] = "false"
from huggingface_hub import model_info, snapshot_download
from transformers import AutoModelForCausalLM, AutoTokenizer
import torch

repo = "Qwen/Qwen2.5-1.5B-Instruct"
revision = model_info(repo, token=False).sha
print(f"MODEL {repo} {revision}", flush=True)
snapshot = snapshot_download(
    repo, revision=revision, token=False,
    allow_patterns=["*.json", "*.safetensors", "*.txt", "*.model", "LICENSE"]
)
tokenizer = AutoTokenizer.from_pretrained(snapshot, local_files_only=True, trust_remote_code=False)
model = AutoModelForCausalLM.from_pretrained(
    snapshot, local_files_only=True, trust_remote_code=False,
    torch_dtype=torch.float32,
).eval()
torch.set_num_threads(min(4, os.cpu_count() or 1))
requests = json.loads(Path(args.requests).read_text(encoding="utf8"))
if len(requests) != 24:
    raise ValueError("Only the frozen 24-case benchmark is permitted")
results = []
for request in requests:
    focus = request["input"]["focus"]
    prompt = request["instruction"] + "\nOutput one plain JSON object only, no Markdown, no explanation.\n"
    messages = [
        {"role":"system","content":prompt},
        {"role":"user","content":json.dumps({"input":request["input"],"output_schema":request["outputSchema"]},ensure_ascii=False)}
    ]
    encoded = tokenizer.apply_chat_template(messages, tokenize=True, add_generation_prompt=True, return_tensors="pt")
    started = time.monotonic()
    with torch.inference_mode():
        generated = model.generate(
            input_ids=encoded, attention_mask=torch.ones_like(encoded),
            max_new_tokens=120, do_sample=False,
            pad_token_id=tokenizer.eos_token_id,
        )
    output = tokenizer.decode(generated[0, encoded.shape[-1]:], skip_special_tokens=True)
    row = {"id":focus["id"],"output":output,"seconds":round(time.monotonic()-started,2)}
    results.append(row)
    print(f"PROBE {row['id']} {row['seconds']}s", flush=True)
    # Keep partial evidence if the runner reaches its time limit.
    Path(args.output).write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding="utf8")
print("COMPLETE",len(results),flush=True)
