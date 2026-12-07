# Step E: gap sources

Report-only, short. EPA backbone + AI web search already handles
most of what the catalog needs; Step E only looks for sources that
plug the remaining gaps (hybrid system hp, pre-TCL weight, non-TCL
trims like Boss 302 / STI / Shelby). Three candidates below.

## Wikidata

- **Access.** Public SPARQL endpoint at query.wikidata.org. Vehicle
  model items (e.g. `Q546657` Peugeot 304, `Q913796` Honda S2000)
  carry some P2240 (horsepower) and P2054 (mass) statements.
- **Coverage.** Mixed. Flagship and historical models are populated;
  US-market mainstream trims (Civic Si, WRX STI, F-150 Raptor) are
  not reliably trim-split in P2240 - the model page usually lists
  one value or none. A trim-level SPARQL probe against the truth
  set would tell us the hit rate; not run yet.
- **License.** Data released under CC0; no attribution required.
- **Verdict.** Worth probing for the 14 remaining miss rows but not
  a primary source - trim granularity is the blocker.

## GitHub `abhionlyone/us-car-models-data`

- **Access.** Static CSV in a public repo, roughly 15,000 rows, years
  1992-2026 (per repo description). One row per year/make/model/body.
- **Coverage.** Model-level, no trim column in the free dataset. No
  horsepower or weight. Useful as a name-crosswalk aid, not as a
  spec source. Would not have resolved any of the 14 misses.
- **License.** Repo-stated; check LICENSE before redistribution.
- **Verdict.** Not relevant to the HP gap.

## OpenSpec (openspec.visor.vin)

- **Access.** Open database, structured files one per
  year/make/model combination. No API; files only.
- **Coverage.** Pre-1.0; "intentionally narrow, not complete across
  all makes, models, or years. Starts with narrow, high-quality
  US-market coverage and expands over time." Scope at this point
  would not plug the truth miss rows on its own.
- **License.** ODbL 1.0 (database), DbCL 1.0 (contents). Attribution
  and share-alike required.
- **Verdict.** Interesting long-term but too narrow today. Visor
  also offers hosted commercial APIs built on top; already in our
  spec as Provider C (Spike 3).

## Conclusion

EPA + AI (current pipeline) covers ~95% of the HP target at a cost
of ~$0.0003 per truth row (Step D measured). The remaining 14 miss
rows split into three structural gaps (see fix_123_report.md):
same-trim-same-displ ambiguity (rows 21, 40, 41), EPA rated vs
advertised data findings (7 rows), hybrid system vs engine (1 row),
and backbone-TCL carline mismatch (row 35). Only the hybrid row
and the carline mismatch are sourcing gaps; the rest are
disambiguation gaps that no third source would resolve without
trim-level data.

For the sourcing gaps specifically: AI handled row 35 (base WRX)
within 2%, but only because step_c picked the base WRX backbone
row for a base WRX truth target; it missed row 36 (STI) with a
wrong-trim hint and row 60 (Prius) by returning engine-only hp
instead of hybrid system hp. No new source would plug these
without trim-level HP (Wikidata, OpenSpec and the GitHub dataset
do not provide it). No new source earns its place in v0.2b;
revisit Wikidata if the truth set expands beyond 77 rows and a
trim-level SPARQL probe on 2000+ year rows shows coverage.
