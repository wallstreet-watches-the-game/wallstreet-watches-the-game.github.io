# Does Wall Street Watch the Game?

Data story for our EPFL Applied Data Analysis (CS-401) project, Group 60.

**Live site:** https://wallstreet-watches-the-game.github.io/
**Analysis repo:** https://github.com/epfl-ada/ada2026-ada-2026-project-group-60

A confident Bull and a sceptical Bear argue about whether the Super Bowl and the World Cup make Wall Street trade more. Readers bet on the outcome, play small games (spot the real Super Bowl Monday, a VAR penalty shootout) and see the data behind each verdict.

## Run locally
```
python3 -m http.server
```
Then open http://localhost:8000.

## Structure
- `index.html`: the story
- `assets/site.css`, `assets/site.js`: design, charts (Plotly) and interactions
- `assets/story_data.js`: all numbers, exported from the analysis repo by `src/scripts/build_story_data.py`. Don't edit it by hand.
- `assets/img/`: illustrations; `assets/img/characters/`: the Bull and the Bear

Colour rule: amber = what the Bull claims, mint = what the Bear checked.

## Team
Ghaith Skhiri, Alae Messaoudi, Mohamed Amine Hafaidhia, Ilyass Bouazza

Illustrations were generated with Google Gemini and carry Google's SynthID watermark.
