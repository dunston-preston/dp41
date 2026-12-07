# Dunston Precan DP-41 — 3D viewer

A realistic, interactive 3D model of the DP-41, built straight from the manufacturing files
(the CASE and BAND packages). It runs in any browser and can be hosted on GitHub Pages.

## See it on this computer

Double-click **PREVIEW.bat**. It opens the viewer at http://localhost:5180/.
(Opening `index.html` directly does not work; browsers block 3D files that way.)

## Update the model after a design change

1. Put the new `DP-41 Final CASE files.zip` and `DP-41 Final BAND files.zip` in `Downloads\DP-39MM Files`
   (any sub-folder is fine; the newest zip of each kind is used).
2. Double-click **UPDATE MODEL.bat** and wait a few minutes.
3. Run PREVIEW.bat to check it, then upload the folder again (see below).

The update reads every STEP part, the bracelet assembly, the DXF outlines and the SVG artwork, so new
shapes, logos, text and print all come through on their own. To use another folder, drag it onto UPDATE MODEL.bat.

## Change colours or finishes

Edit `config/colorways.json` in Notepad. Each surface has a colour (`c`), metal or paint (`m`),
and how polished it is (`r`: 0 is a mirror, 1 is matte). `base` is the Leadership watch; Courage and
Discipline list only what is different. No rebuild needed, just refresh the page.
The lighting list (`scenes`) is in the same file.

## Put it online (GitHub Pages)

Upload everything in this folder **except** `tools/node_modules` and `tools/.cache`
(the `.gitignore` already skips them). Turn on Pages for the repository and share the link.
Useful link endings: `#cw=courage`, `#env=sunset`, `#view=dial`, `#open=1`, `#explode=1`, `#lume=1`, `#live=1`.

## What is in the folder

| Item | What it is |
| --- | --- |
| `index.html`, `app.js` | the viewer |
| `movement.js` | the Miyota 82S5 movement model |
| `model/` | the converted watch (made by UPDATE MODEL) |
| `art/` | logos, text and print (made by UPDATE MODEL) |
| `config/colorways.json` | colours, finishes and lighting |
| `env/` | the lighting environments (CC0, from Poly Haven) |
| `env/bg/` | sharp 8K pictures of the same places, shown behind the watch when "Show surroundings" is on |
| `vendor/` | three.js and N8AO, the open-source 3D libraries used (MIT / CC0) |
| `tools/` | the converter that reads the manufacturing files |

Notes: the files are drawn at 41 mm, so the model is 41 mm. The caseback screws and the movement
have no STEP file; they are generated from the screw seats and from the Miyota casing drawing.
