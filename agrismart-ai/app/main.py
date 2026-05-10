from __future__ import annotations

import io
import time
from pathlib import Path

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .bcs_video import BCSVideoAnalyzer
from .config import (
    ALLOWED_ORIGINS,
    ANIMAL_CLASSIFIER_PATH,
    BCS_MODEL_PATH,
    BCS_UPLOAD_DIR,
    BCS_VIDEO_DIR,
    DISEASE_CLASSIFIER_PATH,
    DISEASE_LABELS_PATH,
    FERTILIZER_DATA_PATH,
    FERTILIZER_ENCODERS_PATH,
    FERTILIZER_MODEL_PATH,
    MODEL_PATH,
    MULTITASK_LABEL_MAP_PATH,
    MULTITASK_MODEL_PATH,
    PLANT_CLASSIFIER_PATH,
    PLANT_LABELS_PATH,
    SEGMENTATION_MODEL_DIR,
)
from .fertilizer import FertilizerRecommender
from .model_loader import channel_stats, load_unet_multi_model, preprocess_input, run_prediction
from .plant_disease import PlantDiseaseService
from .schemas import (
    FertilizerRecommendRequest,
    PredictRequest,
    PredictResponse,
    TilePredictRequest,
    TilePredictResponse,
)

app = FastAPI(
    title="AgriSmart AI Inference API",
    description="FastAPI deployment for u-net_multi_final.h5 (NDVI, NDWI, Soil Health)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/media", StaticFiles(directory=str(BCS_VIDEO_DIR.parent)), name="media")


@app.on_event("startup")
def startup_load_model() -> None:
    if not Path(MODEL_PATH).exists():
        raise RuntimeError(f"Model file not found: {MODEL_PATH}")

    loaded = load_unet_multi_model(str(MODEL_PATH))
    app.state.model = loaded.model
    app.state.input_shape = loaded.input_shape


@app.get("/health")
def health() -> dict:
    model = getattr(app.state, "model", None)
    return {
        "status": "ok" if model is not None else "not_ready",
        "model_path": str(MODEL_PATH),
        "bcs_model_path": str(BCS_MODEL_PATH),
        "plant_model_path": str(PLANT_CLASSIFIER_PATH),
        "disease_model_path": str(DISEASE_CLASSIFIER_PATH),
        "plant_labels_path": str(PLANT_LABELS_PATH),
        "disease_labels_path": str(DISEASE_LABELS_PATH),
        "segmentation_model_dir": str(SEGMENTATION_MODEL_DIR),
        "animal_classifier_path": str(ANIMAL_CLASSIFIER_PATH),
        "multitask_model_path": str(MULTITASK_MODEL_PATH),
        "multitask_label_map_path": str(MULTITASK_LABEL_MAP_PATH),
        "fertilizer_model_path": str(FERTILIZER_MODEL_PATH),
        "fertilizer_encoders_path": str(FERTILIZER_ENCODERS_PATH),
        "fertilizer_data_path": str(FERTILIZER_DATA_PATH),
        "bcs_model_exists": Path(BCS_MODEL_PATH).exists(),
        "plant_model_exists": Path(PLANT_CLASSIFIER_PATH).exists(),
        "disease_model_exists": Path(DISEASE_CLASSIFIER_PATH).exists(),
        "plant_labels_exist": Path(PLANT_LABELS_PATH).exists(),
        "disease_labels_exist": Path(DISEASE_LABELS_PATH).exists(),
        "segmentation_model_exists": Path(SEGMENTATION_MODEL_DIR).exists(),
        "animal_classifier_exists": Path(ANIMAL_CLASSIFIER_PATH).exists(),
        "multitask_model_exists": Path(MULTITASK_MODEL_PATH).exists(),
        "multitask_label_map_exists": Path(MULTITASK_LABEL_MAP_PATH).exists(),
        "fertilizer_model_exists": Path(FERTILIZER_MODEL_PATH).exists(),
        "fertilizer_encoders_exists": Path(FERTILIZER_ENCODERS_PATH).exists(),
        "fertilizer_data_exists": Path(FERTILIZER_DATA_PATH).exists(),
        "model_loaded": model is not None,
        "expected_input_shape": list(getattr(app.state, "input_shape", [])),
        "outputs": ["ndvi", "ndwi", "soil"],
    }


def _get_bcs_analyzer(detector_model: str = "models/yolov8n.pt") -> BCSVideoAnalyzer:
    cache = getattr(app.state, "bcs_analyzers", None)
    if cache is None:
        cache = {}
        app.state.bcs_analyzers = cache

    key = "|".join(
        [
            detector_model,
            str(BCS_MODEL_PATH),
            str(ANIMAL_CLASSIFIER_PATH),
            str(MULTITASK_MODEL_PATH),
            str(MULTITASK_LABEL_MAP_PATH),
        ]
    )
    if key in cache:
        return cache[key]

    if not Path(BCS_MODEL_PATH).exists():
        raise HTTPException(status_code=500, detail=f"BCS model file not found: {BCS_MODEL_PATH}")

    try:
        analyzer = BCSVideoAnalyzer(
            BCS_MODEL_PATH,
            detector_model=detector_model,
            animal_classifier_path=ANIMAL_CLASSIFIER_PATH,
            multitask_model_path=MULTITASK_MODEL_PATH,
            multitask_label_map_path=MULTITASK_LABEL_MAP_PATH,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not load BCS video analyzer: {exc}") from exc

    cache[key] = analyzer
    return analyzer


def _get_fertilizer_recommender() -> FertilizerRecommender:
    cached = getattr(app.state, "fertilizer_recommender", None)
    if cached is not None:
        return cached

    try:
        recommender = FertilizerRecommender(
            model_path=FERTILIZER_MODEL_PATH,
            encoders_path=FERTILIZER_ENCODERS_PATH,
            data_path=FERTILIZER_DATA_PATH,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not load fertilizer recommender: {exc}") from exc

    app.state.fertilizer_recommender = recommender
    return recommender


def _get_plant_disease_service() -> PlantDiseaseService:
    cached = getattr(app.state, "plant_disease_service", None)
    if cached is not None:
        plant_labels_ready = bool(getattr(cached, "plant_labels", None)) or not PLANT_LABELS_PATH.exists()
        disease_labels_ready = bool(getattr(cached, "disease_labels", None)) or not DISEASE_LABELS_PATH.exists()
        segmentation_ready = (
            not getattr(cached, "prefer_segmentation", False)
            or bool(getattr(cached, "segmentation_model", None))
            or not SEGMENTATION_MODEL_DIR.exists()
        )
        if plant_labels_ready and disease_labels_ready and segmentation_ready:
            return cached

    try:
        service = PlantDiseaseService(
            plant_model_path=PLANT_CLASSIFIER_PATH,
            disease_model_path=DISEASE_CLASSIFIER_PATH,
            plant_labels_path=PLANT_LABELS_PATH,
            disease_labels_path=DISEASE_LABELS_PATH,
            segmentation_model_dir=SEGMENTATION_MODEL_DIR,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not load plant disease models: {exc}") from exc

    app.state.plant_disease_service = service
    return service


@app.get("/fertilizer/meta")
def fertilizer_meta() -> dict:
    recommender = _get_fertilizer_recommender()
    meta = recommender.get_meta()
    return {
        "status": "ok",
        "model_path": str(FERTILIZER_MODEL_PATH),
        "encoders_path": str(FERTILIZER_ENCODERS_PATH),
        "data_path": str(FERTILIZER_DATA_PATH),
        "model_exists": FERTILIZER_MODEL_PATH.exists(),
        "encoders_exists": FERTILIZER_ENCODERS_PATH.exists(),
        "data_exists": FERTILIZER_DATA_PATH.exists(),
        **meta,
    }


@app.post("/fertilizer/recommend")
def fertilizer_recommend(payload: FertilizerRecommendRequest) -> dict:
    try:
        recommender = _get_fertilizer_recommender()
        recommendation = recommender.recommend(payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Fertilizer recommendation failed: {exc}") from exc

    return {
        "status": "ok",
        "recommendation": recommendation,
        "pipeline": {
            "model_path": str(FERTILIZER_MODEL_PATH),
            "encoders_path": str(FERTILIZER_ENCODERS_PATH),
            "data_path": str(FERTILIZER_DATA_PATH),
        },
    }


@app.post("/plant-disease/predict")
async def plant_disease_predict(image: UploadFile = File(...)) -> dict:
    if not image:
        raise HTTPException(status_code=400, detail="Image file is required")

    try:
        payload = await image.read()
        if not payload:
            raise ValueError("Empty image upload")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not read image: {exc}") from exc

    service = _get_plant_disease_service()
    result = service.predict(payload)
    return {
        "status": "ok",
        "filename": image.filename,
        **result,
    }


@app.post("/bcs/video/infer")
async def infer_bcs_video(
    request: Request,
    video: UploadFile = File(...),
    question: str = Form(""),
    frame_stride: int = Form(10),
    detector_model: str = Form("models/yolov8n.pt"),
    conf: float = Form(0.40),
    iou: float = Form(0.5),
    animal_refresh_frames: int = Form(0),
    cow_refresh_frames: int = Form(0),
) -> dict:
    extension = Path(video.filename or "input.mp4").suffix.lower()
    if extension not in {".mp4", ".mov", ".avi", ".mkv", ".webm"}:
        raise HTTPException(status_code=400, detail="Unsupported video format")

    timestamp = int(time.time() * 1000)
    input_name = f"input_{timestamp}{extension}"
    output_name = f"annotated_{timestamp}.mp4"
    input_path = BCS_UPLOAD_DIR / input_name
    output_path = BCS_VIDEO_DIR / output_name

    try:
        content = await video.read()
        input_path.write_bytes(content)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not store uploaded video: {exc}") from exc

    try:
        analyzer = _get_bcs_analyzer(detector_model=detector_model)
        summary = analyzer.analyze_video(
            input_video_path=input_path,
            output_video_path=output_path,
            frame_stride=max(1, int(frame_stride)),
            conf=float(conf),
            iou=float(iou),
            animal_refresh_frames=(int(animal_refresh_frames) if int(animal_refresh_frames) > 0 else None),
            cow_refresh_frames=(int(cow_refresh_frames) if int(cow_refresh_frames) > 0 else None),
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Video inference failed: {exc}") from exc

    base_url = str(request.base_url).rstrip("/")
    video_url = f"{base_url}/media/videos/{output_name}"

    return {
        "status": "ok",
        "question": question,
        "video_url": video_url,
        "video_path": str(output_path),
        "summary": summary,
        "detector": detector_model,
        "classifier": "animal:efficientnet_b3 | cow_multitask:densenet121 | fallback_bcs:vit_small_patch16_224",
        "pipeline": {
            "animal_classifier_path": str(ANIMAL_CLASSIFIER_PATH),
            "multitask_model_path": str(MULTITASK_MODEL_PATH),
            "multitask_label_map_path": str(MULTITASK_LABEL_MAP_PATH),
            "fallback_bcs_model_path": str(BCS_MODEL_PATH),
        },
    }


@app.post("/predict", response_model=PredictResponse)
def predict_json(payload: PredictRequest) -> PredictResponse:
    try:
        raw = np.asarray(payload.patch, dtype=np.float32)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid patch payload: {exc}") from exc

    return _predict_from_array(raw, payload.return_maps)


@app.post("/predict/npy", response_model=PredictResponse)
async def predict_npy(file: UploadFile = File(...), return_maps: bool = True) -> PredictResponse:
    if not file.filename.lower().endswith(".npy"):
        raise HTTPException(status_code=400, detail="Only .npy files are supported.")

    try:
        content = await file.read()
        raw = np.load(io.BytesIO(content), allow_pickle=False)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not read .npy file: {exc}") from exc

    return _predict_from_array(raw, return_maps)


def _predict_from_array(raw: np.ndarray, return_maps: bool) -> PredictResponse:
    model = app.state.model
    expected = app.state.input_shape

    try:
        x = preprocess_input(raw, expected)
        pred = run_prediction(model, x)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction failed: {exc}") from exc

    first = pred[0]
    ndvi = first[..., 0]
    ndwi = first[..., 1]
    soil = first[..., 2]

    return PredictResponse(
        model_name="u-net_multi_final.h5",
        input_shape=list(x.shape),
        output_shape=list(pred.shape),
        channels=["ndvi", "ndwi", "soil"],
        ndvi_stats=channel_stats(ndvi),
        ndwi_stats=channel_stats(ndwi),
        soil_stats=channel_stats(soil),
        prediction=first.tolist() if return_maps else None,
        message=None if return_maps else "Set return_maps=true to receive full prediction maps.",
    )


@app.post("/predict/tiled", response_model=TilePredictResponse)
def predict_tiled(payload: TilePredictRequest) -> TilePredictResponse:
    """
    Predict across multiple tiles and stitch them together.
    Expects a list of tiles with their patch data and coordinates.
    """
    try:
        if not payload.tiles or len(payload.tiles) == 0:
            raise HTTPException(status_code=400, detail="At least one tile required")

        model = app.state.model
        expected = app.state.input_shape

        print(f"[Tiled Predict] Processing {len(payload.tiles)} tiles")

        # Process each tile and collect predictions
        predictions_list = []
        tile_coords = []

        for idx, tile in enumerate(payload.tiles):
            try:
                raw = np.asarray(tile['patch'], dtype=np.float32)
                x = preprocess_input(raw, expected)
                pred = run_prediction(model, x)
                predictions_list.append(pred[0])  # [256, 256, 3]
                tile_coords.append({
                    'row': tile.get('row'),
                    'col': tile.get('col'),
                    'bounds': tile.get('bounds')
                })
                print(f"[Tiled Predict] Tile {idx}: shape {pred[0].shape}, ndvi range [{pred[0][...,0].min():.3f}, {pred[0][...,0].max():.3f}]")
            except Exception as e:
                print(f"[Tiled Predict] Tile {idx} error: {e}")
                raise

        if not predictions_list:
            raise HTTPException(status_code=500, detail="No tiles processed successfully")

        # Calculate grid dimensions
        tile_rows = max(c['row'] for c in tile_coords) + 1 if tile_coords else 1
        tile_cols = max(c['col'] for c in tile_coords) + 1 if tile_coords else 1
        tile_size = 256
        overlap = 32  # overlap between adjacent tiles for blending

        # Create output canvas
        canvas_h = (tile_rows - 1) * (tile_size - overlap) + tile_size
        canvas_w = (tile_cols - 1) * (tile_size - overlap) + tile_size
        stitched = np.zeros((canvas_h, canvas_w, 3), dtype=np.float32)
        weight_map = np.zeros((canvas_h, canvas_w), dtype=np.float32)

        print(f"[Tiled Predict] Grid: {tile_rows}x{tile_cols}, Canvas: {canvas_h}x{canvas_w}")

        # Place tiles with blending
        for idx, pred in enumerate(predictions_list):
            coord = tile_coords[idx]
            row, col = coord['row'], coord['col']
            y_start = row * (tile_size - overlap)
            x_start = col * (tile_size - overlap)

            # Create gaussian blend weights for smooth stitching
            blend = np.ones((tile_size, tile_size), dtype=np.float32)
            sigma = tile_size / 6
            yy, xx = np.ogrid[0:tile_size, 0:tile_size]
            blend *= np.exp(-((yy - tile_size/2)**2 + (xx - tile_size/2)**2) / (2 * sigma**2))

            # Add to stitched prediction with weighting
            y_end = min(y_start + tile_size, canvas_h)
            x_end = min(x_start + tile_size, canvas_w)
            th = y_end - y_start
            tw = x_end - x_start

            stitched[y_start:y_end, x_start:x_end] += pred[:th, :tw] * blend[:th, :tw, np.newaxis]
            weight_map[y_start:y_end, x_start:x_end] += blend[:th, :tw]

        # Normalize by weight map
        weight_map = np.maximum(weight_map, 1e-6)
        stitched = stitched / weight_map[..., np.newaxis]
        
        # Ensure values are in valid 0-1 range (clip after stitching)
        stitched = np.clip(stitched, 0.0, 1.0)

        # Compute stats
        ndvi = stitched[..., 0]
        ndwi = stitched[..., 1]
        soil = stitched[..., 2]

        print(f"[Tiled Predict] Stitched shape: {stitched.shape}")
        print(f"[Tiled Predict] NDVI range: [{ndvi.min():.3f}, {ndvi.max():.3f}], mean: {ndvi.mean():.3f}")
        print(f"[Tiled Predict] NDWI range: [{ndwi.min():.3f}, {ndwi.max():.3f}], mean: {ndwi.mean():.3f}")
        print(f"[Tiled Predict] Soil range: [{soil.min():.3f}, {soil.max():.3f}], mean: {soil.mean():.3f}")

        # Get field bounds
        field_bounds = {
            'min_lat': min(p[0] for p in (payload.field_polygon or [(0, 0)])),
            'max_lat': max(p[0] for p in (payload.field_polygon or [(0, 0)])),
            'min_lon': min(p[1] for p in (payload.field_polygon or [(0, 0)])),
            'max_lon': max(p[1] for p in (payload.field_polygon or [(0, 0)])),
        }

        return TilePredictResponse(
            model_name="u-net_multi_final.h5",
            field_bounds=field_bounds,
            tile_count=len(predictions_list),
            tile_size=tile_size,
            ndvi_stats=channel_stats(ndvi),
            ndwi_stats=channel_stats(ndwi),
            soil_stats=channel_stats(soil),
            full_prediction=stitched.tolist() if payload.return_maps else None,
            message=None if payload.return_maps else "Set return_maps=true to receive full prediction",
        )

    except HTTPException:
        raise
    except Exception as exc:
        print(f"[Tiled Predict] Error: {exc}")
        raise HTTPException(status_code=500, detail=f"Tiled prediction failed: {exc}") from exc
