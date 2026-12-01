import time
import glob
import cv2
import numpy as np
from insightface.app import FaceAnalysis

print("1. Loading InsightFace (buffalo_s) on CPU...")
t0 = time.time()
app = FaceAnalysis(name="buffalo_s", providers=["CPUExecutionProvider"])
app.prepare(ctx_id=-1, det_size=(640, 640))
print(f"-> Model Loaded in {time.time() - t0:.2f}s\n")

images = glob.glob("test_photos/*.*")
if not images:
    print("Bhai 'backend/test_photos' folder mein 2-3 photos daal kar dobara run karo!")
    exit()

embeddings = []
for path in images:
    img = cv2.imread(path)
    if img is None:
        continue

    # Smart resize (max 1024px) for speed
    h, w = img.shape[:2]
    if max(h, w) > 1024:
        scale = 1024 / max(h, w)
        img = cv2.resize(img, (int(w * scale), int(h * scale)))

    t1 = time.time()
    faces = app.get(img)
    dt = time.time() - t1

    print(f"Photo: {path} | Faces Found: {len(faces)} | Time: {dt:.3f}s")
    for idx, f in enumerate(faces):
        embeddings.append((path, idx, f.normed_embedding))

# Agar kam az kam 2 faces mile to Cosine Similarity test karo
if len(embeddings) >= 2:
    print("\n--- Cosine Similarity Test (1st face vs baqi sab) ---")
    ref_path, _, ref_emb = embeddings[0]
    for path, idx, emb in embeddings[1:]:
        sim = float(np.dot(ref_emb, emb))
        status = "MATCH" if sim >= 0.45 else "NO MATCH"
        print(f"{ref_path} vs {path} (Face #{idx+1}) -> Score: {sim:.3f} [{status}]")
