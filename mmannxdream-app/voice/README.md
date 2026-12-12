# mxvoice: free voice-over for MmannXdream

Kokoro-82M voices (Apache-2.0, commercial use allowed) through kokoro-onnx (MIT). 54 voices: English US/UK, Hindi, Spanish, French, Italian, Portuguese, Japanese, Mandarin. Runs offline on your computer.

## Install (Mac or Linux, Python 3.10+)
    bash mmannxdream-app/voice/install.sh      # installs the `mxvoice` command and downloads the model (~120 MB)

## Use
    mxvoice voices --lang hi                                   # list voices
    mxvoice say "Good night, little star" -v bf_emma -o line.wav
    mxvoice script video.json -o voice.wav --cast Bunny=af_sky,Moon=bf_emma
    mxvoice dub video.mp4 video.json -o voiced.mp4 --music 0.35   # voice a finished video
    mxvoice serve                                              # HD voices inside the MmannXdream app

`video.json` is the app's script (segments with `start_sec`, `end_sec`, `narration`, `speaker`).
Without `--cast`, each character gets a fitting voice automatically (Bunny, Moon, Star, narrator…).

The voice server listens only on 127.0.0.1:8787. In the app: Make the videos → Voice → Auto or pick a voice.
