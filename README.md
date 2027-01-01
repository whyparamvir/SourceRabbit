# SourceRabbit

Check it before you share it. SourceRabbit does three jobs:

- **Check a claim** against the documents behind it. See whether they support it, where its number really came from, the strongest sentence you can use now, and which record to ask for next.
- **Check a source.** Paste a link or DOI to see the author, date, what it cites, and any retraction or correction on record. It reports facts and gives no credibility score.
- **Research a question.** Find published papers and an optional AI summary in which every point carries a quotation that code has matched word for word with the abstract.

Work is kept in projects. Each has one source library, grouped by what every source turned out to be, and a history of checks. Projects live in the visitor's browser. There are no accounts.

Built for HackOrbit PS03, *Five sources, one claim*. All sample companies are fictional.

## The idea

Language models are good readers and inconsistent judges whose reasoning is hard to audit. So the model only reads, and it never gives a verdict.

1. **Read.** Each document is read separately into typed readings: place, quantity, period, unit, exact or a limit. A reading is rejected unless its digits appear in the document. Code converts units.
2. **Trace.** Only original measurements count. Ten articles repeating one pilot add nothing. A correction retires a figure only if the document says so in words, however many copies cite the old one. Two originals that disagree stay open.
3. **Decide.** Code computes every outcome the evidence still allows. A missing meter is not "unknown, give up". It is a range. If the headline is true across the whole range it is supported, if it is false across the whole range it is contradicted, and otherwise it is not proven yet.
4. **Explain.** The result includes two invented worlds that fit every record but disagree about the headline, the readings that would settle it, and a sentence built only from computed figures.

Step 3 can settle headlines even when records are missing. In the Parcelwren sample one route's figure is absent, yet a 25% cut is impossible because emissions could have fallen by 0.92% at most.

### Why step 3 is exact

A claim allows a set R of ratios new/old, and R is an interval. For totals, output and per-unit rates the ratio is continuous and monotone in each reading, and readings vary independently within their limits. So the possible ratios form an interval whose ends are at corner values. Containment in R, or no overlap with R, is therefore necessary and sufficient. Conflicting originals are handled by checking each combination. `bench/fuzz.py` compares this with a separately written brute-force oracle. The idea of answers that hold in every completion is known from databases as *certain answers*. We apply it to headline checking and do not claim to have invented it.

## Run it

```sh
python -m pip install -r requirements.txt
python -m uvicorn server:app --port 8073 --no-access-log
```

The samples, research search and paper checks work with no key. Reading web pages needs `FIRECRAWL_API_KEY`. Checking your own documents needs `MISTRAL_API_KEY` in the host's secret store, or the project's Windows Credential Manager entry. `python bundle.py` writes an offline copy of the editable Riverloom case to `dist/`.

## Check our numbers

```sh
node --test engine.test.cjs evidence.test.cjs acceptance.test.cjs challenge.test.cjs chronology.test.cjs
python -m unittest -q test_pipeline test_server
python smoke.py http://127.0.0.1:8073/  # browser walk-through, needs Playwright and Chrome
python bench/fuzz.py 20000            # kernel against brute force
python bench/chronology_check.py      # correction histories from a separate generator
python bench/run.py test ours,direct,cot,pot,vote mistral-small-2603
python bench/stats.py
```

See [BENCHMARKS.md](BENCHMARKS.md) for results, method and limits. `bench/FROZEN.txt` records when code and data were fixed.

## Limits

- It compares one resource or output across two periods. It does not judge causes, forecasts, opinions or claims about people.
- It checks the documents you give it. It does not know whether they are genuine, and a claim check does not search the web.
- Research is a quick scan of closely matching abstracts, not a systematic review. Matching a quotation shows it is real. It does not prove the AI's sentence about it is fair, so both are shown together.
- Source checks find recorded notices only. A clean record does not prove a paper is right.
- A model can still misread a document. Every reading is shown with its source so you can check it.
- Claims about a whole organisation stay unproven unless a document lists all of its sites.

## Privacy

Text you paste into a claim check is sent to Mistral to be read. Links go to Firecrawl, and questions go to OpenAlex or Crossref. Public lookups stay in server memory for up to 30 minutes. The app writes none of this to disk or logs. Text that looks like an email address, password or key is refused first. Keys stay on the server. Before hosting this publicly, add durable quotas and a provider spending cap, because the built-in limit resets on restart.

## Credits and prior work

The code, interface, sample documents and QuietShift data were made for this project with AI coding assistants (OpenAI Codex, Google Gemini and Anthropic Claude) under the team's direction. GLM-5.4 wrote the synthetic test documents. The Riverloom scenario and its figures come from the HackOrbit PS03 brief.

Ideas we build on, none of which we claim as ours:

- **Certain answers**: accepting only what holds in every completion of incomplete data, a long-standing idea in database theory.
- **Models that extract, solvers that check**: [VeriFin](https://arxiv.org/abs/2608.10213) and [VERGE](https://arxiv.org/abs/2601.20055).
- **Symbolic checking of claims against tables**: [TabVer](https://aclanthology.org/2024.tacl-1.89/).
- **Repeated reports are not independent evidence**: [Evidence Laundering](https://aclanthology.org/2026.emnlp-main.509/).

Paper data comes from [OpenAlex](https://openalex.org) and [Crossref](https://www.crossref.org), whose retraction notices include Retraction Watch data. Web pages are read through [Firecrawl](https://www.firecrawl.dev).

TSVer is by Marek Strong and Andreas Vlachos ([paper](https://aclanthology.org/2025.emnlp-main.1519/), [data](https://github.com/marekstrong/TSVer), CC BY-SA 4.0). Its data, baseline code and our per-claim outputs are not included here. `bench/tsver.py` calls the authors' pipeline from a separate checkout for the control run, and our verdict prompt adapts their label definitions.
