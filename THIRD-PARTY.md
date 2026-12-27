# Open-source work used in Offcut

Licence texts are in `app/licenses/`.

| Work | Used for | Licence |
| --- | --- | --- |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | Reading and writing video files | MPL-2.0 |
| [@mediabunny/aac-encoder](https://github.com/Vanilagy/mediabunny) | AAC sound where the browser has no encoder. Contains FFmpeg's AAC encoder | MPL-2.0, FFmpeg LGPL-2.1 |
| [gl-transitions](https://github.com/gl-transitions/gl-transitions) | Transition shaders, by their individual authors | MIT |
| [Transformers.js](https://github.com/huggingface/transformers.js) | Running the speech model | Apache-2.0 |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | Running the speech model | MIT |
| [Whisper base](https://huggingface.co/openai/whisper-base), [ONNX build](https://huggingface.co/onnx-community/whisper-base_timestamped) | Speech to text | Apache-2.0 (code MIT) |
| [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) and its selfie segmenter | Cutting people out of the background | Apache-2.0 |
| [DeepFilterNet3](https://github.com/Rikorose/DeepFilterNet), using the WebAssembly build from [@workadventure/noise-suppression](https://github.com/workadventure/noise-suppression) | AI voice cleaner | MIT or Apache-2.0, build MIT |
| [Supertonic 2](https://huggingface.co/Supertone/supertonic-2) by Supertone, from the [ONNX files](https://huggingface.co/onnx-community/Supertonic-TTS-2-ONNX), weights stored in 8 bits | AI voices | Open RAIL-M. Its use rules (section "Use Restrictions") apply to anyone who uses the voices, for example no pretending to be someone else and no unmarked harmful fakes. Text in `app/licenses/supertonic-OpenRAIL-M.txt` |
| [Lucide](https://github.com/lucide-icons/lucide) | Icons | ISC |
| [Alvana Audio](https://github.com/seyedpouramir/alvana-audio) | The 36 songs, by HoliznaCC0, and part of the sound effects, by Kenney, rubberduck, artisticdude and others. Shortened and re-encoded | CC0 1.0 |
| [SFX Kit](https://github.com/wyzowl/sfx-kit) by Wyzowl | The rest of the recorded sound effects. Re-encoded | CC0 1.0 |

The only change to the libraries is one import path in `app/lib/aac-encoder.min.mjs`, so that it loads the local Mediabunny file.
