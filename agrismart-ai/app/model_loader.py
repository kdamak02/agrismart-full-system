from __future__ import annotations

from dataclasses import dataclass
from typing import Tuple

import numpy as np
import tensorflow as tf


@dataclass
class LoadedModel:
    model: tf.keras.Model
    input_shape: Tuple[int, int, int]


def load_unet_multi_model(model_path: str) -> LoadedModel:
    model = tf.keras.models.load_model(model_path, compile=False)
    shape = model.input_shape

    if len(shape) != 4:
        raise ValueError(f"Unexpected model input shape: {shape}")

    _, height, width, channels = shape
    return LoadedModel(model=model, input_shape=(int(height), int(width), int(channels)))


def _ensure_batch(x: np.ndarray) -> np.ndarray:
    if x.ndim == 3:
        return np.expand_dims(x, axis=0)
    if x.ndim == 4:
        return x
    raise ValueError(f"Input must be 3D or 4D array, got shape {x.shape}")


def _normalize(x: np.ndarray) -> np.ndarray:
    x = x.astype(np.float32)
    if np.max(x) > 1.0:
        x = x / 10000.0
    x = np.nan_to_num(x, nan=0.0, posinf=0.0, neginf=0.0)
    return np.clip(x, 0.0, 1.0)


def preprocess_input(raw: np.ndarray, expected_shape: Tuple[int, int, int]) -> np.ndarray:
    expected_h, expected_w, expected_c = expected_shape

    x = _ensure_batch(np.asarray(raw))

    if x.shape[1] != expected_h or x.shape[2] != expected_w:
        raise ValueError(
            f"Invalid spatial shape {x.shape[1:3]}. Expected ({expected_h}, {expected_w})."
        )

    in_channels = x.shape[-1]
    if in_channels < expected_c:
        raise ValueError(
            f"Input has {in_channels} channels, but model expects {expected_c}."
        )

    if in_channels > expected_c:
        x = x[..., :expected_c]

    return _normalize(x)


def run_prediction(model: tf.keras.Model, x: np.ndarray) -> np.ndarray:
    pred = model.predict(x, verbose=0)
    pred = np.nan_to_num(pred, nan=0.0, posinf=1.0, neginf=0.0)
    return np.clip(pred.astype(np.float32), 0.0, 1.0)


def channel_stats(arr: np.ndarray) -> dict:
    return {
        "min": float(np.min(arr)),
        "max": float(np.max(arr)),
        "mean": float(np.mean(arr)),
    }
