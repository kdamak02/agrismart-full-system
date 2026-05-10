from pydantic import BaseModel, Field
from typing import Any, List, Optional, Tuple


class PredictRequest(BaseModel):
    patch: Any = Field(..., description="Satellite patch array with shape (H, W, C) or (N, H, W, C)")
    return_maps: bool = True


class TilePredictRequest(BaseModel):
    """Request for tiled prediction across a field"""
    tiles: List[dict] = Field(..., description="List of tiles with patch data and coordinates")
    field_polygon: Optional[List[Tuple[float, float]]] = Field(None, description="Field polygon coordinates")
    return_maps: bool = True


class PredictionStats(BaseModel):
    min: float
    max: float
    mean: float


class PredictResponse(BaseModel):
    model_name: str
    input_shape: List[int]
    output_shape: List[int]
    channels: List[str]
    ndvi_stats: PredictionStats
    ndwi_stats: PredictionStats
    soil_stats: PredictionStats
    prediction: List[List[List[float]]] | None = None
    message: str | None = None


class TilePredictResponse(BaseModel):
    """Response for tiled prediction"""
    model_name: str
    field_bounds: dict  # {min_lat, max_lat, min_lon, max_lon}
    tile_count: int
    tile_size: int
    ndvi_stats: PredictionStats
    ndwi_stats: PredictionStats
    soil_stats: PredictionStats
    full_prediction: List[List[List[float]]] | None = None  # stitched full field
    message: str | None = None


class FertilizerRecommendRequest(BaseModel):
    crop_type: str
    region: str
    governorate: str
    soil_type: str
    soil_n: float
    soil_p: float
    soil_k: float
    temperature: float | None = None
    humidity: float | None = None
    moisture: float | None = None
    area_hectares: float = 1.0
