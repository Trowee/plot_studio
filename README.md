# Plot Studio

Turns an Elegoo Neptune 4 Plus (or another printer with Klipper and Moonraker) into a pen plotter. Add an image, pick a style, clamp a pen and press **Start drawing**. Runs on Windows and Android, in English and Serbian.

1. [What you need](#what-you-need)
2. [Print the holder](#1-print-the-holder)
3. [Mount the holder](#2-mount-the-holder)
4. [Install the app](#3-install-the-app)
5. [First drawing](#4-first-drawing)
6. [When something is wrong](#when-something-is-wrong)

> **What it was tested on:** one Neptune 4 Plus with a Type-C hotend, an Eddy probe and the M3 holder from this page. On any other printer check the holder measurements first, and keep a hand on **Emergency stop** during the first drawing.

## What you need

- A printer with Klipper and Moonraker, on the same network as your phone or computer
- The printed holder and one **M3 × 16 mm** screw. A nut is optional. A 12 mm screw is only long enough for a marker thicker than 10 mm
- A marker or pen **8 to 11.5 mm** thick. Wrap a thinner ballpoint with tape up to 8 mm
- A piece of EVA foam, at least 3 × 3 cm, and plain masking tape
- Paper: A5, A4, Letter or your own size

## 1. Print the holder

The base is **[Neptune 4 Pen Plotter](https://www.printables.com/model/805521-neptune-4-pen-plotter)** on Printables, file `pen mount V7.stl`. The model is not mine, so it is not in this repo: download it from that page.

**Got an M5 screw?** Print the original and skip to [step 2](#2-mount-the-holder).

**Only have M3?** The script [`holder/make_holder_M3.py`](holder/make_holder_M3.py) converts it. It also adds a V groove, so the marker always sits straight. You need [Python](https://www.python.org/downloads/):

```
pip install trimesh numpy shapely manifold3d scipy networkx
python holder/make_holder_M3.py "pen mount V7.stl" holder.stl holder_print.stl
```

Add `--nut` at the end if you have an M3 nut, and you get a slot for it. Without it the screw cuts its own thread in the plastic.

Load **`holder_print.stl`** into your slicer:

| Setting | Value |
| --- | --- |
| Material | PETG or PLA |
| Layer | 0.2 mm |
| Walls | 4 |
| Infill | 40% |
| Supports | none |
| Orientation | leave it, it is already turned the right way |

## 2. Mount the holder

1. Without a nut: drive the M3 screw into the empty holder **slowly**, a bit forward and a bit back, so it cuts a thread. Take it out again. With a nut: push the nut into its slot.
2. Turn the printer off and let the nozzle cool down.
3. Attach the holder to the print head with the head's own screw. The holder reaches 33.5 mm below the center of that screw, so the distance from the screw to the nozzle tip must be **more than 36 mm**.
4. Look from the side: **no part of the holder may be lower than the nozzle or the probe.** If it is, do not turn the printer on with it.
5. Slowly push the head by hand all the way left, right, front and back. The holder and cables must not catch on anything.
6. Do not put the pen in yet.

The printer configuration does not need any changes.

## 3. Install the app

Download it from Releases on [GitHub](https://github.com/Trowee/plot_studio/releases) or [Forgejo](https://git.nnstdios.com/Trowe/plot_studio/releases), they are the same:

- **Windows:** `PlotStudio-Setup-*.exe`. The program has no paid signature, so Windows may ask: *More info → Run anyway*.
- **Android 7 or newer:** `PlotStudio-*.apk`. The first time, the phone asks you to allow installing from the browser.

Open the app, press **Connect printer** and type the printer's IP address. You find it on the printer screen, in the network settings. The app remembers it, and you can change it in the settings.

The app starts in English. To switch to Serbian: **Settings → App → Language**.

When a new version is out, an **Update** button appears. On Windows the app closes, updates and opens by itself. On Android you get a notification to tap at the end, because Android does not let an app open itself.

## 4. First drawing

Open **Printer** and go step by step. The app opens the steps one after another.

1. **Home.** Empty bed, pen out. Leave **Also measure the bed** on and press **Home without pen**. You only measure the first time.
2. **Corner foam.** Stick the foam in the front right corner of the bed, it stays there for good. Press **Lower head**, clamp the pen so its tip touches the bed, bring the tip over the center of the foam and press **Save foam here**.
3. **Paper.** Tape the paper down at all four corners. Bring the tip over the bottom left corner and press **Save paper corner**. If the pen drags on the paper, press **Raise pen**.
4. **Pen.** Press **Go to foam**, loosen the pen, let the tip just touch the foam and clamp it. Press **It is clamped**, then **Test**. If the line is faint, increase **Pen pressure**.
5. **Plotting.** In **Drawing** add an image and pick a style. Go back to **Printer**, press **Trace the frame without drawing** to see where the drawing will go, then **Start drawing**.

While it draws you can change the pace and pressure, or pause. When it is done, the pen goes up at least 10 cm. For the next drawing just change the paper. You need to home again only when the printer is turned off, restarted or its motors turn off.

### Homing with the pen clamped

The pen tip is about 6 mm lower than the nozzle, and the probe measures the height almost at the bed. So **normal homing with a clamped pen hits the bed**, no matter how high the head goes first.

**Home with pen clamped** raises the head 5 cm and moves it all the way right, so the pen hangs off the bed. There it stops and asks you to look, and goes down only after you confirm. It needs an Eddy probe and these two lines in `printer.cfg`:

```
[force_move]
enable_force_move: true
```

This is experimental: it has not been tried on a real printer yet. The first time, watch it and keep a hand on **Emergency stop**.

### Let the printer draw on its own

Without this the app sends the drawing piece by piece, so it has to stay connected. Tap **Set it up** on the *Printer* tab once and the printer gets the whole drawing in advance. After that you can lose the network, close the app or turn off the computer and it keeps drawing. When you open the app again it picks the drawing up where it is.

The app adds `plot_studio.cfg` to the printer settings and one `[include plot_studio.cfg]` line to `printer.cfg`, then restarts the printer. The old file stays there as `printer-before-plot-studio.cfg`. If Klipper does not accept the change, the app puts the old one back. To remove it, delete that line and the file.

- Pause and stop from the app, not from the printer screen: the screen does not know about the drawing. Without a network the only way to stop is to turn the printer off
- A restart or a power cut erases the drawing from the printer's memory

It is not sent as a normal print file, because the Neptune screen reacts to every print: it loads its own bed mesh and pauses when there is no filament.

### Before normal 3D printing

Take out the pen, remove the holder and the foam, then restart the printer. Do not start plotter drawings as normal jobs from Fluidd: always open them in the app.

## What it can do

- **27 styles.** For portraits start with **Best mix**: clean outlines, beard and brows hair by hair, shading only where needed. There are also sketch, engraving, waves, spiral, one line, maze, cross-stitch, an image made of your own text and more. Each has its own settings
- **Person only:** removes the background with one tap. It runs on your device, the image never leaves it
- **Text**, Latin and Cyrillic, and ready-made shapes
- **Drawing by hand** with a mouse, finger or stylus, with an eraser and mirror, also over a photo
- SVG and G-code, cropping, rotating, saved drawings
- Speeds Fine, Normal, Fast, Turbo and Custom
- Bed mesh compensation, so the pen writes evenly everywhere
- Pause and resume, camera, the same drawing visible on phone and computer
- The printer draws on its own, so a lost network or a closed app does not stop it
- On the phone it shows the progress and lets you know when it is done, also with the screen off

## When something is wrong

| What happens | What to do |
| --- | --- |
| The pen does not touch the paper | Do the **Pen** step again, then add pressure in 0.1 mm steps |
| It writes in some places and not in others | Take the pen out and home with **Also measure the bed** on |
| It drags a line where it should not | Reduce the pressure, or increase **Pen lift** in the settings |
| Blobs at the start of lines | Turn on **Prime line before drawing** in the settings and use the **Fast** speed |
| The paper moves | Tape the middle of the edges too, then reduce the pressure |
| The drawing runs over the edge | Save the paper corner again and check the paper size |
| Lines are shaky | Tighten the holder screw and use the **Fine** speed |
| It stopped when the network dropped | Tap **Set it up** on the *Printer* tab, then the printer draws on its own |
| It says to home again | The motors turned off or the printer restarted. Home again |
| **Best mix** does not see the face | Use a photo where the face looks at the camera and is bigger, or pick **Portrait** |

## Development

```
npm install
npm run dev              # in the browser; ?host=ADDRESS picks the printer
npm test
npm run desktop          # Electron
npm run desktop:setup    # Windows installer in release/
npm run android:sync && cd android && ./gradlew assembleRelease
```

`node test/fake.ts 7300 20` starts a fake printer at `127.0.0.1:7300`, so you can try everything without a real one.
The `flow-java` test drives the Android code on a computer; run `gradlew compileDebugUnitTestJavaWithJavac` before it.

| Folder | What it is |
| --- | --- |
| `src/core` | geometry, styles, text, printer control, running a job, the Klipper add-on (`solo.ts`), translations |
| `src/ui` | the screen (React, shadcn) |
| `desktop` | Electron |
| `holder` | script for the M3 holder |
| `android` | Capacitor and Java: the drawing service and updates |

Texts are written in English in the code and translated in [`src/core/sr.ts`](src/core/sr.ts). A test fails if a translation is missing.

## New release

```
npm run release
```

This raises the version, creates a `vX.Y.Z` tag and pushes it. The server then builds the Windows installer and the APK and publishes them together (about 10 minutes). For a bigger step run `npm version minor`, then `git push --follow-tags`. The *New release* button on the site does the same, with a tag like `v1.2.3`. A plain push builds nothing.

The APK must always be signed with the same key. [Settings → Actions → Secrets](https://git.nnstdios.com/Trowe/plot_studio/settings/actions/secrets) must contain:

- `KEYSTORE_BASE64`: the keystore file in base64
- `KEYSTORE_PASSWORD`: its password

Without these two nothing is published. **Keep a backup of the key**, outside git: without it phones do not accept new versions over the old one.

### Releases on GitHub

A push mirror from Forgejo brings the code to [GitHub](https://github.com/Trowee/plot_studio). A mirror does not carry releases, so the `github` job in [`release.yaml`](.forgejo/workflows/release.yaml) does that at the end. It needs the secret `GH_MIRROR_TOKEN`: a GitHub *fine-grained* token for this repo only, with **Contents: Read and write**. The app looks for updates on GitHub, so without this secret nobody gets the new version from inside the app.

To test updating, build an installer with `-c.extraMetadata.testFeed=http://127.0.0.1:PORT` and serve a newer release on that port.

## Credits

- Holder: the author of [Neptune 4 Pen Plotter](https://www.printables.com/model/805521-neptune-4-pen-plotter)
- Person and face detection: [MediaPipe](https://github.com/google-ai-edge/mediapipe), Apache-2.0
