from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import base64
import cv2
import numpy as np
from uniface import RetinaFace

app = FastAPI(title="SEMEC Capivari - UniFace Biometria API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Carrega detector facial leve e preciso do repositório yakhyo/uniface (ONNX)
detector = RetinaFace()


class VerifyFaceRequest(BaseModel):
    image_base64: str
    reference_image_base64: str | None = None
    cpf: str
    nome: str


def decode_image(b64: str):
    raw = b64.split(",")[-1]
    img_bytes = base64.b64decode(raw)
    np_arr = np.frombuffer(img_bytes, np.uint8)
    return cv2.imdecode(np_arr, cv2.IMREAD_COLOR)


def extract_face_crop(frame, face_obj):
    h, w = frame.shape[:2]
    bbox = getattr(face_obj, "bbox", None)
    if bbox is None and isinstance(face_obj, (list, tuple, np.ndarray)) and len(face_obj) >= 4:
        bbox = face_obj[:4]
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
    return (resized - mean) / std


@app.get("/health")
def health():
    return {"status": "ok", "engine": "yakhyo/uniface"}


@app.post("/verify-face")
def verify_face(req: VerifyFaceRequest):
    try:
        frame = decode_image(req.image_base64)
        if frame is None:
            raise HTTPException(status_code=400, detail="Imagem inválida")

        faces = detector.detect(frame)
        if not faces or len(faces) == 0:
            return {"face_detected": False, "confidence": 0.0, "faces_count": 0, "match": False}

        melhor = max(faces, key=lambda f: float(f.confidence if hasattr(f, "confidence") else f[4]))
        conf = float(melhor.confidence if hasattr(melhor, "confidence") else melhor[4])

        match = True
        similarity = conf

        if req.reference_image_base64:
            ref_frame = decode_image(req.reference_image_base64)
            if ref_frame is None:
                raise HTTPException(status_code=400, detail="Imagem de referência inválida")
            ref_faces = detector.detect(ref_frame)
            if not ref_faces or len(ref_faces) == 0:
                return {
                    "face_detected": True,
                    "confidence": round(conf, 4),
                    "faces_count": len(faces),
                    "match": False,
                    "similarity": 0.0,
                }
            ref_melhor = max(ref_faces, key=lambda f: float(f.confidence if hasattr(f, "confidence") else f[4]))
            vec_cap = extract_face_crop(frame, melhor).flatten()
            vec_ref = extract_face_crop(ref_frame, ref_melhor).flatten()
            denom = float(np.linalg.norm(vec_cap) * np.linalg.norm(vec_ref)) or 1.0
            sim_direct = float(np.dot(vec_cap, vec_ref) / denom)
            vec_cap_flip = np.fliplr(vec_cap.reshape(96, 96)).flatten()
            sim_flip = float(np.dot(vec_cap_flip, vec_ref) / denom)
            similarity = max(0.0, max(sim_direct, sim_flip))
            match = similarity >= 0.35

        return {
            "face_detected": True,
            "confidence": round(conf, 4),
            "faces_count": len(faces),
            "match": match,
            "similarity": round(similarity, 4),
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
