# Attributions

## Code

Apache License 2.0 — see `LICENSE`.

## Vocabulary content

- **Word selection**: hand-picked high-frequency German B1 core vocabulary,
  informed by the Goethe-Institut's published B1 word list (Wortliste) themes
  and general German frequency data. Individual words are not subject to
  copyright; the selection is original curation.
- **German forms** (articles, plurals, conjugation paradigms): standard German
  grammar, hand-curated and hand-QA'd; the ingest QA gate enforces completeness.
- **English translations**: cross-checked against open dictionaries, notably
  [Wiktionary](https://www.wiktionary.org/) (extracts available via
  [kaikki.org](https://kaikki.org/), **CC BY-SA 3.0/4.0**). Short glosses are
  factual equivalents; where Wiktionary data informed a translation, the
  CC BY-SA attribution of that data applies to the translation text.

## Scaled ingest (CEFR-ordered deck)

- **Headword selection and CEFR levels**: [ph98/german-cefr-wordlist](https://github.com/ph98/german-cefr-wordlist),
  **MIT License** (retrieved 2027-01-01); includes data from
  [FrequencyWords](https://github.com/hermitdave/FrequencyWords). Levels are
  frequency-anchored estimates, not official CEFR assignments.
- **German morphology** (articles, plurals, conjugation paradigms) and
  **English translations**: [kaikki.org dewiktionary extract](https://kaikki.org/dewiktionary/rawdata.html),
  file `raw-wiktextract-data.jsonl.gz`, retrieved 2027-01-01, derived from
  the German Wiktionary and extracted with
  [wiktextract](https://github.com/tatuylonen/wiktextract). Wiktionary content
  is **CC BY-SA 3.0/4.0** (https://creativecommons.org/licenses/by-sa/3.0/);
  the extract data inherits that license, so cards derived from it are
  shared under the same terms.
- The QA gate still enforces 100% article+plural for nouns and complete
  paradigms for verbs; headwords the dump cannot satisfy are skipped and
  reported, never filled in by hand.