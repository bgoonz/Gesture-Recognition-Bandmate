# Jam partner

Experiments with Magenta RealTime 3, an open model that listens and plays along. It runs on a
GPU rented from Modal by the second. The background and the plan are in
[docs/small-model-jam-partner.md](../../docs/small-model-jam-partner.md).

## Set up once

You need Python 3.12 and a Modal login saved under the profile `bandmate`. Everything runs in
Modal's `bandmate` environment.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\pip install -r requirements.txt
$env:MODAL_PROFILE = "bandmate"; $env:PYTHONUTF8 = "1"
.venv\Scripts\modal run --env bandmate modal_app.py::prepare
```

The last line builds the engine and downloads the model to Modal's storage.

## Live band: play guitar, hear drums, bass and keyboard

```powershell
.venv\Scripts\python -m live.server
```

This opens http://127.0.0.1:8790. Wear headphones, choose your input, press **Start**, and play.
Nothing is rented until you press Start. The GPU goes off when you press Stop, close the page
or quit the server, and always after 10 minutes.

| Option | What it does |
|---|---|
| `--band fake` | Made-up music on this PC, free. For trying the page |
| `--band fake-cloud` | The same through Modal, without a GPU |
| `--one-player --gpu L4` | One copy of the model plays the whole band as one part. Cheaper, but one volume and one style |
| `--gpu`, `--port`, `--no-browser` | See `--help` |

How it works: the page sends the guitar in 40 ms blocks to the server on this PC, which passes
them to one GPU running a copy of the model for each instrument. The model plays 320 ms ahead,
so its sound arrives before it is due. For the same reason the bass can hear the drums, and the
keyboard can hear both, without adding delay. The page plays the band against the guitar's own
sample clock and moves it a little later only if the connection is slow.

Safety: the server only answers this PC and its own page. The cloud side exists only during a
session and needs a random key made for that session, which never reaches the browser.

To measure the whole path with a recording instead of a guitar, start the server and run
`python -m live.check guitar.wav --bpm 114`.

## Listening test: can it play along with a drummer?

Runs the model on three one-minute drum clips (a steady groove, one with fills, one that
speeds up), with and without chords, and makes a web page for listening to the results.

```powershell
.venv\Scripts\modal run --env bandmate modal_app.py
```

It uses one L4 GPU, which shuts off when the run ends. Open `results/index.html` to listen, and
see `results/report.json` for the measurements.

## Files

- `engine.py`: the model, and the program that runs it, on Modal
- `modal_app.py`, `page.py`: the listening test and its page
- `clips.py`: the drum clips and the chord pad
- `measure.py`: rough scores for timing and for following the chords
- `live/server.py`: serves the live page and passes audio to the cloud
- `live/cloud.py`: rents the GPU for one session; prices and limits
- `live/band.py`: the instruments, in the cloud
- `live/wire.py`: the audio format they share
- `live/recording.py`: saves takes to `results/takes/`
- `live/static/`: the page; `band-player.js` does the audio
- `live/fake_engine.py`, `live/rehearsal.py`, `live/check.py`: for testing
- `live/tests/`: tests for the page's audio timing; run `node --test live/tests/`

`results/` is not in git.

## Credits

- Drums: [Groove MIDI Dataset](https://magenta.tensorflow.org/datasets/groove), Google, CC BY 4.0
- Accompaniment: [Magenta RealTime 3](https://huggingface.co/google/magenta-realtime-3), Google, CC BY 4.0
- Engine: [mrt.cpp](https://github.com/betweentwomidnights/mrt.cpp), MIT
- Test guitar: [GuitarSet](https://zenodo.org/records/3371780), CC BY 4.0
