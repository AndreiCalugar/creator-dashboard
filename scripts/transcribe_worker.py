"""Dictation worker for the dashboard's mic button.

Loads a faster-whisper model once and then transcribes one 16 kHz mono WAV per line of
stdin. Each line is JSON: {"id": "...", "wav": "/path/file.wav", "language": "ro" or null,
"hint": "words to expect" or null, "words": true for a time per word}.
Each answer is one line of JSON on stdout: {"id": "...", "text": "..."} or {"id", "error"}.
The audio is read with the standard library, because faster-whisper's own loader depends on
PyAV, which is not always usable.
"""
import json
import sys
import wave

import numpy as np
from faster_whisper import WhisperModel


def say(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def read_wav(path):
    with wave.open(path, "rb") as f:
        if f.getframerate() != 16000 or f.getnchannels() != 1 or f.getsampwidth() != 2:
            raise ValueError("expected 16 kHz mono 16-bit audio")
        frames = f.readframes(f.getnframes())
    return np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0


def main():
    name = sys.argv[1] if len(sys.argv) > 1 else "small"
    try:
        model = WhisperModel(name, device="auto", compute_type="int8")
    except Exception as error:  # noqa: BLE001
        say({"ready": False, "error": str(error)})
        return
    say({"ready": True, "model": name})
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        job = {}
        try:
            job = json.loads(line)
            audio = read_wav(job["wav"])
            want_words = bool(job.get("words"))
            segments, info = model.transcribe(
                audio,
                language=job.get("language") or None,
                initial_prompt=job.get("hint") or None,
                vad_filter=True,
                condition_on_previous_text=False,
                word_timestamps=want_words,
            )
            segments = list(segments)
            text = " ".join(segment.text.strip() for segment in segments).strip()
            answer = {"id": job.get("id"), "text": text, "language": info.language}
            if want_words:
                # One entry per spoken word, with where it starts and ends in seconds.
                answer["duration"] = round(len(audio) / 16000.0, 2)
                answer["words"] = [
                    {"w": word.word.strip(), "s": round(word.start, 2), "e": round(word.end, 2)}
                    for segment in segments
                    for word in (segment.words or [])
                    if word.word.strip()
                ]
            say(answer)
        except Exception as error:  # noqa: BLE001
            say({"id": job.get("id"), "error": str(error)})


if __name__ == "__main__":
    main()
