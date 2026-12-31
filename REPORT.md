# Shared breaks and the cost of reversing a transition

## Decision and scope

The [ArcGIS classification guide](https://pro.arcgis.com/en/pro-app/3.0/help/mapping/layer-properties/data-classification-methods.htm) discusses why data-specific natural breaks can make comparisons difficult. [PySAL Pooled](https://pysal.org/mapclassify/generated/mapclassify.Pooled.html) already supports a common scheme. Here the added constraints keep every colour represented in each panel. A separate counterfactual for each pair tests how much the fit must deteriorate before its transition changes. Use this as a sensitivity check. The minimum is an editorial choice, and the margin has no probability interpretation. Demand from map editors is a hypothesis. No reader study or field trial was conducted.

Historical example from the [US Census Bureau](https://www.census.gov/data/tables/time-series/dec/density-data-text.html), resident population density per square mile for the 50 states in the 2010 and 2020 censuses. The national aggregate, DC and Puerto Rico are excluded. The original values have one decimal place. The optional command below checks the two source columns against the offline data. It expects the current HTML table layout.

```sh
curl -fsSL https://www.census.gov/data/tables/time-series/dec/density-data-text.html | python3 -B census.py /dev/stdin
```

With five classes and at least four states per year per class, the upper cuts are 77.1, 174.8, 290.6 and 636.1. MI and GA cross. For GA the alternative moves the first two cuts to 71.7 and 153.9, increasing SSE by about 0.07027%. Removing the minimum gives 115.9, 290.6, 594.8 and 901.2. Only MD crosses under that solution. Changing the minimum changes the question.

## Algorithm

The CLI and static ES modules use the same pure solver. Sort the D distinct values from N pairs. A legal class is a nonempty interval of ranks [i,j) with enough observations in each column. A pooled class with count w, sum S and sum of squares Q contributes Q − S²/w. Integer prefixes stay below 3.21 × 10¹⁴ in absolute value. Products involving S² use BigInt. Multiplying every cost by lcm(1,…,2N) keeps comparisons exact. Fractions are reduced for output. CSV and display convert to floating point after exact subtraction.

F(t,j) is the minimum score of t classes ending just before rank j. Start with F(0,0)=0 and minimize F(t−1,i)+cost(i,j) over legal last classes. An unreachable final state certifies infeasibility. Ties keep the smallest last start, recursively. G(t,i) solves suffixes analogously. The relaxed baseline only requires a nonempty pooled interval.

- To separate ranks l ≤ h, some boundary j must satisfy l < j ≤ h. For each j, minimize F(t,j)+G(k−t,j) over class counts t. Scan the appropriate boundaries for the pair.
- To join them, one class [i,j) must contain both. Evaluate F(t,i)+cost(i,j)+G(k−1−t,j) for every interval and left class count. The cheapest interval covering [l,h] is the minimum of the exact interval [l,h+1), the answer for [l−1,h], and the answer for [l,h+1], ignoring out-of-range options. Every strict extension appears in at least one neighbouring answer. Fill in ascending l and descending h.

Every feasible reversing legend has one of these decompositions. Conversely, joining the stored prefix, boundary or interval and suffix produces a feasible reversing legend. Parent pointers recover actual cuts. After sorting, the arithmetic work is O(kD² + ND), with O(D² + kD) working storage plus output. Integer operations depend on bit length. This table trades memory for avoiding a full solve per pair. The public limit is 160 pairs.

## Measurements

One Linux x86-64 cloud run, AMD EPYC 9V74, Node 24.22.3. Single JS thread, no warm-up. The [benchmark](evidence/benchmark.json) uses xorshift32 seed 0x51f72026, 70 jobs each for uniform, skew, clustered, outlier, rounded and drift inputs. Each has 48–80 pairs, 2–8 classes and minimum 1–4. These are generated inputs. Each method gets the same data and one attempt per job with a 3 s ceiling. Width and nearest-rank quantiles share sorting and timing. Neither repairs collapsed or underfilled bins. The pooled DP ignores coverage and serves as a lower bound. Only valid pairs enter each comparison.

| Method | Valid / 420 | Strict SSE wins by constrained solver | Ties | Median SSE reduction |
|---|---:|---:|---:|---:|
| Equal width | 232 | 178 | 54 | 5.26% |
| Pooled quantiles | 368 | 354 | 14 | 24.54% |
| Relaxed pooled minimum SSE | 281 | 0 | 281 | 0% |
| Constrained solver | 416 | — | — | — |

Four jobs are infeasible. Across the 416 feasible jobs, coverage raised SSE in 135. Median increase was zero, but total SSE rose **673%** relative to the relaxed optimum, heavily influenced by outliers. Fixed counts can be expensive. Prefer relaxed pooling if empty panel classes are acceptable. Of 26,772 pairs, 20,848 could reverse and 12 could reverse for free. Replay indices 41 (costly minimum), 300 (infeasible) and 313 (free reversal) with `node benchmark.mjs --case 41 | node cli.mjs -`, substituting the index.

Median solver time was 2.01 ms including alternatives, versus 1.31 ms for the pooled optimum and 0.027 ms for both heuristics together. The three 160-pair, eight-class stress jobs took 61.66, 0.49 and 43.21 ms for distinct values, heavy ties and reversed order. Peak process RSS including checks was 187,308 KiB against a 384 MiB ceiling. Timings vary with scheduling. The comparisons measure fit to this objective, not map legibility.

## Verification and rights

- 13 Node tests cover the case study, metamorphic checks, boundaries, bad encodings, CLI and damaged plans. The Python Fraction oracle enumerates possible cut sets for 727 inputs (seed 193058), checks 2,483 witnesses and 3,014 fixed rows, and challenges the verifier with 18 corruptions. All were rejected. The verifier recomputes the solver, so independent enumeration matters.
- A second sweep covers all 15,504 multisets of five ordered pairs from {−3,−1,0,4} at four (k,m) settings. Pairwise squared differences in ticks of 1/2520 give exact reference scores. All 62,016 comparisons agreed, including 296 free reversals. This evidence covers finite domains. Full size tests check feasibility, scores and reversal flags.
- Browser checks stage the seven site files at /legendshift/. They exercise keyboard selection, alternative effects, invalid imports, CSV parity, JSON round trips, mobile layouts, refresh, network and console errors. Chromium at widths 320, 390, 768 and 1366 passed 12 axe scans for WCAG 2.0/2.1 A and AA tags. Two inconclusive dialog contrasts per width were checked separately using computed colours and hit testing. This is partial automated coverage. No physical phone, screen reader or other browser was tested.
- The application and CLI have no third-party runtime dependencies. Original schematic tiles and code use the MIT license. The Census example contains federal numerical facts only. QA tools are external and excluded from archives. Playwright uses Apache-2.0, greenlet MIT and PSF terms, pyee MIT, typing_extensions PSF-2.0 and axe-core MPL-2.0. See runtime.lock, requirements.txt, qa/wheels.sha256 and qa/package-lock.json.

After the offline README checks, optional browser QA requires Chromium on PATH as chromium, Python 3.12 and Node 24.

```sh
python3 -m venv ../qa-env
../qa-env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts --no-fund --no-audit
../qa-env/bin/python -B browser.py ../shots --axe qa/node_modules/axe-core/axe.min.js
```

To check the packaged build, extract LegendShift.zip into a fresh directory, enter legendshift and repeat the README commands with fresh output paths. Compare the two deterministic archives and the CLI outputs against the originals. Timing fields and RSS may differ between runs.
