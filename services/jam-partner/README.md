# Jam partner: listening test

Can Magenta RealTime 3 play along with a drummer? This runs the model on three one-minute
drum clips (a steady groove, one with fills, one that speeds up), with and without chords,
and makes a web page for listening to the results. The background and the plan are in
[docs/small-model-jam-partner.md](../../docs/small-model-jam-partner.md).

## Run it

You need Python 3.12 and a Modal login saved under the profile `bandmate`.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\pip install -r requirements.txt
$env:MODAL_PROFILE = "bandmate"; $env:PYTHONUTF8 = "1"
.venv\Scripts\modal run --env bandmate modal_app.py
```

It uses one L4 GPU on Modal, which shuts off when the run ends. The first run also builds
the engine and downloads the model, which takes longer.

Results go in `results/` (not in git): open `results/index.html` to listen, and see
`results/report.json` for the measurements.

## Files

- `modal_app.py`: builds the engine, runs the model on Modal and saves the results
- `clips.py`: the drum clips and the chord pad
- `measure.py`: rough scores for timing and for following the chords
- `page.py`: the listening page

## Credits

- Drums: [Groove MIDI Dataset](https://magenta.tensorflow.org/datasets/groove), Google, CC BY 4.0
- Accompaniment: [Magenta RealTime 3](https://huggingface.co/google/magenta-realtime-3), Google, CC BY 4.0
- Engine: [mrt.cpp](https://github.com/betweentwomidnights/mrt.cpp), MIT
