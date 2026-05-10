from pathlib import Path
import os

BASE_DIR = Path(__file__).resolve().parent.parent

MODEL_PATH = Path(
    os.getenv("MODEL_PATH", str(BASE_DIR / "models" / "crop planning" / "u-net_multi_final.h5"))
).resolve()

BCS_MODEL_PATH = Path(
    os.getenv("BCS_MODEL_PATH", str(BASE_DIR / "models" / "lifestock" / "best_bcs_model_vision_transformer.pt"))
).resolve()

ANIMAL_CLASSIFIER_PATH = Path(
    os.getenv(
        "ANIMAL_CLASSIFIER_PATH",
        str(BASE_DIR / "models" / "lifestock" / "cattle_breed_results" / "efficientnet_classifier_production.pt"),
    )
).resolve()

MULTITASK_MODEL_PATH = Path(
    os.getenv(
        "MULTITASK_MODEL_PATH",
        str(BASE_DIR / "models" / "lifestock" / "results_multitask" / "best_densenet.pt"),
    )
).resolve()

MULTITASK_LABEL_MAP_PATH = Path(
    os.getenv(
        "MULTITASK_LABEL_MAP_PATH",
        str(BASE_DIR / "models" / "lifestock" / "results_multitask" / "multitask_label_mappings.json"),
    )
).resolve()

FERTILIZER_MODEL_PATH = Path(
    os.getenv(
        "FERTILIZER_MODEL_PATH",
        str(BASE_DIR / "models" / "lifestock" / "fertilizers" / "outputs" / "fertilizer_model.pkl"),
    )
).resolve()

FERTILIZER_ENCODERS_PATH = Path(
    os.getenv(
        "FERTILIZER_ENCODERS_PATH",
        str(BASE_DIR / "models" / "lifestock" / "fertilizers" / "outputs" / "label_encoders.pkl"),
    )
).resolve()

FERTILIZER_DATA_PATH = Path(
    os.getenv(
        "FERTILIZER_DATA_PATH",
        str(BASE_DIR / "models" / "lifestock" / "fertilizers" / "outputs" / "Tunisia_Fertilizer_Clean.csv"),
    )
).resolve()

PLANT_CLASSIFIER_PATH = Path(
    os.getenv(
        "PLANT_CLASSIFIER_PATH",
        str(BASE_DIR / "models" / "plant deseases" / "plant_classifier_final.keras"),
    )
).resolve()

DISEASE_CLASSIFIER_PATH = Path(
    os.getenv(
        "DISEASE_CLASSIFIER_PATH",
        str(BASE_DIR / "models" / "plant deseases" / "disease_classifier_final.keras"),
    )
).resolve()

PLANT_LABELS_PATH = Path(
    os.getenv(
        "PLANT_LABELS_PATH",
        str(BASE_DIR / "models" / "plant deseases" / "plant_labels.json"),
    )
).resolve()

DISEASE_LABELS_PATH = Path(
    os.getenv(
        "DISEASE_LABELS_PATH",
        str(BASE_DIR / "models" / "plant deseases" / "disease_labels.json"),
    )
).resolve()

def _first_existing_path(*paths: Path) -> Path:
    for path in paths:
        if path.exists():
            return path
    return paths[0]


SEGMENTATION_MODEL_DIR = Path(
    os.getenv(
        "SEGMENTATION_MODEL_DIR",
        str(
            _first_existing_path(
                BASE_DIR / "models" / "plant deseases" / "segformer-plantleafdisease-DEC",
                BASE_DIR.parent / "models" / "plant deseases" / "segformer-plantleafdisease-DEC",
            )
        ),
    )
).resolve()

BCS_OUTPUT_DIR = Path(
    os.getenv("BCS_OUTPUT_DIR", str(BASE_DIR / "outputs"))
).resolve()
BCS_UPLOAD_DIR = BCS_OUTPUT_DIR / "uploads"
BCS_VIDEO_DIR = BCS_OUTPUT_DIR / "videos"
BCS_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
BCS_VIDEO_DIR.mkdir(parents=True, exist_ok=True)

API_HOST = os.getenv("API_HOST", "0.0.0.0")
API_PORT = int(os.getenv("API_PORT", "8000"))

APP_ENV = os.getenv("APP_ENV", os.getenv("ENV", "development")).lower()
DEFAULT_ALLOWED_ORIGINS = (
    "" if APP_ENV == "production" else "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5175,http://127.0.0.1:5175"
)
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", DEFAULT_ALLOWED_ORIGINS).split(",")
    if origin.strip()
]
