# Kokoro spike (task 8.1): NO-GO

Desk check, 2026-12-10, against the installed `@huggingface/transformers` 4.3.2 (`packages/voice` devDependency) and
the published packages. No model was downloaded.

## Verdict

No-go. English and Spanish go to Supertonic 3, like every other language. R-TTS-5 and D32 are updated to say so.

## What decides it

1. **The phonemizer is GPL-3.0 in practice.** Kokoro takes phonemes, not text. The only browser phonemizer that the
   Kokoro JS stack uses is `phonemizer` (npm, 1.2.1, `xenova/phonemizer.js`). Its `package.json` and repo say
   Apache-2.0, but `src/espeakng.worker.js` (1.4 MB) is an Emscripten build of eSpeak NG, inlined as a gzipped base64
   blob, and eSpeak NG is GPL-3.0 (`espeak-ng/espeak-ng`, license GPL-3.0). An app that loads it, even as an optional
   peer imported at runtime, bundles and distributes GPL-3.0 code in its own client bundle. That cannot be the default
   voice path of an MIT package whose users ship closed apps.
2. **It does not speak Spanish.** `phonemizer.js`'s `SUPPORTED_LANGUAGES` is `["en"]` only, and `kokoro-js` (1.2.1)
   accepts only voices whose first letter is `a` or `b` (American and British English). The ONNX model card
   (`onnx-community/Kokoro-82M-v1.0-ONNX`) lists `language: en`. Spanish would need a second phonemizer, which does not
   exist for the browser outside eSpeak NG either.
3. **The model itself would run.** `kokoro-js` loads `StyleTextToSpeech2Model` and `AutoTokenizer` from transformers.js
   (it pins `^3.5.1`); transformers 4.3.2 still ships `StyleTextToSpeech2Model`
   (`types/models/style_text_to_speech_2/`). So the blocker is the phonemizer, not the runtime. A non-GPL English
   phonemizer (a G2P model or a lexicon port of `misaki`) would reopen this; none exists as a maintained npm package
   today.

## What replaces it

Supertonic 3 (`Supertone/supertonic-3`, OpenRAIL-M weights; code MIT, upstream `supertone-inc/supertonic` archived)
speaks 31 languages from raw Unicode (no phonemizer): en, ko, ja, ar, bg, cs, da, de, el, es, et, fi, fr, hi, hr, hu,
id, it, lt, lv, nl, pl, pt, ro, ru, sk, sl, sv, tr, uk, vi. One model for all of them, 398,361,202 bytes (duration
predictor 3.7 MB, text encoder 36.4 MB, vector estimator 256.5 MB, vocoder 101.4 MB, `tts.json`, `unicode_indexer.json`)
plus a 0.29 MB voice style per voice. Larger than Kokoro (86 MB), which the read-aloud page says.

## Sources

- `npm view kokoro-js`: 1.2.1, Apache-2.0, dependencies `@huggingface/transformers ^3.5.1`, `phonemizer ^1.2.1`.
- `npm view phonemizer`: 1.2.1, Apache-2.0, repo `github.com/xenova/phonemizer.js`.
- `github.com/xenova/phonemizer.js/blob/main/src/espeakng.worker.js` (Emscripten eSpeak NG), `src/phonemizer.js`
  (`SUPPORTED_LANGUAGES = ["en"]`).
- `github.com/espeak-ng/espeak-ng`: GPL-3.0.
- `github.com/hexgrad/kokoro/blob/main/kokoro.js/src/kokoro.js`: `StyleTextToSpeech2Model`, voices `a*` / `b*` only.
- `huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX` model card: `language: en`, `library_name: transformers.js`.
- `node_modules/@huggingface/transformers/package.json`: 4.3.2; `types/models/style_text_to_speech_2/`.
- `huggingface.co/api/models/Supertone/supertonic-3`: license `openrail`, 31 languages; `tree/main/onnx` for sizes.
- `github.com/supertone-inc/supertonic`: archived, MIT.
