from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import base64
import cv2
import numpy as np
from uniface import RetinaFace

try:
    from uniface.recognition import ArcFace
    from uniface.face_utils import face_alignment
except ImportError:
    ArcFace = None
    face_alignment = None

app = FastAPI(title="SEMEC Capivari - UniFace Biometria API (RetinaFace + ArcFace)")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

detector = RetinaFace(confidence_threshold=0.5)
recognizer = ArcFace() if ArcFace is not None else None

ARCFACE_THRESHOLD = 0.38


class VerifyFaceRequest(BaseModel):
    image_base64: str
    extra_frames_base64: list[str] | None = None
    reference_image_base64: str | None = None
    cpf: str
    nome: str
    liveness_verified: bool = False
    liveness_challenges: list[str] | None = None


def decode_image(b64: str):
    raw = b64.split(",")[-1]
    img_bytes = base64.b64decode(raw)
    np_arr = np.frombuffer(img_bytes, np.uint8)
    return cv2.imdecode(np_arr, cv2.IMREAD_COLOR)


def get_face_conf(face_obj) -> float:
    if hasattr(face_obj, "confidence"):
        return float(face_obj.confidence)
    if isinstance(face_obj, dict) and "confidence" in face_obj:
        return float(face_obj["confidence"])
    if isinstance(face_obj, (list, tuple, np.ndarray)) and len(face_obj) > 4:
        return float(face_obj[4])
    return 0.0


def get_face_landmarks(face_obj):
    if hasattr(face_obj, "landmarks"):
        return face_obj.landmarks
    if isinstance(face_obj, dict) and "landmarks" in face_obj:
        return face_obj["landmarks"]
    return None


def get_face_bbox(face_obj):
    if hasattr(face_obj, "bbox"):
        return face_obj.bbox
    if isinstance(face_obj, dict) and "bbox" in face_obj:
        return face_obj["bbox"]
    if isinstance(face_obj, (list, tuple, np.ndarray)) and len(face_obj) >= 4:
        return face_obj[:4]
    return None


def extract_arcface_embedding(frame, face_obj) -> np.ndarray | None:
    if recognizer is None:
        return None
    landmarks = get_face_landmarks(face_obj)
    if landmarks is not None and face_alignment is not None:
        aligned = face_alignment(frame, landmarks)
    else:
        h, w = frame.shape[:2]
        bbox = get_face_bbox(face_obj)
        if bbox is None:
            crop = frame
        else:
            x1, y1, x2, y2 = [int(max(0, v)) for v in bbox[:4]]
            x2 = min(w, max(x1 + 1, x2))
            y2 = min(h, max(y1 + 1, y2))
            crop = frame[y1:y2, x1:x2]
        aligned = cv2.resize(crop, (112, 112))

    if hasattr(recognizer, "get_normalized_embedding"):
        emb = recognizer.get_normalized_embedding(aligned)
    elif hasattr(recognizer, "forward"):
        emb = recognizer.forward(aligned)
    else:
        emb = recognizer(aligned)

    vec = np.asarray(emb, dtype=np.float32).flatten()
    norm = float(np.linalg.norm(vec))
    return vec / norm if norm > 0 else None


def extract_fallback_crop(frame, face_obj) -> np.ndarray:
    h, w = frame.shape[:2]
    bbox = get_face_bbox(face_obj)
    if bbox is None:
        crop = frame
    else:
        x1, y1, x2, y2 = [int(max(0, v)) for v in bbox[:4]]
        x2 = min(w, max(x1 + 1, x2))
        y2 = min(h, max(y1 + 1, y2))
        crop = frame[y1:y2, x1:x2]
    gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    resized = cv2.resize(gray, (96, 96)).astype(np.float32)
    mean = float(np.mean(resized))
    std = float(np.std(resized)) or 1.0
    vec = ((resized - mean) / std).flatten()
    norm = float(np.linalg.norm(vec)) or 1.0
    return vec / norm


def cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    denom = float(np.linalg.norm(a) * np.linalg.norm(b)) or 1.0
    return max(0.0, float(np.dot(a, b) / denom))


@app.get("/health")
def health():
    engine_name = (
        "yakhyo/uniface (RetinaFace + ArcFace)"
        if recognizer is not None
        else "yakhyo/uniface (RetinaFace)"
    )
    return {"status": "ok", "engine": engine_name}


@app.post("/verify-face")
def verify_face(req: VerifyFaceRequest):
    try:
        frame = decode_image(req.image_base64)
        if frame is None:
            raise HTTPException(status_code=400, detail="Imagem inválida")

        faces = detector.detect(frame)
        if not faces or len(faces) == 0:
            return {
                "face_detected": False,
                "multiple_faces": False,
                "confidence": 0.0,
                "faces_count": 0,
                "match": False,
            }

        if len(faces) > 1:
            return {
                "face_detected": True,
                "multiple_faces": True,
                "confidence": 0.0,
                "faces_count": len(faces),
                "match": False,
            }

        melhor = max(faces, key=get_face_conf)
        conf = get_face_conf(melhor)

        match = True
        similarity = conf

        if req.reference_image_base64:
            ref_frame = decode_image(req.reference_image_base64)
            if ref_frame is None:
                raise HTTPException(status_code=400, detail="Imagem de referência inválida")

            ref_faces = detector.detect(ref_frame)
            ref_flip = cv2.flip(ref_frame, 1)
            ref_flip_faces = detector.detect(ref_flip)

            if (not ref_faces or len(ref_faces) == 0) and (not ref_flip_faces or len(ref_flip_faces) == 0):
                return {
                    "face_detected": True,
                    "multiple_faces": False,
                    "confidence": round(conf, 4),
                    "faces_count": 1,
                    "match": False,
                    "similarity": 0.0,
                }

            cap_frames = [(frame, melhor)]
            for extra_b64 in (req.extra_frames_base64 or [])[:3]:
                extra_img = decode_image(extra_b64)
                if extra_img is not None:
                    extra_faces = detector.detect(extra_img)
                    if extra_faces and len(extra_faces) == 1:
                        cap_frames.append((extra_img, extra_faces[0]))

            if recognizer is not None:
                ref_embeddings: list[np.ndarray] = []
                if ref_faces:
                    ref_best = max(ref_faces, key=get_face_conf)
                    emb_ref = extract_arcface_embedding(ref_frame, ref_best)
                    if emb_ref is not None:
                        ref_embeddings.append(emb_ref)
                if ref_flip_faces:
                    ref_flip_best = max(ref_flip_faces, key=get_face_conf)
                    emb_ref_flip = extract_arcface_embedding(ref_flip, ref_flip_best)
                    if emb_ref_flip is not None:
                        ref_embeddings.append(emb_ref_flip)

                cap_embeddings = [
                    emb
                    for img_c, face_c in cap_frames
                    if (emb := extract_arcface_embedding(img_c, face_c)) is not None
                ]

                if not ref_embeddings or not cap_embeddings:
                    similarity = 0.0
                    match = False
                else:
                    centroid = np.mean(cap_embeddings, axis=0)
                    centroid_norm = float(np.linalg.norm(centroid)) or 1.0
                    centroid = centroid / centroid_norm

                    sims = sorted(
                        [
                            max(cosine_sim(emb, ref_e) for ref_e in ref_embeddings)
                            for emb in cap_embeddings
                        ],
                        reverse=True,
                    )
                    sim_centroid = max(cosine_sim(centroid, ref_e) for ref_e in ref_embeddings)
                    second_best = sims[1] if len(sims) >= 2 else sims[0]
                    similarity = max(sim_centroid, second_best)
                    match = similarity >= ARCFACE_THRESHOLD
            else:
                ref_best = max(ref_faces or ref_flip_faces, key=get_face_conf)
                ref_img_used = ref_frame if ref_faces else ref_flip
                vec_cap = extract_fallback_crop(frame, melhor)
                vec_ref = extract_fallback_crop(ref_img_used, ref_best)
                vec_cap_flip = np.fliplr(vec_cap.reshape(96, 96)).flatten()
                similarity = max(cosine_sim(vec_cap, vec_ref), cosine_sim(vec_cap_flip, vec_ref))
                match = similarity >= 0.35

        return {
            "face_detected": True,
            "multiple_faces": False,
            "confidence": round(conf, 4),
            "faces_count": 1,
            "match": match,
            "similarity": round(similarity, 4),
            "engine": "ArcFace" if recognizer is not None else "RetinaFace",
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
