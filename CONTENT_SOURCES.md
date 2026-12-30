# English4u practice material

The starter library contains 288 shadowing sentences across 12 topics and three difficulty levels. It includes 151 Tatoeba sentences and 137 original lesson sentences. All 36 free-speaking prompts and 36 interview prompts are original. The difficulty labels follow A2, B1 and B2 spoken communication goals approximately.

## Tatoeba

The imported English sentences were selected from the [official English CC0 export](https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences_CC0.tsv.bz2). The exact text and contributor names were cross-checked against the [English detailed export](https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences_detailed.tsv.bz2). Selection favoured natural conversational examples, original entries and positive reviews where the [Tatoeba exports](https://tatoeba.org/en/downloads) supplied that information. The individual records include their source IDs, source URLs, contributor handles and license. The app displays those credits with the corresponding report entries.

The source text is unchanged and licensed under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). English4u adds topic, difficulty, practical communication tags and length metadata. The project includes no corpus recordings. The app bundles generated Kokoro narration and can also use voices installed on the Android device.

To prepare a future selection, give `scripts/prepare_corpus.py` the compressed official CC0 and detailed English exports plus a tab-separated file with the selected sentence ID, topic ID, difficulty and intent tag. The script verifies the selected text and contributor and prints JSON. Downloads are independent of the APK build.

## Curriculum references

- The [NGSL-Spoken project](https://www.newgeneralservicelist.com/ngsl-spoken) informed the emphasis on common spoken words in reusable phrases. The underlying vocabulary list is not bundled.
- [VOA Learning English](https://learningenglish.voanews.com/) and [American English Everyday Conversations](https://americanenglish.state.gov/resources/everyday-conversations-learning-american-english) informed the range of everyday scenarios. No source text or audio from these resources is bundled.
- The [Council of Europe CEFR framework](https://www.coe.int/en/web/common-european-framework-reference-languages) informed how the situations progress from familiar requests to explanations and trade-offs.
- The [shadowing study](https://www.tandfonline.com/doi/full/10.1080/29984475.2025.2546827) informed the addition of guided repetition and speaking alongside a reference. Independent prompts provide practice generating original answers.

Phase 2 adds 31 original examples in connected conversation sequences, stored separately in `src/data/connected.json`. The original Phase 1 corpus and prompts remain intact. Optional custom lessons are generated for a single session and do not change the packaged dataset.

The connected sequences apply research on [repeating oral tasks](https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/abs/task-repetition-and-second-language-speech-processing/0EA95A4C7D9E90CD2AB30043F84A4635). Learners can practise clarification, preferences and giving reasons in multiple settings.

The premium session update adds 72 original examples across the existing 12 topics, informed by practical spoken-English domains described by [Cambridge English](https://www.cambridgeenglish.org/learning-english/activities-for-learners/), [British Council LearnEnglish](https://learnenglish.britishcouncil.org/free-resources/speaking) and the [Spoken BNC2014 project](https://www.lancaster.ac.uk/bnc2014/). The app carries forward all existing source attributions and bundles Kokoro-generated American and British readings. See `public/licenses/English4u-narration.txt` for voice provenance.

### Fluency Journey

The 100 anchors come from the course brief. The other 900 practice sentences and
all independent speaking prompts were authored for English4u. No corpus lines,
scripts or interview transcripts were imported into Journey. The
[ICE India overview](https://www.ice-corpora.uzh.ch/en/joinice/Teams/iceind.html)
and [Lange’s account of spoken Indian English](https://www.benjamins.com/catalog/veaw.g45)
inform the attention to register and regional variation. The Council of Europe’s
[CEFR Companion Volume](https://rm.coe.int/common-european-frameworkof-reference-for-languages-learning-teaching/16809ea0d4)
guides the B1–B2 speaking aims. These are practice targets, not certified levels.
Listening and repetition are followed by an optional task in the learner’s own words.

### Daily Practice

Daily Practice adds 313 original examples and reuses selected Fluency Journey lines across its 12 topics. The catalog checks verify at least 100 distinct selectable intermediate sentences per topic. The Android build checks the 1,777 narration entries in each bundled accent.
