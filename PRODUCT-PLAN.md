# SourceRabbit | Product and launch plan

Help a person check something they read, find the original evidence and leave with a sentence they can defend. A working public website is a release requirement. This document proposes the build. No live service exists yet.

## Final delivery decision

Ship one responsive web application at one public HTTPS URL, without sign-in. Include a self-contained downloadable HTML demo and a copyable, printable evidence report. Both builds share one browser-side verification module. Bundle fictional data, approved example extractions, styles and scripts in the offline build. No remote dependencies. Label replay, live analysis and user-modified scenarios distinctly.

PS03 is the release gate. Demonstrate real AI interpretation of an unseen public headline and extraction of source excerpts through a stateless server adapter with user approval. Validate spans, scope and numerical fields. Never imply that running the offline calculations invokes a live model. If the hosted provider fails, allow structured edits and show which interpretation was used. Keep hosted processing separate from the local-only path.

Acceptance test: a judge opens the link on mobile without an account, navigates all three editions, edits West P2 from 13,000 to 14,000 and sees total use become unchanged (20,000 to 20,000). Restoring the original returns 5% less. The report includes edition, original or modified status, sentence, sources, formulas, missing evidence and correction history. Repeat without providers and from the downloaded copy with networking disabled. Ensure keyboard navigation, screen-reader labels and textual verdicts. Use an unseen wording test with AI enabled separately. No third-party analytics or unapproved data transmission.

Defer extension, native app and MCP. Leave evidence inputs and result objects independent of the UI so a future read-only MCP adapter can expose the same checks to compatible AI clients. Broader discovery and review are a separate roadmap after the core gates pass. No production service commitment until host, quotas and budget are verified.

## One workspace for four questions

Start with one field for a question, headline, DOI or public URL. Offer paste, sample case and suggested tasks. Show which sources are in use. The first screen gives a plain answer, its strongest reason, a source link and what remains unknown. Expand evidence for details. Keep draft questions on the device until an explicit action.

| User intent | First useful result | Deeper inspection |
|---|---|---|
| Find sources | Original studies and records first, with a reason for inclusion | Search terms, dates, duplicates, access status and citations |
| Check a source | Who published it, what it measured and whether it was updated | Excerpts, identifier, date, original vs repeat, correction or retraction evidence, unknowns |
| Check a claim | Supported, contradicted, insufficient evidence or conflicting records, with a defensible rewrite | Scope, time, quantities, units, dependencies, formulas and the missing observation |
| Review literature | A plain-language synthesis of selected studies | Methods, population, outcome, limitations, agreement, conflicts, gaps and links to supporting passages |

A genuine document can still be irrelevant to a claim. Avoid universal trust percentages. Use “based on these sources” and separate discovery candidates from selected evidence. No sources found is not evidence that a claim is false. Expose ambiguous meanings and let users correct them. Avoid blanket claims of independent replication when several papers use the same underlying data.

## Two separate collections

**Riverloom demo.** Use labelled fictional reconstructions of the PDF records. Disable live discovery inside this collection. Filter by availability before extraction, including cache lookups. Keep the two 30-day periods, both sites and the explicit correction. Reproduce the following on every release.

- 08:50. Five stories trace to one pilot. East intensity fell from 50 to 30 L/m while volume rose from 5,000 to 6,000 L. Combined volume is unknown. A fall requires West to save over 1,000 L. An exact 40% cut requires West P2 = 0.6 × West P1 − 3,000 L. Distinguish exact from at least.
- 08:56. West 15,000 to 10,000 L yields combined 20,000 to 16,000 L, down 20%.
- 08:59. An explicit correction replaces West P2 with 13,000 L. The total is now 19,000 L, down 5%. Highlight the correction and preserve prior editions. University confirmation supports East output alone. Company intensity stays unknown.
- Let a judge replace “East per metre” with “Riverloom overall.” Mark changed text unverified until rechecked. Highlight scope and denominator changes. Clicking a number opens its formula and evidence. Test altered readings, missing references, stale citations and an unseen emissions-per-parcel example.

**Public research.** Example question: Does a four-day week improve productivity? Preview public search terms. Search scholarly metadata via [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) and optionally [Firecrawl](https://docs.firecrawl.dev/features/search) for public web sources. Inspect identifiers, match authors and titles, check known updates and follow attribution to original measurements. Mark inaccessible, abstract-only, unverified and superseded records explicitly. Never infer independence from different URLs. Add 3–5 selected sources to a collection. Distinguish output per hour from total output, hours worked, study duration and study design. Do not combine incompatible measures or infer causation from a survey. Show search scope, access date, selection rationale and unresolved disagreements. Export a reviewed copy with citations. Call this a rapid evidence review, not a systematic review. Later add OpenAlex, specialist databases, PDF tables, citation exports and saved alerts.

## Delivery sequence

1. **Prove the PS03 calculation path, then deploy a skeleton early.** Single responsive React frontend served alongside a Python FastAPI backend on one stable HTTPS origin. Confirm access in a separate browser with the development machine disconnected. No public admin routes or credential input. Choose a host with an approved budget. An always-on Render web service is a candidate. Free services sleep after inactivity. No automatic purchases.
2. **Prove PS03.** Use one available inference adapter for public fixture extraction, validate exact excerpts, then compute in deterministic code. Render checked sentences and correction history. Ship a browser-side fictional sample with arithmetic and clearly marked precomputed extractions. It must remain usable without any paid API when the website is reachable.
3. **Open the workflow to public material.** Accept unseen public claims and pasted public sources. Then connect one discovery provider, source inspection and a cited comparison of selected studies. If the deadline tightens, cut extra connectors, accounts and graph visualizations before dropping the live link, correction demo or evidence checks.
4. **Measure and release.** Compare against the same model with deduplicated sources and a calculator. Run known-correct extraction fixtures separately. Measure arithmetic, scope, citations, stale evidence, unsupported rewrites, latency and requests. Test mobile, desktop, incognito, provider timeouts, missing credentials, quota rejection, deletion and simultaneous sessions. Rehearse on the actual site. Record a labelled backup walkthrough.

## Privacy and operation

- No personal documents in the public demo. Local mode must make zero outbound content requests. Keep private drafts on the device. Public search or inference requires an explicit preview of the sanitized content and named recipient. Never forward a whole document automatically. Disable analytics and body logging. Reject sensitive inputs before transmission, with manual review of the preview. Avoid user text in URLs. Use no shared private cache. Clear session data on reset.
- Store provider credentials in the hosting service's server-side secret settings, never in the browser, repository, build arguments or URL. Use separate restricted deployment keys when possible. Confirm provider terms permit public demos. Use dummy secrets in tests. No automatic forwarding to another model. A local Windows credential does not configure a remote service.
- Treat fetched pages as untrusted. Restrict retrieval to public web addresses, limit size and redirects, isolate document text from tool instructions, validate output citations and escape rendered text. Limit requests per visitor and globally, cap provider spend, bound retries and turn off paid routes on exhaustion. Never expose a general API relay.
- Test synthetic markers for disclosure to external services, client bundles, unrelated sessions, error reports, logs and exports. Review files and run a redacted secret scan before pushing. Fail release on any leak. Delete synthetic sessions and verify cleanup.
- Health endpoint reports only availability. Monitor HTTP health without paid model calls. Test with one budgeted public query before demo. Show degraded status, preserve manual verification and the fixture, and never present cached output as a live inference. Keep hosting active through judging, check credits and rotate or remove keys when sponsorship ends. Hosting availability, model access and credits are separate dependencies.

Hosting references: [service](https://render.com/docs/web-services), [free-service limits](https://render.com/docs/free), [secrets](https://render.com/docs/configure-environment-variables).

