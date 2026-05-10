# AgriSmart AI FastAPI Inference

Deploys `u-net_multi_final.h5` for multi-task prediction:
- `ndvi` (vegetation)
- `ndwi` (water)
- `soil` (soil health)

## 1) Setup

```bash
# From the repo root
python -m venv .venv
# Windows
.venv\Scripts\activate
pip install -r requirements.txt
```

## 2) Configure environment

Copy `.env.example` to `.env` and adjust values if needed.

Default model path points to:
`models/crop planning/u-net_multi_final.h5`

BCS video inference defaults:
- `BCS_MODEL_PATH=models/lifestock/best_bcs_model_vision_transformer.pt`
- `BCS_OUTPUT_DIR=outputs`
- `YOLO detector weights=models/yolov8n.pt`

## 3) Run API

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## 4) Endpoints

- `GET /health`
- `POST /predict` (JSON)
- `POST /predict/npy` (`.npy` upload)
- `POST /plant-disease/predict` (image upload, returns heatmap overlay)

## 5) JSON request example

```json
{
  "patch": [[[0.1, 0.2, 0.3, 0.4, 0.5], "..." ]],
  "return_maps": true
}
```

Input must be shape `(256, 256, C)` or `(N, 256, 256, C)` where `C >= model_channels`. If `C` is larger, extra channels are trimmed.

Normalization follows notebook training logic:
- if max value > 1 → divide by `10000`
- clip to `[0, 1]`
- replace NaN/Inf with finite values
# agrismart-ai
