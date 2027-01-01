<div align="center">

# SourceRabbit

**Evidence checker for numerical claims**

An evidence engine for claims about numbers. Give it a claim and the documents behind it. It traces where the number came from, computes every result the records allow, tests how much each source matters, and tells you what you can safely say.

[**Open the live app**](https://sourcerabbit.onrender.com) · [Watch the 2-minute demo](https://whyparamvir.github.io/SourceRabbit/) · [Test results](https://sourcerabbit.onrender.com/results) · [Full benchmark notes](BENCHMARKS.md)

<img src="docs/result.png" alt="SourceRabbit strikes out 40% and writes 5% beside it in the headline: Riverloom cut water use by 40% across its factories" width="880">

</div>

Built for **HackOrbit 2027, problem 03: Five sources, one claim**. The brief's mill story is one built-in example. The engine handles claims that one quantity rose, fell or held steady between two periods, and was tested on ten industries. Every company in the samples is fictional.

> [!IMPORTANT]
> **Checking your own documents currently needs your own AI key.** The live app reads documents with Mistral, but our benchmark runs used up this month's Mistral allowance. Until that credit is refilled, or resets on 4 January 2027, choose **Use your own AI key** in the sidebar ([how it works and how your key is protected](#use-your-own-ai)). The built-in examples, paper search and source checks work without a key.

**Contents:** [What it does](#what-it-does) · [Try it in two minutes](#try-it-in-two-minutes) · [How it answers the brief](#how-it-answers-the-brief) · [How to use it](#how-to-use-it) · [Use your own AI](#use-your-own-ai) · [How it works](#how-it-works) · [Benchmarks](#benchmarks) · [Methodology](#methodology) · [Run it yourself](#run-it-yourself) · [Limits](#limits) · [Privacy](#privacy-and-security) · [Credits and references](#credits-and-references)

## What it does

| | You give it | You get |
|---|---|---|
| **Check a claim** | A headline and the documents behind it | A verdict, the trail back to the original figure, an evidence ledger, a stress test of every source, the strongest sentence you can publish now, and which record to ask for next |
| **Check a source** | A link or a DOI | Author, date, what it cites, and any retraction or correction on record. Facts only, no trust score |
| **Research a question** | A question in plain words | Published papers and, when a model is available, a short AI summary. Code matches every quotation word for word with the paper's abstract |

Work is kept in **projects**. Each has a source library, grouped by what every source turned out to be (original record, repeat, paper, web page, background), and a history of checks. There are no accounts.

## Try it in two minutes

The samples need no key and no setup.

1. Open the [live app](https://sourcerabbit.onrender.com). On the free plan the first load can take about a minute.
2. Choose **Five stories say a mill cut water 40%**.
3. At **08:50** the answer is *Not proven yet*. Five reports lead back to one pilot, and West mill's readings are missing.
4. Pick **08:56**. West's log arrives and the answer becomes *The records say otherwise*: total water fell 20%.
5. Pick **08:59**. West corrects its figure and 40% is struck out for **5%**. The old file still has more citations. That changes nothing.
6. Open **Try another wording** and choose *East mill used 40% less water per metre of cloth*. Now it is *Backed by the records*. Same number, different question.
7. Open **Parcelwren couriers** to see the method on emissions, where a claim is ruled out **even though a record is missing**.

## How it answers the brief

| The brief asks | What SourceRabbit does |
|---|---|
| Can it spot when five reports repeat one unsupported claim? | Follows each report to its origin and counts measurements, not mentions |
| What did the percentage actually measure? | Finds the place and measure where the number is true: water *per metre*, at *East* only |
| What is the strongest sentence we can publish now? | Fills a fixed sentence pattern with computed figures. AI supplies only names for things, such as "water" or "mill" |
| What evidence would justify a stronger one? | Names the missing readings and the threshold that would settle it |
| What happens when West's log arrives, then is corrected? | Recalculates at each deadline, and shows the answer before and after the correction |
| The old file has more citations. Does it win? | No. An explicit correction retires a figure, however often the old one is cited |
| What did the university confirm? | Quotes its letter: it verified cloth produced and did not examine water |
| Can an editor check the arithmetic without reading everything? | Shows each sum, and each reading with its source |
| Would it work beyond this case? | Tested on seven unseen industries, including emissions per parcel |
| Track claims by place, period, unit and source | The evidence ledger under *How the engine decided* does exactly this, and shows the gaps |
| Compare with a model that counts agreeing passages | Included in the [benchmarks](#benchmarks) as "counting agreeing documents" |

## How to use it

**Check a claim**

1. Choose **New project** and give it a name.
2. Type the claim, such as "We cut water use by 40%".
3. Add what it is based on. Paste text, or drop `.txt`, `.md`, `.csv` or `.tsv` files (up to 20 sources of 4,000 characters each).
4. Select **Check claim** and read the marked-up headline:

| Mark | Meaning |
|---|---|
| Blue underline, *Backed by the records* | True in every case the records allow |
| Red strike, *The records say otherwise* | False in every case the records allow. The real figure is written in when it is known exactly |
| Amber circle, *Not proven yet* | It could still go either way. The note says whose readings to ask for |

5. Under **How the engine decided**, see the evidence ledger, the range the claim needs and the range the records allow. Under **Stress test**, see which sources the answer rests on.
6. Open the folded sections for the sums, every reading and its source, the range of possible results, and two invented cases that fit the records but disagree.
7. Copy the safe sentence, copy the full report, or save it as a PDF.

**Check a source.** Paste a link or DOI. Save the result to the project, or check a claim against that page.

**Research a question.** Ask in plain words. Save useful papers to the project and copy the reference list.

**Edit the example.** [`/case`](https://sourcerabbit.onrender.com/case) lets you change any Riverloom figure and watch the verdict move.

## Use your own AI

The samples need no AI account. For your own documents, the app's backend uses Mistral (`mistral-small-2603`). That shared credit has run out for now, so either connect your own account with **Use your own AI key** in the sidebar, or wait until the project's Mistral credit is refilled.

| Option | How |
|---|---|
| **API key** | OpenAI, Anthropic (Claude), Google Gemini, Mistral, Groq or OpenRouter. Paste it, and the app checks it and lists the models you can use |
| **Sign in with OpenRouter** | Approve SourceRabbit on OpenRouter's own page. You can set a limit there and revoke it at any time |
| **Claude subscription** | Runs on your own computer only, through Claude Code (below) |

**How your key is protected**

- It stays in the browser tab. It is not put in projects, and it is gone when you close the tab.
- It is sent over HTTPS with each check that needs it, used in memory for that check, then forgotten. The server never saves, logs or caches it, and never repeats it in an error.
- It can only go to the provider you picked. The six addresses are fixed in [`own.py`](own.py), and redirects are not followed.
- The server refuses keys sent over an unencrypted connection, and limits how often keys can be tried.
- The built-in samples never spend your credit.

Our server does handle your key while a check runs, so you are trusting this site for that moment. Use a separate key with a low spending limit, and delete it when you are done. If you would rather not trust a website at all, run SourceRabbit yourself.

**Why not ChatGPT Plus or Claude Pro on the website?** Those plans are not API keys, and a website should never ask for that login. With a Claude plan you can run the app on your own computer, signed in to [Claude Code](https://claude.com/claude-code):

```sh
SR_MODEL=claude-code/claude-haiku-5-5 python -m uvicorn server:app --port 8073 --no-access-log
```

On Windows PowerShell, run `$env:SR_MODEL="claude-code/claude-haiku-5-5"` first, then the rest of the command. Never do this on a public server.

## How it works

Language models read well, but they can be talked into a number and their reasoning is hard to audit. So in a claim check **the model only reads. Code decides.**

```mermaid
flowchart TD
    D[Documents] -->|AI reads each one separately| R[Typed readings<br/>place, quantity, period, unit]
    H[Headline] -->|AI translates| C[Typed claim<br/>who, what, direction, size]
    R --> V{Digits found in<br/>the document?}
    V -->|no| X[Rejected and flagged]
    V -->|yes| T[Trace<br/>drop repeats, apply corrections]
    T --> K[Exact range of<br/>possible results]
    C --> K
    K --> S[Backed, not proven yet,<br/>or records say otherwise]
    S --> Z[Stress test<br/>remove each source, decide again]
```

**1. Read.** The model sees one document at a time and copies out figures. It does not see the other documents, so a repeated 40% cannot sway it. Code rejects any reading whose digits are not in the document, and code converts the units.

**2. Trace.** Each document is a *measurement*, a *repeat* or *other*. Only measurements become evidence. A correction retires an earlier figure only if the document says so in words. Two originals that simply disagree stay unresolved.

**3. Decide.** A missing meter is treated as a range. Code works out every result the records still allow:

- the claim holds across the whole range: **backed**
- it fails across the whole range: **the records say otherwise**
- it holds in some cases only: **not proven yet**

**4. Explain.** The sentence, threshold and sums are filled in from computed figures. AI supplies only the nouns, such as "water" and "mill", and they must appear in the documents. It does not choose the verdict, though a misread place, period or document type can still change it, which is why every reading is shown with its source.

**5. Stress test.** Code removes each source in turn and decides again. This separates the documents an answer rests on from those that only make it look better supported. It costs nothing extra, because the documents have already been read.

<img src="docs/engine.png" alt="The evidence ledger by place, quantity, period, unit and source, the range test, counting agreement compared with tracing, and the stress test showing that eight of twelve sources make no difference" width="760">

In this example, 6 documents say 40%. Counting them would approve the headline. Removing all seven that only repeat or comment changes nothing, while removing the West correction moves the result from −5% to −20%.

### Worked example

| | East, period 1 | East, period 2 | West, period 1 | West, period 2 |
|---|---|---|---|---|
| Water, litres | 5,000 | 6,000 | 15,000 | ~~10,000~~ 13,000 |
| Cloth, metres | 100 | 200 | not known | not known |

- **East, per metre:** 5,000 ÷ 100 = 50, then 6,000 ÷ 200 = 30. That is **40% less**, and it is where the headline's number came from.
- **East, total:** 5,000 to 6,000. That is **20% more**.
- **Both mills at 08:50:** West could be anything, so the total could have fallen 40% or risen. *Not proven yet.* It falls at all only if West saved more than 1,000 L. It falls by exactly 40% only if West's second reading is 0.6 × its first − 3,000 L.
- **Both mills at 08:56:** 20,000 to 16,000. **20% less**, not 40%.
- **Both mills at 08:59:** 20,000 to 19,000. **5% less.**

### Why the decision is exact

Write a claim as the set *R* of ratios new ÷ old that would make it true. "Cut by 40%" is read at its stated precision, so *R* = [0.595, 0.605]. "Fell" is *R* = [0, 1).

For totals, output and per-unit rates, the ratio is continuous and moves in one direction as each reading changes, and readings vary independently within their limits. The possible ratios therefore form one interval *P* whose ends come from the extreme readings:

- *P* inside *R*: backed
- *P* and *R* do not overlap: the records say otherwise
- anything else: not proven yet

If two originals conflict, every combination is checked and the verdict stands only if all agree. Arithmetic uses fractions, so there is no rounding error. See [`kernel.py`](kernel.py).

This can settle a claim **with records still missing**. In the Parcelwren sample one figure is absent, yet a 25% cut is impossible because emissions fell by 0.92% at most.

### What is new here, and what is not

The parts have prior art, listed in [references](#ideas-we-build-on). Accepting only what holds in every completion of incomplete data is known in databases as *certain answers*. Our contribution is the combination, applied to headlines: isolated reading, tracing repeats and corrections, an exact verdict over missing data, a leave-one-source-out stress test, and the next record to ask for. We do not claim to have invented the underlying theory.

## Benchmarks

Run on 1 January 2027. Accuracy in percent. Full detail is in [BENCHMARKS.md](BENCHMARKS.md).

**Decision code.** It agrees with a separately written brute-force checker on **20,016 of 20,016** random cases.

**QuietShift, our synthetic newsroom test.** Headlines where a small change in wording changes the answer.

| Held-out test, seven unseen industries | Model | Headlines | Accuracy | Unsupported claims approved |
|---|---|---|---|---|
| **SourceRabbit** | Mistral Small | 768 answered of 846 | **98.0** (95% interval 97.0 to 99.0) | **0** |
| Step-by-step reasoning | Claude Haiku 5.5 | 167 | **98.8** | 0 |
| Model writes a program | Claude Haiku 5.5 | 167 | 98.2 | 0 |
| **SourceRabbit** | Claude Haiku 5.5 | 167 | 92.2 live, 91.0 replayed | 0 |

Counting the 78 unanswered headlines as wrong gives 89.0%. They went unanswered because our API allowance ran out.

| Development set, 207 headlines, Mistral Small | Accuracy | Unsupported claims approved |
|---|---|---|
| **SourceRabbit** (tuned on this set) | 99.0 | 0.0 |
| Step-by-step reasoning | 87.4 | 5.4 |
| Model writes a program | 81.2 | 10.0 |
| Direct answer | 55.6 | 23.8 |
| Counting agreeing documents | 42.0 | 56.2 |

**TSVer, an independent published test** of claims against time-series data.

| System | Model | Claims | Accuracy |
|---|---|---|---|
| **Ours** | GLM-5.4 | 280 | **72.86** |
| **Ours** | Mistral Large | 232 answered of 280 | 73.28 (60.71 if unanswered count as wrong) |
| Published best | Gemini 2.5 Pro | 280 | 63.57 |
| Published | Mistral Large | 280 | 62.14 |
| Authors' method, run by us | GLM-5.4 | 115 | 73.04 (ours on the same 115: 77.39) |

### How to read these honestly

- **We lose one comparison.** With Claude Haiku 5.5, plain step-by-step reasoning beat us, 98.8 to 92.2 (p = 0.003). The saved predictions in `bench/results` score 91.0 (p = 0.001), because some documents were read twice. Both figures favour reasoning. Many of our misses came from misreading one unit, server-hours. What SourceRabbit adds there is a trail you can check.
- **The large lead is on data we tuned on**, with a smaller model.
- **On TSVer, most of our gain comes from a newer model.** Against the authors' own method on the same model, the difference is not statistically significant (p = 0.36).
- TSVer claims are too varied for the exact decision code, so that result tests a related pipeline in `bench/tsver.py`, not the app's verdict step.
- We therefore make no state-of-the-art claim.

## Methodology

1. **Answers come from code, not from a model.** Each QuietShift case starts as symbolic facts. `bench/oracle.py`, which shares no code with the app, finds the answer by brute force.
2. **Seven evidence patterns:** complete, missing use, missing output, corrected, in conflict, certified limits, and partial.
3. **A model only writes the prose.** GLM-5.4 turned the facts into documents and headlines. DeepSeek, a different model family, checked that each headline still meant what was intended, before any scoring, and kept 846 of 891.
4. **Separate industries.** Development used textiles, bakeries and greenhouses. Testing used couriers, breweries, hospitals, buses, data centres, farms and laundries.
5. **Frozen before scoring.** Code and data were fixed by hash in [`bench/FROZEN.txt`](bench/FROZEN.txt). Three changes came after the first freeze and before any test score. One later fix, for figures in CSV files, came after scoring and changed no reading in the Claude Haiku sample. Another, which treats "East mill" and "East" as one place when no document lists the sites, was replayed on all 935 saved answers and changed none.
6. **Fair comparisons.** Within each comparison table, rival methods saw the same documents and the same model, except where a table names another model.
7. **Statistics.** Intervals are bootstrapped over whole packets, and paired comparisons use an exact McNemar test.
8. **Measured twice over.** We report accuracy and also how often an unsupported claim was approved, which is the costly mistake in a newsroom.

## Run it yourself

Needs Python 3.12 (also tested on 3.10).

```sh
git clone https://github.com/whyparamvir/SourceRabbit
cd SourceRabbit
python -m pip install -r requirements.txt
python -m uvicorn server:app --port 8073 --no-access-log
```

Open http://127.0.0.1:8073. Samples, research search and paper checks work without a key.

| Variable | Needed for |
|---|---|
| `MISTRAL_API_KEY` | Shared AI for visitors without a key: checking your own documents, and new AI research summaries |
| `FIRECRAWL_API_KEY` | Reading web pages |
| `OPENALEX_API_KEY` | Optional. Gives research search its own daily allowance |

Keep keys in your host's secret store or Windows Credential Manager, never in the repository. To deploy, connect the repository to Render: [`render.yaml`](render.yaml) does the rest.

**Tests**

```sh
python -m unittest -q test_pipeline test_server test_own    # 51 tests
node --test *.test.cjs                             # 29 tests
python smoke.py http://127.0.0.1:8073/             # browser walk-through, needs Playwright and Chrome
python bench/fuzz.py 20000                         # decision code against brute force
python bench/chronology_check.py                   # correction histories from a separate generator
python bench/stats.py                              # recompute intervals and p-values
```

**Where things are**

| File | Job |
|---|---|
| `pipeline.py` | Reading prompts, checks on each reading, corrections, conflicts |
| `kernel.py` | The exact decision. No AI, no network |
| `report.py` | Safe sentence, trail, sums, next record and stress test |
| `research.py` | Papers, retractions and web pages |
| `own.py` | Visitors' own AI keys |
| `llm.py`, `server.py` | Model access, web server, limits and privacy rules |
| `check.html`, `site.js`, `site.css` | The app |
| `index.html`, `engine.js`, `evidence.js` | The editable Riverloom case, also available offline |
| `bench/` | Test data, generator, brute-force checker, rival methods and results |

## Limits

- It compares **one quantity across two periods**. It does not judge causes, forecasts, opinions or claims about people.
- It checks the documents you provide. It cannot tell whether they are genuine.
- A model can misread a document. That is why every reading is shown beside its source.
- Claims about a whole organisation stay unproven until a document, or you, confirm the full list of sites.
- Research is a quick scan of abstracts, not a systematic review. A matched quotation proves the words are real, not that the AI's sentence about them is fair, so both are shown.
- A clean source check means no notice was found. It does not prove a paper is right.
- It reads text and tables. PDF upload is not supported yet.

## Privacy and security

- Projects stay in your browser. The server writes none of your text to disk or logs.
- Checking your own documents sends their text to Mistral, or to the AI company you choose if you use your own key. Links go to Firecrawl. Questions go to OpenAlex or Crossref. Public lookups stay in server memory for up to 30 minutes.
- Text that looks like an email address, password or key is refused before it is sent.
- Documents are treated as data, and the model is told to ignore instructions inside them. Since the model cannot give a verdict, a document cannot simply tell it to approve a claim.
- The site's own keys stay on the server. A visitor's key is never saved ([details](#use-your-own-ai)). The page loads no outside scripts, fonts or trackers.
- Request limits reset when the server restarts. Set a spending cap with your provider before hosting this for the public.

## Credits and references

**Problem.** The Riverloom scenario and its figures come from the HackOrbit 2027 problem 03 brief.

**How it was made.** Our brainstorm, technical decisions and the mistakes we fixed are in [DECISIONS.md](DECISIONS.md).

**AI assistance.** The code, interface, sample documents and tests were made for this project with AI coding assistants (OpenAI Codex, Google Gemini and Anthropic Claude) under the team's direction. GLM-5.4 wrote the synthetic test documents. Mistral Small is the live app's shared reader, and visitors can connect another model with their own key.

### Ideas we build on

None of these are ours.

1. T. Imieliński and W. Lipski Jr. **Incomplete Information in Relational Databases.** *Journal of the ACM* 31(4), 1984. [doi:10.1145/1634.1886](https://doi.org/10.1145/1634.1886). The theory behind answers that hold in every completion.
2. R. Zhou et al. **Evidence Laundering: Deep Research Agents Mistake Correlated Sources for Independent Evidence.** EMNLP 2026. [Paper](https://aclanthology.org/2026.emnlp-main.509/). Repeated reports are not independent evidence.
3. R. Aly and A. Vlachos. **TabVer: Tabular Fact Verification with Natural Logic.** TACL 2024. [Paper](https://aclanthology.org/2024.tacl-1.89/). Symbolic checking of claims against tables.
4. B. Hall, S. Shome and W. Eiers. **VeriFin: A Neurosymbolic Framework for Verifying LLM-Generated Financial Claims.** 2026. [arXiv:2608.10213](https://arxiv.org/abs/2608.10213). Models extract, solvers check.
5. V. Singh et al. **VERGE: Formal Refinement and Guidance Engine for Verifiable LLM Reasoning.** 2026. [arXiv:2601.20055](https://arxiv.org/abs/2601.20055).

### Methods we compare with

6. J. Wei et al. **Chain-of-Thought Prompting Elicits Reasoning in Large Language Models.** 2022. [arXiv:2201.11903](https://arxiv.org/abs/2201.11903). Our "step-by-step reasoning" baseline follows this idea.
7. W. Chen et al. **Program of Thoughts Prompting.** 2022. [arXiv:2211.12588](https://arxiv.org/abs/2211.12588). Our "model writes a program" baseline.
8. L. Gao et al. **PAL: Program-aided Language Models.** 2022. [arXiv:2211.10435](https://arxiv.org/abs/2211.10435).

### Data and services

9. M. Strong and A. Vlachos. **TSVer: A Benchmark for Fact Verification Against Time-Series Evidence.** EMNLP 2025. [Paper](https://aclanthology.org/2025.emnlp-main.1519/), [data](https://github.com/marekstrong/TSVer), CC BY-SA 4.0. Its data, code and our per-claim outputs are not copied here. `bench/tsver.py` calls the authors' pipeline from a separate checkout, and our verdict prompt adapts their label definitions.
10. [OpenAlex](https://openalex.org) and [Crossref](https://www.crossref.org) for papers. Crossref's notices include [Retraction Watch](https://retractionwatch.com) data.
11. [Firecrawl](https://www.firecrawl.dev) for web pages, [Mistral](https://mistral.ai) for reading, [Render](https://render.com) for hosting.
12. [FastAPI](https://fastapi.tiangolo.com), [Pydantic](https://docs.pydantic.dev), [Uvicorn](https://www.uvicorn.org) and [HTTPX](https://www.python-httpx.org) for the server and its tests.
13. **Archivo** by The Archivo Project Authors and **Reenie Beanie** by James Grieshaber, both under the SIL Open Font License. See [FONTS.md](FONTS.md).
14. Demo video: the animation is drawn in code around real captures of the app. The music was composed and synthesised in code for this project, with no samples.

