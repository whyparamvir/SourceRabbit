# How SourceRabbit was made, and why

Built on 1 January 2027 for HackOrbit problem 03, "Five sources, one claim". The git history shows when each part landed.

## Brainstorm

The question that shaped everything: at 08:50, with West's log missing, what can an editor honestly print? We noticed that two different West logs, both possible, make the same headline true and false. So the tool has to reason over what the records still allow, not over how many articles agree.

| Idea | Why we dropped or kept it |
|---|---|
| Ask a large model for a verdict | Persuasive, hard to audit, and five repeated stories can sway it |
| Count sources that agree | This is the mistake in the brief. It approved 56% of unsupported headlines in our development test |
| Give every source a trust score | Hides the reason behind a number nobody can check |
| Graph of who cites whom | Useful, but a graph alone does not say what to print |
| **AI reads, code decides over every possible missing value** | Kept |

## Decisions we can defend

| Decision | Reason | What we gave up |
|---|---|---|
| Read each document alone | A repeated 40% cannot influence how another document is read | One model call per document |
| Reject a figure whose digits are not in the document | Stops invented numbers before they reach the sums | It cannot catch a real number put in the wrong place, so readings are shown for checking |
| Treat a missing reading as a range | Gives an honest "not proven yet", and can still rule a claim out | Some true claims stay open |
| A correction counts only if a document says so in words | Neither recency nor citations settle a dispute | Two originals that merely disagree stay unresolved |
| Fixed sentence pattern | Every printed number is computed | Plainer prose |
| Remove each source and decide again | Shows which documents the answer rests on | None worth noting. It reuses the saved readings |
| Exact fractions | No rounding at a threshold | None we noticed |

## Mistakes we found and fixed

1. **Diesel could support a claim about water.** Both are in litres, and we compared only units. Readings about another resource are now set aside with a note, when both sides name their resource.
2. **Table cells could join into a new number.** `East,100,200` also allowed 100,200. Rows of numbers are now read cell by cell.
3. **A partial list of sites sounded complete.** The suggested sentence now says "the 2 mills in these records".
4. **Our oracle was wrong before our engine was.** The brute-force checker missed values near zero. After that fix all 20,016 cases agreed, with the engine unchanged.

After fixes 1 to 3 we replayed all 935 saved benchmark answers. None changed.

## Questions we expect

**Why not let a strong model decide?** With Claude Haiku 5.5, step-by-step reasoning scored higher than we did, 98.8% against 92.2%. We say so in the README. What we add is a trail an editor can check, and no unsupported headline approved in our held-out tests.

**Can matching percentages be a coincidence?** Yes. Counting mentions is shown only as the naive method we argue against. The verdict never uses it.

**What does the university letter prove?** Cloth output at East. The tool quotes it and says it did not examine water.
