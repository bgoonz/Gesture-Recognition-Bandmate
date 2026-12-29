# Where the recorded instruments come from

These recordings are not covered by Bandmate's AGPL. Each keeps the licence it was published under, and
all of them allow anyone to share and use the recordings. Keep this file with them, and add to it when a
recording is added or replaced.

Most files were copied from Bryan Guner's Music Lab (`apps/sandbox/public/sounds/ms-basic`, commit
`c9193c0`), which prepared them from the libraries named here. The percussion was prepared for Bandmate.

| Files | Recorded by | Licence |
|---|---|---|
| `drums/`, except `rim` | Lars Muldjord | CC BY 4.0 |
| `drums/rim.mp3` | Frank Wen and others (Fluid) | MIT |
| `percussion/` | Versilian Studios | CC0 1.0 |
| `bass/` | Karoryfer Samples | CC0 1.0 |
| `electric-piano/` | Jeff Learman | CC BY 4.0 |

## Drum kit: MuldjordKit (CC BY 4.0)

Kick, snare, hi-hats, ride, crash and toms are from **MuldjordKit** by **Lars Muldjord** (www.muldjord.com),
in the version assembled for FreePats by roberto@zenvoid.org
(https://freepats.zenvoid.org/Percussion/acoustic-drum-kit.html), licensed under the Creative Commons
Attribution 4.0 International licence (https://creativecommons.org/licenses/by/4.0/).
Changes: rendered to mono MP3 at three velocities, trimmed and faded.

## Electric piano: jRhodes3d (CC BY 4.0)

Samples from **jRhodes3d** by **Jeff Learman**, a 1977 Rhodes Mark I
(https://github.com/sfzinstruments/jlearman.jRhodes3d, commit 4508215), licensed under the Creative Commons
Attribution 4.0 International licence (https://creativecommons.org/licenses/by/4.0/).
Changes: one note every few semitones, a soft and a loud layer, shortened with a fade, put in tune,
levelled and encoded as mono MP3.

## Electric bass: Fashionbass (CC0 1.0)

From **Fashionbass** by **Karoryfer Samples**, a Jazz-style bass played by D. Smolken and recorded direct
(https://github.com/sfzinstruments/karoryfer.fashionbass), released under CC0 1.0: public domain, no credit
required, given anyway. Changes: a soft and a loud layer and two takes of every minor third, shortened with
a fade, levelled, encoded as mono MP3; two soft notes retuned.

## Percussion: Versilian Community Sample Library (CC0 1.0)

Claps, cabasa, shaker, congas, tambourine and cowbell are from the **Versilian Community Sample Library** by
**Versilian Studios** (https://github.com/sgossner/VCSL, commit 7f9e4b5), released under CC0 1.0: public
domain, no credit required, given anyway. Changes: mixed to mono, silence before the hit removed, at most
1.2 s with a fade, all brought to the same peak level, encoded as MP3.

## Rim click: Fluid (MIT)

`drums/rim.mp3` was rendered from MuseScore's MS Basic SoundFont, whose rim click comes from Fluid (R3):

Fluid (R3) Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>
Mono version (FluidR3Mono) Copyright (c) 2014-17 Michael Cowgill
MuseScore_General.sf2 Copyright (c) 2018-19 S. Christian Collins

Permission is hereby granted, free of charge, to any person
obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without
restriction, including without limitation the rights to use,
copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES
OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.

## Not in this folder: the grand piano (CC BY 3.0)

`scripts/fetch-assets.mjs` downloads the piano into `public/samples/salamander` when the app is built. It is
the **Salamander Grand Piano** by **Alexander Holm**, in the version published with Tone.js
(https://tonejs.github.io/audio/salamander/), licensed under the Creative Commons Attribution 3.0 licence
(https://creativecommons.org/licenses/by/3.0/).
