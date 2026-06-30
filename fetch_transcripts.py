#!/usr/bin/env python3
"""Fetch playlist metadata + transcripts for the Robot Learning 2026 course.

Writes:
  data/course.json            -> course + per-lecture metadata (incl. chapters)
  data/transcripts/NN.json    -> [{t: seconds, text: "..."}] transcript segments

Raw transcripts are dev artifacts used to author lessons; they are NOT served.
"""
import json
import os
import sys

from yt_dlp import YoutubeDL
from youtube_transcript_api import YouTubeTranscriptApi

PLAYLIST = "https://www.youtube.com/playlist?list=PLPU18BnWYUZJx3_d901-GD6BGpeWwE2vx"
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
TRANS = os.path.join(DATA, "transcripts")
os.makedirs(TRANS, exist_ok=True)


def flat_playlist():
    opts = {"quiet": True, "extract_flat": True, "skip_download": True}
    with YoutubeDL(opts) as ydl:
        info = ydl.extract_info(PLAYLIST, download=False)
    return info


def video_chapters(video_id):
    """Return chapter list [{start, title}] if YouTube provides them, else []."""
    opts = {"quiet": True, "skip_download": True}
    try:
        with YoutubeDL(opts) as ydl:
            info = ydl.extract_info(
                f"https://www.youtube.com/watch?v={video_id}", download=False
            )
        chapters = info.get("chapters") or []
        return [
            {"start": int(c.get("start_time", 0)), "title": c.get("title", "")}
            for c in chapters
        ]
    except Exception as e:
        print(f"  ! chapters failed for {video_id}: {e}", file=sys.stderr)
        return []


def fetch_transcript(video_id):
    api = YouTubeTranscriptApi()
    fetched = api.fetch(video_id, languages=["en"])
    return [{"t": round(s.start, 1), "text": s.text.strip()} for s in fetched]


def main():
    pl = flat_playlist()
    lectures = []
    for i, entry in enumerate(pl["entries"], start=1):
        idx = entry.get("playlist_index") or i
        vid = entry["id"]
        nn = f"{idx:02d}"
        title = entry.get("title", "")
        duration = int(entry.get("duration") or 0)
        print(f"[{nn}] {title}")

        chapters = video_chapters(vid)
        try:
            segs = fetch_transcript(vid)
            with open(os.path.join(TRANS, f"{nn}.json"), "w") as f:
                json.dump(segs, f)
            print(f"     transcript: {len(segs)} segments, {len(chapters)} chapters")
        except Exception as e:
            print(f"     ! transcript failed: {e}", file=sys.stderr)
            segs = []

        lectures.append(
            {
                "index": idx,
                "nn": nn,
                "id": vid,
                "title": title,
                "duration": duration,
                "chapters": chapters,
            }
        )

    course = {
        "title": "Robot Learning 2026",
        "institution": "ETH Zürich",
        "playlist": PLAYLIST,
        "lectures": lectures,
    }
    with open(os.path.join(DATA, "course.json"), "w") as f:
        json.dump(course, f, indent=2)
    print(f"\nWrote course.json with {len(lectures)} lectures")


if __name__ == "__main__":
    main()
