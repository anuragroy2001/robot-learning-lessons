# Robot Learning 2026 — Lessons

A local self-study website that turns ETH Zürich's **Robot Learning 2026** YouTube
lecture playlist into structured, lecture-by-lecture lessons.

Each lecture page gives you:

- the embedded lecture video,
- a structured **summary**, **learning objectives**, and **key concepts**,
- **detailed sectioned notes** whose timestamps jump straight into the video,
- a progress tracker (marks completed lectures, stored in your browser).

## Run it

```bash
./serve.sh           # serves on http://localhost:8000
# or pick a port:
./serve.sh 8080
```

Then open <http://localhost:8000/> in your browser.

> It must be served over HTTP (not opened as a `file://` path) because the pages
> load their content from JSON via `fetch`. The bundled `serve.sh` uses Python's
> built-in server — no dependencies. An internet connection is needed to play the
> YouTube videos.

## How the content was made

The lessons are pre-generated **study notes written from the lecture transcripts**
(original, paraphrased material — not the raw transcript). The site itself is fully
static; nothing is generated at runtime and no API key is required.

## Regenerating from the source playlist

```bash
pip install yt-dlp youtube-transcript-api
python3 fetch_transcripts.py     # refetch metadata + transcripts into data/
```

`fetch_transcripts.py` writes `data/course.json` and `data/transcripts/NN.json`.
The lesson files in `data/lessons/NN.json` hold the authored study notes.

## Layout

```
index.html              # single-page app shell
assets/style.css        # styles
assets/app.js           # router, rendering, YouTube player + timestamp seeking
data/course.json        # course + lecture metadata
data/lessons/NN.json    # authored lesson content (summary, concepts, notes)
data/transcripts/NN.json# raw transcripts (source material, not served to pages)
fetch_transcripts.py    # rebuilds metadata + transcripts from the playlist
serve.sh                # local web server
```
