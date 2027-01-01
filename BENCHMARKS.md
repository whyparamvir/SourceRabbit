# Benchmarks

Run on 1 January 2027. The Mistral plan's monthly allowance ran out during the last runs, so some comparisons are partial. They are marked.

## What the evidence supports

- The verdict step matches independent brute force on 20,016 of 20,016 random worlds.
- On held-out synthetic packets, SourceRabbit with Mistral Small is right on 753 of 768 answered headlines (98.0%, 95% interval 97.0 to 99.0) and approved no unsupported headline.
- On TSVer with the same model as the paper (`mistral-large-2512`), our method scores 73.3% on the 232 claims it answered. The paper reports 62.14% on all 280.

## What it does not support

- **A general state-of-the-art claim.** With GLM-5.4 our 72.86% beats the best published 63.57%, but the authors' own pipeline on GLM-5.4 scores 73.0% on the 115 claims it finished, against our 77.4% on the same claims (12 wins, 7 losses, p = 0.36). Most of that gain comes from the newer model.
- **A win over model reasoning in general.** On held-out headlines with Claude Haiku 5.5, step-by-step reasoning scored 98.8%, program-writing 98.2% and SourceRabbit 92.2% (n = 167, every fifth packet, same model and headlines). The large lead on the development set was with a smaller model and on data we tuned on.

## Kernel

`bench/fuzz.py` compares `kernel.py` with `oracle.py`, which evaluates concrete worlds and shares no code. The first two runs each showed 6 disagreements. The ones inspected were the oracle failing to sample values at or near zero. After fixing the oracle's sampling, the kernel was unchanged and disagreements fell to 0. Evidence resolution also matches all 20,000 correction histories from a generator written separately (`chronology.cjs`).

## QuietShift

Packets have 2 to 4 sites and one of seven evidence patterns: full, missing use, missing output, correction, unresolved conflict, certified limits, partial. GLM-5.4 wrote the documents and headlines from symbolic facts. A different model family audited each headline's meaning before scoring and kept 846 of 891.

| Development set, Mistral Small, n = 207 | Accuracy | Unsupported approved | Whole packet right |
|---|---|---|---|
| SourceRabbit (tuned here) | 99.0 | 0.0 | 97.1 |
| Step-by-step reasoning | 87.4 | 5.4 | 62.3 |
| Model writes a program | 81.2 | 10.0 | 50.7 |
| Direct answer | 55.6 | 23.8 | 5.8 |
| Counting agreeing documents | 42.0 | 56.2 | 4.3 |

| Held-out test, n = 846 planned | Answered | Accuracy | Unsupported approved |
|---|---|---|---|
| SourceRabbit | 768 | 98.0 (89.0 if unanswered count as wrong) | 0.0 |

| Held-out, Claude Haiku 5.5, n = 167 | Accuracy | Unsupported approved | Whole packet right |
|---|---|---|---|
| Step-by-step reasoning | 98.8 | 0.0 | 96.7 |
| Model writes a program | 98.2 | 0.0 | 95.0 |
| SourceRabbit | 92.2 | 0.0 | 80.0 |

The 92.2% is the live run. Replaying the saved answers gives 91.0%, because Claude's command line has no fixed-randomness setting and some documents were read more than once. Against reasoning: 1 headline only SourceRabbit got right, 12 only reasoning got right, p = 0.0034. Against program-writing: 2 and 12, p = 0.0129. Several misses share one cause: in data-centre packets, output measured in server-hours was not read correctly.

Of the 15 Mistral Small errors, 10 fell back to "not proven yet". At least three turn on wording such as "across every site", which a reader could fairly take either way.

Changes after freezing, all before any test score existed: one corrected audit prompt, one guard for emissions in tables, and one crash fix for a reading without a site. See `bench/FROZEN.txt`. Later, place names such as "East mill" and "East" were merged when no document lists the sites. Replaying every saved answer changed none of the 768 Mistral or 167 Claude Haiku predictions.

## TSVer

Data and scoring labels from [the authors' repository](https://github.com/marekstrong/TSVer), original v1 labels. Prompts were designed on the 24 development claims. The primary run, same-model run and control were written down before any test run.

| Run | Claims answered | Accuracy |
|---|---|---|
| Ours, GLM-5.4, three votes (primary) | 280 | 72.86 (67.5 to 77.9) |
| Ours, mistral-large-2512 | 232 | 73.28 (60.71 if unanswered count as wrong) |
| Authors' pipeline, GLM-5.4 (our run) | 115 | 73.04, ours on the same 115: 77.39 |
| Published, Gemini 2.5 Pro | 280 | 63.57 |
| Published, mistral-large-2512 | 280 | 62.14 |

The 232 answered claims do not look easier: our GLM-5.4 run scores 73.71 on them and 72.86 overall. Our system selects data with a model, computes coverage, change, ranks and extremes in code, then asks a model for the verdict. TSVer claims are too varied for the exact kernel, so these results do not test it.

## To finish

With API access restored, answers already saved are reused:

```sh
python bench/run.py test ours,direct,cot,pot,vote mistral-small-2603
python bench/tsver.py ../external/TSVer/data/tsver_test_v1.jsonl ours mistral-large-2512 bench/results/tsver/test-ours-large2512.jsonl
python bench/tsver.py ../external/TSVer/data/tsver_test_v1.jsonl official zai-glm-5-4 bench/results/tsver/test-official-glm.jsonl
python bench/stats.py
```
