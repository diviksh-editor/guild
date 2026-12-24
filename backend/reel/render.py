#!/usr/bin/env python3
"""Reel renderer — job JSON in, one vertical mp4 out.

Runs on a GitHub Actions runner (ffmpeg + edge-tts are preinstalled there) or
locally for testing. No paid APIs: images come from the job, voice comes from
edge-tts, editing is ffmpeg.

Job JSON:
{
  "job_id": "reel_01",
  "title": "USA history — ep 1",
  "fps": 30,
  "size": [1080, 1920],
  "voice": "en-IN-NeerjaNeural",        # edge-tts voice; omit for silent reel
  "music_url": "https://.../bg.mp3",    # optional, low volume bed
  "scenes": [
    {"image_url": "https://.../a.png", "text": "Caption line", "min_seconds": 2.5, "zoom": "in"},
    ...
  ],
  "overlays": [
    {"url": "https://.../logo.png", "start": 1.0, "end": 3.5}
  ]
}

Usage: python3 render.py job.json --out out/
Writes out/reel.mp4, out/captions.ass, out/manifest.json
"""
import json, os, subprocess, sys, urllib.request, shutil, math

W, H = 1080, 1920
FPS = 30
PAD = 0.45          # breathing room after each voice line
MIN_SEC = 2.2
FONT = "DejaVu Sans"

# caption look: the app writes this block, the renderer honours every field
CAP = {
    "on": True, "font": "DejaVu Sans", "size": 62, "color": "#FFFFFF",
    "outline": 5, "box": False, "position": "bottom", "upper": False,
}
# the effect layer: a pack carries the motion and the look, not just the font.
# entrance is one of: pop | fade | none. Nothing here claims physics we do not have.
STYLE = {
    "id": "plain", "entrance": "pop", "entrance_ms": 140,
    "accent": "#FFFFFF", "base": "#FFFFFF", "bold": True, "words_at_once": 1,
}
POS_ALIGN = {"bottom": 2, "center": 5, "top": 8}
POS_MARGIN = {"bottom": 300, "center": 0, "top": 260}


def run(cmd, **kw):
    p = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if p.returncode != 0:
        raise RuntimeError(f"cmd failed: {' '.join(cmd)}\n{p.stderr[-1500:]}")
    return p


def dur(path):
    """Length in seconds. ffprobe if present, else parse ffmpeg's own banner."""
    if shutil.which("ffprobe"):
        p = run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                 "-of", "default=nw=1:nk=1", path])
        return float(p.stdout.strip())
    p = subprocess.run(["ffmpeg", "-i", path], capture_output=True, text=True)
    for line in p.stderr.splitlines():
        if "Duration:" in line:
            hms = line.split("Duration:")[1].split(",")[0].strip()
            h, m, s = hms.split(":")
            return int(h) * 3600 + int(m) * 60 + float(s)
    raise RuntimeError(f"duration nahi mila: {path}")


def fetch(url, dest):
    if url.startswith("data:"):
        import base64, urllib.parse
        head, _, body = url.partition(",")
        raw = base64.b64decode(body) if ";base64" in head else urllib.parse.unquote_to_bytes(body)
        with open(dest, "wb") as f:
            f.write(raw)
        return dest
    if url.startswith("file://"):
        shutil.copy(url[7:], dest)
        return dest
    req = urllib.request.Request(url, headers={"User-Agent": "guild-reel"})
    with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as f:
        shutil.copyfileobj(r, f)
    return dest


def tts(text, voice, dest, rate=None):
    """edge-tts in-process; falls back to its CLI if the import is missing."""
    rate = rate or "+0%"
    try:
        import asyncio, edge_tts

        async def go():
            await edge_tts.Communicate(text, voice, rate=rate).save(dest)

        asyncio.run(go())
    except ImportError:
        run([sys.executable, "-m", "edge_tts", "--voice", voice, "--rate", rate,
             "--text", text, "--write-media", dest])
    return dest


def wrap(text, width=26):
    words, lines, cur = text.split(), [], ""
    for w in words:
        if len(cur) + len(w) + 1 > width and cur:
            lines.append(cur); cur = w
        else:
            cur = f"{cur} {w}".strip()
    if cur:
        lines.append(cur)
    return "\\N".join(lines[:4])


def ts(t):
    h = int(t // 3600); m = int((t % 3600) // 60); s = t % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def ass_color(hex_rgb, alpha="00"):
    """#RRGGBB -> &HAABBGGRR (ASS stores colours backwards)."""
    h = str(hex_rgb or "#FFFFFF").lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        h = "FFFFFF"
    return f"&H{alpha}{h[4:6]}{h[2:4]}{h[0:2]}"


def word_timings(text, seconds):
    """Split a line into words and give each a slice of the line, weighted by length."""
    words = [w for w in str(text or "").split() if w]
    if not words:
        return []
    weights = [max(1, len(w)) for w in words]
    total = float(sum(weights))
    out, t = [], 0.0
    for w, wt in zip(words, weights):
        d = seconds * wt / total
        out.append((w, t, t + d))
        t += d
    return out


def effect_tags(style):
    """The entrance, as ASS overrides. One word at a time, so the active word is the caption."""
    ms = int(style.get("entrance_ms", 140))
    entrance = style.get("entrance", "pop")
    if entrance == "pop":
        return "{\\fscx84\\fscy84\\alpha&HFF&\\t(0,%d,\\fscx100\\fscy100\\alpha&H00&)}" % ms
    if entrance == "fade":
        return "{\\fad(%d,0)}" % ms
    return ""


def build_captions(scenes, path):
    align = POS_ALIGN.get(CAP.get("position", "bottom"), 2)
    margin_v = POS_MARGIN.get(CAP.get("position", "bottom"), 300)
    box = 3 if CAP.get("box") else 1
    style = (f"Style: Cap,{CAP['font']},{int(CAP['size'])},{ass_color(CAP['color'])},"
             f"&H00000000,&H90000000,1,0,0,0,100,100,0,0,{box},{int(CAP['outline'])},3,"
             f"{align},80,80,{margin_v},1")
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
{style}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    width = max(10, int(1612 / max(20, int(CAP["size"]))))
    tags = effect_tags(STYLE)
    accent = ass_color(STYLE.get("accent") or CAP.get("color") or "#FFFFFF")
    base = ass_color(STYLE.get("base") or CAP.get("color") or "#FFFFFF")
    per = max(1, int(STYLE.get("words_at_once", 1)))
    out, t = [head], 0.0
    for s in scenes:
        d = s["seconds"]
        if s.get("text") and CAP.get("on", True):
            words = word_timings(s["text"], d)
            if per == 1:
                for w, w0, w1 in words:
                    txt = w.upper() if CAP.get("upper") else w
                    line = f"{{{chr(92)}c{accent[1:]}}}{tags}{txt}"
                    out.append(f"Dialogue: 0,{ts(t + w0)},{ts(t + min(w1, d - 0.02))},Cap,,0,0,0,,{line}\n")
            else:
                # a few words per line, the active one in the accent colour
                for i in range(0, len(words), per):
                    group = words[i:i + per]
                    parts = []
                    for w, w0, w1 in group:
                        txt = w.upper() if CAP.get("upper") else w
                        parts.append(txt)
                    line = f"{{{chr(92)}c{base[1:]}}}{tags}" + " ".join(parts)
                    out.append(f"Dialogue: 0,{ts(t + group[0][1])},{ts(t + min(group[-1][2], d - 0.02))},Cap,,0,0,0,,{line}\n")
        t += d
    open(path, "w", encoding="utf-8").write("".join(out))
    return path


def scene_clip(img, seconds, out, zoom="in"):
    frames = max(1, int(round(seconds * FPS)))
    if zoom == "out":
        z = f"max(1.10-0.0009*on,1.0)"
    elif zoom == "none":
        z = "1.0"
    else:
        z = f"min(1.0+0.0009*on,1.10)"
    vf = (f"scale={W}:{H}:force_original_aspect_ratio=increase,"
          f"crop={W}:{H},setsar=1,"
          f"zoompan=z='{z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s={W}x{H}:fps={FPS},"
          f"format=yuv420p")
    run(["ffmpeg", "-y", "-loop", "1", "-framerate", str(FPS), "-t", f"{seconds:.3f}",
         "-i", img, "-vf", vf, "-frames:v", str(frames),
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p",
         "-an", out])
    return out


def main():
    job_path = sys.argv[1]
    outdir = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else "out"
    job = json.load(open(job_path))
    global W, H, FPS, CAP
    size = job.get("size") or [1080, 1920]
    if isinstance(size, list) and len(size) == 2:
        W, H = int(size[0]), int(size[1])
    try:
        FPS = int(job.get("fps") or 30)
    except (TypeError, ValueError):
        FPS = 30
    CAP = dict(CAP, **(job.get("captions") or {}))
    global STYLE
    STYLE = dict(STYLE, **(job.get("style") or {}))
    if CAP.get("font") in ("Inter", "inter"):
        # Inter is not on the runner; DejaVu Sans is the closest that always is
        CAP["font"] = "DejaVu Sans"
    os.makedirs(outdir, exist_ok=True)
    work = os.path.join(outdir, "work")
    os.makedirs(work, exist_ok=True)
    voice = job.get("voice")
    scenes = job["scenes"]

    clips, audios, timeline = [], [], []
    for i, s in enumerate(scenes):
        img = fetch(s["image_url"], os.path.join(work, f"img{i}"))
        vo = None
        vo_dur = 0.0
        if voice and s.get("text"):
            vo = tts(s["text"], voice, os.path.join(work, f"vo{i}.mp3"), job.get("voice_rate"))
            vo_dur = dur(vo)
        seconds = max(s.get("min_seconds", MIN_SEC), vo_dur + PAD) if vo_dur else s.get("min_seconds", MIN_SEC)
        clip = scene_clip(img, seconds, os.path.join(work, f"clip{i}.mp4"), s.get("zoom", "in"))
        clips.append(clip)
        if vo:
            padded = os.path.join(work, f"a{i}.wav")
            run(["ffmpeg", "-y", "-i", vo, "-af", f"apad=whole_dur={seconds:.3f},aresample=48000",
                 "-ac", "2", padded])
            audios.append(padded)
        else:
            padded = os.path.join(work, f"a{i}.wav")
            run(["ffmpeg", "-y", "-f", "lavfi", "-i", f"anullsrc=r=48000:cl=stereo",
                 "-t", f"{seconds:.3f}", padded])
            audios.append(padded)
        timeline.append({"index": i, "seconds": round(seconds, 3), "vo_seconds": round(vo_dur, 3)})

    # concat video
    vlist = os.path.join(work, "v.txt")
    open(vlist, "w").write("".join(f"file '{os.path.abspath(c)}'\n" for c in clips))
    video = os.path.join(work, "video.mp4")
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", vlist, "-c", "copy", video])

    # concat voice
    alist = os.path.join(work, "a.txt")
    open(alist, "w").write("".join(f"file '{os.path.abspath(a)}'\n" for a in audios))
    voice_wav = os.path.join(work, "voice.wav")
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", alist, "-c", "copy", voice_wav])

    for t, sc in zip(timeline, scenes):
        t["text"] = sc.get("text", "")
    cap = build_captions(timeline, os.path.join(outdir, "captions.ass"))
    final = os.path.join(outdir, "reel.mp4")
    total = dur(video)

    cmd = ["ffmpeg", "-y", "-i", video, "-i", voice_wav]

    # image and PNG layers: each block is its own input, drawn over the frame
    # only while its in/out window is live. Nothing is baked into the scenes.
    ov_files = []
    for i, o in enumerate(job.get("overlays") or []):
        o = o or {}
        u = o.get("url") or ""
        if not u:
            continue
        try:
            path = fetch(u, os.path.join(work, f"ov{i}"))
        except Exception as e:
            print(f"overlay {i} skip: {e}", file=sys.stderr)
            continue
        start = max(0.0, float(o.get("start") or 0))
        end = float(o.get("end") or total)
        if end <= start:
            continue
        ov_files.append((path, start, end, o.get("label") or ""))
        cmd += ["-i", path]
    ov_first = 2
    music_index = ov_first + len(ov_files)

    if job.get("music_url"):
        music = fetch(job["music_url"], os.path.join(work, "music"))
        cmd += ["-stream_loop", "-1", "-i", music]
        if job.get("music_gain_db") is not None:
            gain = 10 ** (float(job["music_gain_db"]) / 20.0)
        else:
            gain = float(job.get("music_gain", 0.10))
        fc = (f"[1:a]volume=1.0[v];[{music_index}:a]volume={gain:.4f}[m];"
              f"[v][m]amix=inputs=2:duration=first:dropout_transition=0[a]")
    else:
        fc = "[1:a]anull[a]"

    # video: overlay layers first, captions last, so text stays legible on top
    vchain = ["[0:v]null[v0]"]
    cur = "v0"
    for k, (path, start, end, lbl) in enumerate(ov_files):
        src = ov_first + k
        vchain.append(f"[{src}:v]scale={W}:{H}:force_original_aspect_ratio=decrease,"
                      f"format=rgba[ov{k}]")
        vchain.append(f"[{cur}][ov{k}]overlay=(W-w)/2:(H-h)/2:format=auto:"
                      f"enable='between(t,{start:.3f},{end:.3f})'[v{k + 1}]")
        cur = f"v{k + 1}"
    vchain.append(f"[{cur}]subtitles={cap}[vout]")
    fc = ";".join(vchain) + ";" + fc
    cmd += ["-filter_complex", fc, "-map", "[vout]", "-map", "[a]",
            "-t", f"{total:.3f}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-shortest", final]
    run(cmd)

    manifest = {"job_id": job.get("job_id"), "seconds": round(dur(final), 2),
                "size": [W, H], "fps": FPS, "scenes": timeline,
                "captions": CAP, "style": STYLE, "file": os.path.basename(final),
                "overlays": [{"label": l, "start": round(s0, 2), "end": round(e0, 2)}
                             for (_p, s0, e0, l) in ov_files],
                "bytes": os.path.getsize(final)}
    json.dump(manifest, open(os.path.join(outdir, "manifest.json"), "w"), indent=2)
    print(json.dumps(manifest))


if __name__ == "__main__":
    main()
