# Wire You Like This

**Turn a photo of a face into one bent wire, with a guide you can print and bend along.**

![A photo of Amelia Earhart next to a straight copper wire. The wire bends itself into her face, turns to show that it is one flat piece, then becomes Einstein.](demo.gif)

> **Nobody has bent a real one from this page yet.** Everything here is a simulation. If you bend one, please open an issue with a photo, even if it comes out wonky.

## Try it

Open the [live page](https://ayazai.github.io/wire-you-like-this/), or download this folder and open `index.html`. It needs no server, no account and no key.

- **Use your photo**, or pick one of eight portraits. Your photo stays on your device: the page's own security rule blocks it from contacting any website.
- **Choose how many bends.** Fewer is easier to make. More looks more like the photo.
- **Watch it bend**, drag to look from the side, and save a picture or a video.
- **Print the guide.** You get a PDF with the wire at full size (24 cm on one sheet, 48 cm on four), numbered steps, which part crosses on top, how much wire each step takes, and what to bend it round: pliers, a pencil, a battery, a broom handle.

You need soft aluminium craft wire, 2 mm thick for one sheet or 3 mm for four, and round-nose pliers. Wear glasses when you cut it.

## How it works

1. **Look.** Two small neural networks by Google (MediaPipe) run in your browser. One puts 478 points on the face, the other colours in hair, skin, neck and clothes.
2. **Pick the lines.** Eyes, brows, nose and mouth come from the points. Hairline, jaw, ears and shoulders come from the edges between the colours. There is no AI after this step.
3. **Join them.** Up to 16 lines have to become one. The page works out the cheapest of all the orders and directions, where a join costs more if it is long, turns sharply or runs over the face. It likes to start and stop at the shoulders.
4. **Make it bendable.** The line becomes a chain of straight bits and round bends that flow into each other, with as few as possible for the detail you ask for, and none much tighter than pliers can make.

## Does it work?

I ran it on 48 everyday photos from Open Images, drawn at random from those marked as having one fairly large face.

| | |
|---|---|
| Found a face | 46 of 48 (one of them was a poster with no face on it) |
| Clear portrait, judging by eye | about 34 of the 46 |
| Bends, at the default setting | usually 62 to 96, middle 80 |
| Wire for one sheet | 0.9 to 2.0 m, middle 1.4 m |

What went wrong in the others: a second person or a hand touching the head, faces seen from the side, something in front of the face, and very dark pictures.

`node test/test.js` checks the eight portraits at every size and several detail levels:

| Check | Result |
|---|---|
| Joining order against every one of 46,080 ways through 6 lines, on 8 faces | the same best cost every time |
| 64 wires: one piece, no kinks, fits the sheet, every crossing found | all pass |
| Distance from the drawing, one sheet | 95% of the wire within 0.6 mm at 77 bends, 2.3 mm at 42 bends |
| Printed template, read back from the PDF | the line is where the wire is at 99.5% of points or more |

## What it can't do

- Nobody has judged the likeness except me. It depends a lot on hair and the shape of the head.
- It draws one standard moustache and one standard pair of round glasses. It often misses a moustache, so there is a switch for each. Beards come out as the outline of the jaw.
- Real wire springs back, and no one has measured by how much here. The guide tells you to bend a touch too far.
- It was only tested in Chrome, on a computer. The first photo loads a 21 MB face finder.

## Others who got here before

- [Pintr](https://github.com/javierbyte/pintr) draws a photo as one long scribble for a pen plotter. Lovely, but it has far too many turns to bend.
- [Onlyline](https://github.com/lildobber13/onlyline) and [Elastic Loop](https://github.com/markplaga/ElasticLoop) also make one-line portraits for the screen or a plotter.
- [WireTemplate](https://github.com/wire-fish-collab/WireTemplate) prints wire art templates at full size from your own line drawing.
- [WireSculptor](https://haisenzhao.github.io/paper/WireSculptor_ICXR2025.pdf) is research on guiding beginners through bending a wire by hand.

This one is for faces, and for hands.

## Build

```
npm install
node build.js                # src/ -> index.html
node test/test.js            # needs pdftoppm
node tools/samples.mjs       # bake photos/ again, needs playwright
node tools/pack-models.cjs face_landmarker.task selfie_multiclass_256x256.tflite
```

The models come from Google: [face_landmarker.task](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) and [selfie_multiclass_256x256.tflite](https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite). Packing rounds the second one's weights to make the file smaller.

## Credits

Portraits are from the [National Portrait Gallery, Smithsonian Institution](https://www.si.edu/openaccess), all CC0: Amelia Earhart (Underwood & Underwood, 1937, NPG.2011.77.8), Albert Einstein (Harris & Ewing, 1921, S/NPG.84.288), Edgar Allan Poe (George Kendall Warren, c. 1874 after a c. 1849 daguerreotype, NPG.2000.13), Ida B. Wells-Barnett (Sallie E. Garrity, c. 1893, NPG.2009.36), Abraham Lincoln (Alexander Hesler, 1860, NPG.2014.27), Josephine Baker (Walery, 1926, NPG.95.105), Frederick Douglass (George Kendall Warren, 1876, NPG.80.242), Harry Houdini (unidentified artist, c. 1920, NPG.2000.15).

[MediaPipe](https://github.com/google-ai-edge/mediapipe) is by Google, Apache 2.0. [three.js](https://threejs.org) is MIT. Typefaces are Sacramento and Figtree, SIL Open Font License. The code is MIT.
