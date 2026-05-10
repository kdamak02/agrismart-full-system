from __future__ import annotations

import base64
import io
import json
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
import tensorflow as tf
import torch
from PIL import Image
from transformers import SegformerForSemanticSegmentation, SegformerImageProcessor

logger = logging.getLogger(__name__)

DEFAULT_IMAGE_SIZE = (224, 224)
DEFAULT_HEATMAP_ALPHA = 0.68
DEFAULT_HEATMAP_FOCUS_PERCENTILE = 72.0
DEFAULT_SEGMENTATION_ALPHA = 0.55
DEFAULT_HEATMAP_MIN_VISIBLE = 0.05
DEFAULT_VISUALIZATION_MAX_SIDE = 900


def _load_labels(path: Path) -> Optional[List[str]]:
    if not path.exists():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None

    if isinstance(raw, list):
        return [str(item) for item in raw]
    if isinstance(raw, dict):
        for key in ("labels", "classes"):
            value = raw.get(key)
            if isinstance(value, list):
                return [str(item) for item in value]
    return None


def _prepare_image(image: Image.Image, size: Tuple[int, int]) -> np.ndarray:
    rgb = image.convert("RGB")
    resized = rgb.resize(size)
    array = np.asarray(resized, dtype=np.float32) / 255.0
    return array


def _encode_png(image_rgb: np.ndarray) -> str:
    if image_rgb.dtype != np.uint8:
        image_rgb = np.clip(image_rgb, 0, 255).astype(np.uint8)
    image = Image.fromarray(image_rgb)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def _encode_rgba_png(image_rgba: np.ndarray) -> str:
    if image_rgba.dtype != np.uint8:
        image_rgba = np.clip(image_rgba, 0, 255).astype(np.uint8)
    image = Image.fromarray(image_rgba, mode="RGBA")
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def _encode_gray_heatmap(heatmap: np.ndarray) -> str:
    # heatmap expected in range [0,1]
    hm_uint8 = np.uint8(np.clip(heatmap, 0.0, 1.0) * 255)
    gray = np.stack([hm_uint8, hm_uint8, hm_uint8], axis=-1)
    return _encode_png(gray)


def _top_k(probs: np.ndarray, labels: Optional[List[str]], k: int = 3) -> List[Dict[str, Any]]:
    top_indices = np.argsort(probs)[::-1][:k]
    results: List[Dict[str, Any]] = []
    for idx in top_indices:
        label = labels[idx] if labels and idx < len(labels) else str(int(idx))
        results.append({
            "index": int(idx),
            "label": label,
            "confidence": float(probs[idx]),
        })
    return results


def _find_last_conv_layer(
    model: tf.keras.Model,
) -> Tuple[Optional[tf.keras.layers.Layer], Optional[tf.keras.Model]]:
    """Return (conv_layer, parent_submodel).

    ``parent_submodel`` is ``None`` when the conv layer is a direct child of
    ``model``; otherwise it is the immediate sub-model that contains it.
    Top-level Conv2D layers are preferred so that GradCAM model construction
    stays simple.
    """
    # Prefer a Conv2D that lives directly in the top-level model.
    for layer in reversed(model.layers):
        if isinstance(layer, tf.keras.layers.Conv2D):
            return layer, None

    # Fall back to the last Conv2D inside the first matching sub-model.
    for layer in reversed(model.layers):
        if isinstance(layer, tf.keras.Model):
            for sub_layer in reversed(layer.layers):
                if isinstance(sub_layer, tf.keras.layers.Conv2D):
                    return sub_layer, layer

    return None, None


def _build_gradcam_model(
    model: tf.keras.Model,
    conv_layer: tf.keras.layers.Layer,
    parent_submodel: Optional[tf.keras.Model],
) -> Optional[tf.keras.Model]:
    """Construct a Model that outputs (conv_layer_output, predictions).

    When ``conv_layer`` is nested inside ``parent_submodel`` we cannot pass
    ``conv_layer.output`` directly to the top-level ``Model(...)`` constructor
    because the tensor belongs to the sub-model's internal graph, not the
    top-level one.  Instead we:

    1. Build an *inner* model  ``parent_submodel.input → conv_layer.output``.
    2. Retrieve the tensor that flows *into* ``parent_submodel`` inside the
       top-level graph via ``_inbound_nodes``.
    3. Call the inner model on that tensor to produce a new tensor that IS
       part of the top-level graph.
    4. Build the final grad model from ``model.inputs`` to
       ``[new_conv_tensor, model.output]``.
    """
    if parent_submodel is None:
        # Simple case: conv layer is directly inside the top-level model.
        return tf.keras.models.Model(
            inputs=model.inputs,
            outputs=[conv_layer.output, model.output],
        )

    # ------------------------------------------------------------------ #
    # Nested case: conv_layer lives inside parent_submodel.               #
    # ------------------------------------------------------------------ #

    # Step 1 – inner model that extracts the conv output from the sub-model.
    try:
        inner_model = tf.keras.models.Model(
            inputs=parent_submodel.inputs,
            outputs=conv_layer.output,
        )
    except Exception as exc:
        logger.warning("GradCAM: could not build inner model from sub-model: %s", exc)
        return None

    # Step 2 – find the tensor(s) fed into parent_submodel within the
    # top-level graph using Keras inbound node information.
    inbound_nodes = getattr(parent_submodel, "_inbound_nodes", [])
    if not inbound_nodes:
        logger.warning(
            "GradCAM: parent sub-model '%s' has no inbound nodes in the "
            "top-level graph; cannot build grad model.",
            parent_submodel.name,
        )
        return None

    node = inbound_nodes[0]
    input_tensors = node.input_tensors
    if not isinstance(input_tensors, (list, tuple)):
        input_tensors = [input_tensors]

    # Step 3 – apply the inner model symbolically to get a tensor that
    # belongs to the top-level graph.
    try:
        submodel_input = input_tensors[0] if len(input_tensors) == 1 else input_tensors
        conv_tensor_in_top_graph = inner_model(submodel_input)
    except Exception as exc:
        logger.warning("GradCAM: failed to apply inner model on inbound tensor: %s", exc)
        return None

    # Step 4 – assemble the final grad model.
    try:
        return tf.keras.models.Model(
            inputs=model.inputs,
            outputs=[conv_tensor_in_top_graph, model.output],
        )
    except Exception as exc:
        logger.warning("GradCAM: could not build final grad model: %s", exc)
        return None


def _compute_gradcam(
    model: tf.keras.Model,
    image_tensor: np.ndarray,
    class_index: Optional[int] = None,
) -> Optional[np.ndarray]:
    conv_layer, parent_submodel = _find_last_conv_layer(model)
    if conv_layer is None:
        # Fallback: return normalized intensity map.
        fallback = np.mean(image_tensor[0], axis=-1)
        max_val = float(np.max(fallback))
        return fallback / (max_val + 1e-8) if max_val > 0 else fallback

    grad_model = _build_gradcam_model(model, conv_layer, parent_submodel)
    if grad_model is None:
        fallback = np.mean(image_tensor[0], axis=-1)
        max_val = float(np.max(fallback))
        return fallback / (max_val + 1e-8) if max_val > 0 else fallback

    try:
        with tf.GradientTape() as tape:
            conv_outputs, predictions = grad_model(image_tensor)
            if class_index is None:
                class_index = int(tf.argmax(predictions[0]))
            class_channel = predictions[:, class_index]

        grads = tape.gradient(class_channel, conv_outputs)
        conv_outputs = conv_outputs[0]
        if grads is None:
            # Fallback: use mean activation when gradients are unavailable.
            heatmap = tf.reduce_mean(conv_outputs, axis=-1)
        else:
            pooled_grads = tf.reduce_mean(grads, axis=(0, 1, 2))
            heatmap = tf.reduce_sum(conv_outputs * pooled_grads, axis=-1)
        heatmap = tf.maximum(heatmap, 0)
        max_val = tf.reduce_max(heatmap)
        heatmap = heatmap / (max_val + 1e-8)
        return heatmap.numpy()

    except Exception as exc:
        logger.warning("GradCAM computation failed: %s", exc)
        return None


def _compute_saliency(
    model: tf.keras.Model,
    image_tensor: np.ndarray,
    class_index: Optional[int] = None,
) -> Optional[np.ndarray]:
    try:
        input_tensor = tf.convert_to_tensor(image_tensor)
        with tf.GradientTape() as tape:
            tape.watch(input_tensor)
            predictions = model(input_tensor)
            if class_index is None:
                class_index = int(tf.argmax(predictions[0]))
            class_channel = predictions[:, class_index]

        grads = tape.gradient(class_channel, input_tensor)
        if grads is None:
            return None

        # Aggregate absolute gradients into a single-channel heatmap.
        heatmap = tf.reduce_mean(tf.abs(grads), axis=-1)
        heatmap = heatmap[0]
        max_val = tf.reduce_max(heatmap)
        heatmap = heatmap / (max_val + 1e-8)
        return heatmap.numpy()
    except Exception as exc:
        logger.warning("Saliency computation failed: %s", exc)
        return None


def _compute_lesion_map(image_rgb: np.ndarray) -> np.ndarray:
    """Estimate likely lesion spots from color + local texture cues.

    This map is model-agnostic and is fused with Grad-CAM to sharpen spot-level
    localization when CAM is diffuse.
    """
    img = image_rgb.astype(np.uint8)
    img_f = img.astype(np.float32) / 255.0

    # Brown/yellow lesion tendency in Lab space (higher a* and b* than healthy green).
    lab = cv2.cvtColor(img, cv2.COLOR_RGB2LAB).astype(np.float32)
    a = lab[:, :, 1] / 255.0
    b = lab[:, :, 2] / 255.0
    lesion_color = np.clip((a - 0.52) * 2.0 + (b - 0.55) * 1.6, 0.0, 1.0)

    # Small-spot emphasis from local contrast.
    gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255.0
    blur = cv2.GaussianBlur(gray, (0, 0), 2.0)
    local_contrast = np.abs(gray - blur)
    if float(local_contrast.max()) > 0:
        local_contrast = local_contrast / (float(local_contrast.max()) + 1e-8)

    # Top-hat morphology highlights bright small structures (spot-like blobs).
    lc_uint8 = np.uint8(np.clip(local_contrast, 0.0, 1.0) * 255)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    top_hat = cv2.morphologyEx(lc_uint8, cv2.MORPH_TOPHAT, kernel).astype(np.float32) / 255.0

    leaf_mask = _compute_leaf_mask(img)

    score = 0.45 * lesion_color + 0.35 * local_contrast + 0.20 * top_hat
    score = score * leaf_mask
    score = cv2.GaussianBlur(score, (0, 0), 0.9)
    max_val = float(score.max())
    if max_val > 0:
        score = score / (max_val + 1e-8)
    return np.clip(score, 0.0, 1.0)


def _resize_visualization_image(image_rgb: np.ndarray, max_side: int = DEFAULT_VISUALIZATION_MAX_SIDE) -> np.ndarray:
    height, width = image_rgb.shape[:2]
    longest = max(height, width)
    if longest <= max_side:
        return image_rgb

    scale = max_side / float(longest)
    next_width = max(1, int(round(width * scale)))
    next_height = max(1, int(round(height * scale)))
    return cv2.resize(image_rgb, (next_width, next_height), interpolation=cv2.INTER_AREA)


def _compute_leaf_mask(image_rgb: np.ndarray) -> np.ndarray:
    img = image_rgb.astype(np.uint8)
    img_f = img.astype(np.float32) / 255.0
    r = img_f[:, :, 0]
    g = img_f[:, :, 1]
    b_ch = img_f[:, :, 2]

    hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV)
    hue = hsv[:, :, 0]
    saturation = hsv[:, :, 1]
    value = hsv[:, :, 2]

    green_range = (hue >= 25) & (hue <= 95) & (saturation > 30) & (value > 35)
    vegetation_balance = (g > 0.16) & (g >= r * 0.72) & (g >= b_ch * 0.72)
    mask = (green_range | vegetation_balance).astype(np.uint8) * 255

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    mask = cv2.GaussianBlur(mask.astype(np.float32) / 255.0, (0, 0), 1.1)
    return np.clip(mask, 0.0, 1.0)


def _resize_heatmap(heatmap: np.ndarray, width: int, height: int) -> np.ndarray:
    resized = cv2.resize(heatmap.astype(np.float32), (width, height), interpolation=cv2.INTER_CUBIC)
    return np.clip(resized, 0.0, 1.0)


def _normalize_for_visual(heatmap: np.ndarray) -> np.ndarray:
    normalized = np.clip(heatmap.astype(np.float32), 0.0, 1.0)
    max_val = float(normalized.max()) if normalized.size else 0.0
    if max_val > 0:
        normalized = normalized / (max_val + 1e-8)
    return np.clip(normalized, 0.0, 1.0)


def _colorize_heatmap(heatmap: np.ndarray, width: int, height: int) -> np.ndarray:
    resized = _resize_heatmap(heatmap, width, height)
    normalized = _normalize_for_visual(resized)
    hm_uint8 = np.uint8(normalized * 255)
    colored_bgr = cv2.applyColorMap(hm_uint8, cv2.COLORMAP_JET)
    return cv2.cvtColor(colored_bgr, cv2.COLOR_BGR2RGB)


def _transparent_heatmap_layer(
    image_rgb: np.ndarray,
    heatmap: np.ndarray,
    alpha: float,
) -> np.ndarray:
    height, width = image_rgb.shape[:2]
    heatmap_resized = _resize_heatmap(heatmap, width, height)
    normalized = _normalize_for_visual(heatmap_resized)
    colored = _colorize_heatmap(normalized, width, height)
    leaf_mask = _compute_leaf_mask(image_rgb)
    if float(np.mean(leaf_mask)) < 0.02:
        leaf_mask = np.ones((height, width), dtype=np.float32)

    alpha_channel = np.clip((0.18 + 0.82 * normalized) * alpha * leaf_mask, 0.0, 1.0)
    rgba = np.zeros((height, width, 4), dtype=np.uint8)
    rgba[:, :, :3] = colored
    rgba[:, :, 3] = np.uint8(alpha_channel * 255)
    return rgba


def _build_focus_metadata(image_rgb: np.ndarray, heatmap: np.ndarray) -> Dict[str, Any]:
    height, width = image_rgb.shape[:2]
    heatmap_resized = _resize_heatmap(heatmap, width, height)
    leaf_mask = _compute_leaf_mask(image_rgb)
    if float(np.mean(leaf_mask)) < 0.02:
        leaf_mask = np.ones((height, width), dtype=np.float32)

    active_threshold = max(0.35, float(np.percentile(heatmap_resized[heatmap_resized > 0], 55)) if np.any(heatmap_resized > 0) else 0.35)
    focus_mask = ((heatmap_resized >= active_threshold) & (leaf_mask > 0.18)).astype(np.uint8)

    if not np.any(focus_mask):
        focus_mask = ((heatmap_resized >= max(0.15, DEFAULT_HEATMAP_MIN_VISIBLE)) & (leaf_mask > 0.08)).astype(np.uint8)

    leaf_area = max(1.0, float(np.sum(leaf_mask > 0.18)))
    affected_area = float(np.sum(focus_mask > 0))
    affected_percent = min(100.0, (affected_area / leaf_area) * 100.0)

    bbox = None
    bbox_norm = None
    contour_points: List[List[float]] = []

    if np.any(focus_mask):
        contours, _ = cv2.findContours(focus_mask * 255, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if contours:
            contour = max(contours, key=cv2.contourArea)
            x, y, box_width, box_height = cv2.boundingRect(contour)
            x1, y1 = int(x), int(y)
            x2, y2 = int(x + box_width - 1), int(y + box_height - 1)
            bbox = [x1, y1, x2, y2]
            bbox_norm = [
                x1 / max(1, width),
                y1 / max(1, height),
                box_width / max(1, width),
                box_height / max(1, height),
            ]

            epsilon = max(1.0, 0.01 * cv2.arcLength(contour, True))
            approx = cv2.approxPolyDP(contour, epsilon, True)
            if len(approx) > 80:
                step = max(1, len(approx) // 80)
                approx = approx[::step]
            contour_points = [
                [float(point[0][0]) / max(1, width), float(point[0][1]) / max(1, height)]
                for point in approx
            ]
            if len(contour_points) < 3 and bbox_norm:
                left, top, norm_width, norm_height = bbox_norm
                contour_points = [
                    [left, top],
                    [left + norm_width, top],
                    [left + norm_width, top + norm_height],
                    [left, top + norm_height],
                ]

    return {
        "affected_percent": round(affected_percent, 2),
        "bbox": bbox,
        "bbox_norm": bbox_norm,
        "contour_points": contour_points,
        "threshold": round(float(active_threshold), 4),
    }


def _overlay_heatmap(image_rgb: np.ndarray, heatmap: np.ndarray, alpha: float) -> np.ndarray:
    height, width = image_rgb.shape[:2]
    heatmap_resized = _resize_heatmap(heatmap, width, height)

    normalized = np.clip(heatmap_resized.astype(np.float32), 0.0, 1.0)
    if DEFAULT_HEATMAP_MIN_VISIBLE > 0:
        normalized = np.clip(
            (normalized - DEFAULT_HEATMAP_MIN_VISIBLE) / (1.0 - DEFAULT_HEATMAP_MIN_VISIBLE),
            0.0,
            1.0,
        )
    normalized = np.power(normalized, 0.72)

    # Custom severity palette: green (low) -> yellow (mid) -> red (high).
    # Works in RGB space for visual consistency with the UI sample.
    color_layer = np.zeros((height, width, 3), dtype=np.float32)
    low_mask = normalized <= 0.5
    high_mask = ~low_mask

    # 0.0 -> 0.5 maps green to yellow (R rises from 0 to 255, G stays 255).
    color_layer[low_mask, 0] = (normalized[low_mask] / 0.5) * 255.0
    color_layer[low_mask, 1] = 255.0

    # 0.5 -> 1.0 maps yellow to red (R stays 255, G drops to 0).
    color_layer[high_mask, 0] = 255.0
    color_layer[high_mask, 1] = (1.0 - ((normalized[high_mask] - 0.5) / 0.5)) * 255.0

    leaf_mask = _compute_leaf_mask(image_rgb)
    if float(np.mean(leaf_mask)) < 0.02:
        leaf_mask = np.ones((height, width), dtype=np.float32)

    # Keep the full leaf visibly tinted green/yellow/red instead of hiding low
    # values, which can look like the original photo on already-green leaves.
    alpha_map = alpha * (0.34 + 0.66 * normalized) * leaf_mask

    base = image_rgb.astype(np.float32)
    blended = base * (1.0 - alpha_map[..., None]) + color_layer * alpha_map[..., None]
    return np.clip(blended, 0, 255).astype(np.uint8)


def _focus_heatmap(heatmap: np.ndarray, percentile: float) -> np.ndarray:
    if heatmap.size == 0:
        return heatmap
    threshold = np.percentile(heatmap, percentile)
    focused = np.where(heatmap >= threshold, heatmap, 0.0)
    max_val = focused.max() if focused.size else 0.0
    if max_val <= 0:
        return heatmap
    return focused / (max_val + 1e-8)


def _label_bucket(label: str) -> str:
    lowered = label.strip().lower()
    if not lowered:
        return "diseased"
    if "background" in lowered or "unlabeled" in lowered:
        return "background"
    if "healthy" in lowered:
        return "healthy"
    return "diseased"


def _build_segmentation_palette(id_to_label: Dict[int, str], max_id: int) -> Dict[int, Optional[Tuple[int, int, int]]]:
    palette: Dict[int, Optional[Tuple[int, int, int]]] = {}
    if id_to_label:
        for idx in range(max_id + 1):
            label = id_to_label.get(idx, "")
            bucket = _label_bucket(label)
            if bucket == "background":
                palette[idx] = None
            elif bucket == "healthy":
                palette[idx] = (34, 197, 94)
            else:
                palette[idx] = (220, 38, 38)
        return palette

    for idx in range(max_id + 1):
        palette[idx] = None if idx == 0 else (220, 38, 38)
    return palette


def _overlay_segmentation(
    image_rgb: np.ndarray,
    mask: np.ndarray,
    palette: Dict[int, Optional[Tuple[int, int, int]]],
    alpha: float,
) -> np.ndarray:
    height, width = image_rgb.shape[:2]
    color_layer = np.zeros((height, width, 3), dtype=np.float32)
    alpha_layer = np.zeros((height, width), dtype=np.float32)

    for idx, color in palette.items():
        if color is None:
            continue
        region = mask == idx
        if not np.any(region):
            continue
        color_layer[region] = np.array(color, dtype=np.float32)
        alpha_layer[region] = alpha

    base = image_rgb.astype(np.float32)
    blended = base * (1 - alpha_layer[..., None]) + color_layer * alpha_layer[..., None]
    return np.clip(blended, 0, 255).astype(np.uint8)


def _split_label(label: Optional[str]) -> Tuple[Optional[str], Optional[str], Optional[str]]:
    if not label:
        return None, None, None
    if "___" in label:
        plant, condition = label.split("___", 1)
    elif "__" in label:
        plant, condition = label.split("__", 1)
    else:
        return label, None, None

    status = "Healthy" if condition.lower() == "healthy" else "Diseased"
    return plant, condition, status


class PlantDiseaseService:
    def __init__(
        self,
        plant_model_path: Path,
        disease_model_path: Path,
        plant_labels_path: Path,
        disease_labels_path: Path,
        segmentation_model_dir: Optional[Path] = None,
        image_size: Tuple[int, int] = DEFAULT_IMAGE_SIZE,
        heatmap_alpha: float = DEFAULT_HEATMAP_ALPHA,
        segmentation_alpha: float = DEFAULT_SEGMENTATION_ALPHA,
        prefer_segmentation: bool = False,
    ) -> None:
        if not plant_model_path.exists():
            raise RuntimeError(f"Plant classifier model file not found: {plant_model_path}")
        if not disease_model_path.exists():
            raise RuntimeError(f"Disease classifier model file not found: {disease_model_path}")

        self.plant_model_path = plant_model_path
        self.disease_model_path = disease_model_path
        self.plant_model = tf.keras.models.load_model(str(plant_model_path), compile=False)
        self.disease_model = tf.keras.models.load_model(str(disease_model_path), compile=False)
        self.plant_labels = _load_labels(plant_labels_path)
        self.disease_labels = _load_labels(disease_labels_path)
        self.image_size = image_size
        self.heatmap_alpha = heatmap_alpha
        self.segmentation_alpha = segmentation_alpha
        self.segmentation_model_dir = segmentation_model_dir
        self.prefer_segmentation = prefer_segmentation
        self.segmentation_model = None
        self.segmentation_processor = None
        self.segmentation_id2label: Dict[int, str] = {}
        self.segmentation_device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

        if prefer_segmentation and segmentation_model_dir and segmentation_model_dir.exists():
            try:
                self.segmentation_processor = SegformerImageProcessor.from_pretrained(
                    str(segmentation_model_dir), local_files_only=True,
                )
                self.segmentation_model = SegformerForSemanticSegmentation.from_pretrained(
                    str(segmentation_model_dir), local_files_only=True,
                ).to(self.segmentation_device)
                self.segmentation_model.eval()
                self.segmentation_id2label = {
                    int(k): str(v)
                    for k, v in getattr(self.segmentation_model.config, "id2label", {}).items()
                }
                logger.info("Segmentation model loaded from %s; id2label=%s", segmentation_model_dir, self.segmentation_id2label)
            except Exception as exc:
                logger.warning("Segmentation model load failed: %s", exc)
                self.segmentation_model = None
                self.segmentation_processor = None

    def _segment_overlay(self, image: Image.Image) -> Tuple[Optional[str], Dict[str, Any]]:
        if self.segmentation_model is None or self.segmentation_processor is None:
            return None, {}

        image_rgb = image.convert("RGB")
        image_np = np.asarray(image_rgb, dtype=np.uint8)
        height, width = image_np.shape[:2]

        inputs = self.segmentation_processor(images=image_rgb, return_tensors="pt")
        inputs = {k: v.to(self.segmentation_device) for k, v in inputs.items()}

        with torch.no_grad():
            outputs = self.segmentation_model(**inputs)
            logits = outputs.logits
            logits = torch.nn.functional.interpolate(
                logits,
                size=(height, width),
                mode="bilinear",
                align_corners=False,
            )
            mask = logits.argmax(dim=1)[0].cpu().numpy().astype(np.int32)

        max_id = int(mask.max()) if mask.size else 0
        palette = _build_segmentation_palette(self.segmentation_id2label, max_id)

        # Reject degenerate masks (single-class or near-uniform) and let heatmap fallback handle it.
        unique_ids = np.unique(mask)
        if unique_ids.size <= 1:
            return None, {"segmentation_reason": "single_class_mask"}

        diseased_ratio = 0.0
        known = 0
        for idx in unique_ids:
            label = self.segmentation_id2label.get(int(idx), "")
            bucket = _label_bucket(label)
            if bucket in {"healthy", "diseased"}:
                known += 1
                if bucket == "diseased":
                    diseased_ratio += float(np.mean(mask == int(idx)))

        if known > 0 and (diseased_ratio < 0.003 or diseased_ratio > 0.97):
            return None, {"segmentation_reason": "unreliable_diseased_ratio", "diseased_ratio": diseased_ratio}

        overlay = _overlay_segmentation(image_np, mask, palette, self.segmentation_alpha)
        # build a plain mask visualization (colored by palette) for debugging
        mask_vis = np.zeros_like(image_np)
        for idx, color in palette.items():
            if color is None:
                continue
            mask_vis[mask == idx] = np.array(color, dtype=np.uint8)

        return _encode_png(overlay), {
            "source": "segmentation",
            "legend": {
                "healthy": "green",
                "diseased": "red",
            },
            "mask_base64": _encode_png(mask_vis),
        }

    def predict(self, image_bytes: bytes) -> Dict[str, Any]:
        image = Image.open(io.BytesIO(image_bytes))
        original_rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
        original_height, original_width = original_rgb.shape[:2]
        image_array = _prepare_image(image, self.image_size)
        input_tensor = np.expand_dims(image_array, axis=0)

        plant_probs = self.plant_model.predict(input_tensor, verbose=0)[0]
        disease_probs = self.disease_model.predict(input_tensor, verbose=0)[0]

        plant_idx = int(np.argmax(plant_probs))
        disease_idx = int(np.argmax(disease_probs))

        plant_label = (
            self.plant_labels[plant_idx] if self.plant_labels and plant_idx < len(self.plant_labels) else str(plant_idx)
        )
        disease_label = (
            self.disease_labels[disease_idx] if self.disease_labels and disease_idx < len(self.disease_labels) else str(disease_idx)
        )
        disease_plant, disease_condition, disease_status = _split_label(disease_label)

        overlay_base64 = None
        heatmap_meta: Dict[str, Any] = {
            "alpha": self.heatmap_alpha,
            "colormap": "severity_green_yellow_red",
            "source": "gradcam",
            "focus_percentile": DEFAULT_HEATMAP_FOCUS_PERCENTILE,
            "min_visible": DEFAULT_HEATMAP_MIN_VISIBLE,
            "legend": {
                "low": "green",
                "mid": "yellow",
                "high": "red",
            },
        }

        seg_overlay = None
        seg_meta: Dict[str, Any] = {}
        if self.prefer_segmentation:
            seg_overlay, seg_meta = self._segment_overlay(image)
        if self.prefer_segmentation and seg_overlay:
            logger.info("Prediction: using segmentation overlay (alpha=%s)", self.segmentation_alpha)
            overlay_base64 = seg_overlay
            heatmap_meta.update({
                "alpha": self.segmentation_alpha,
                "colormap": "segmentation",
                **seg_meta,
            })
        else:
            heatmap = _compute_gradcam(self.disease_model, input_tensor, class_index=disease_idx)
            if heatmap is None:
                heatmap = _compute_saliency(self.disease_model, input_tensor, class_index=disease_idx)

            lesion_map = _compute_lesion_map(original_rgb)
            if heatmap is not None:
                logger.info(
                    "Prediction: using heatmap source (gradcam/saliency). heatmap_shape=%s min=%s max=%s mean=%s",
                    heatmap.shape,
                    float(np.min(heatmap)),
                    float(np.max(heatmap)),
                    float(np.mean(heatmap)),
                )

                # Grad-CAM is often low resolution (for example 7x7), so resize it
                # before combining it with the spot-level lesion cues.
                hm = _resize_heatmap(heatmap, original_width, original_height)
                if float(hm.max()) > 0:
                    hm = hm / (float(hm.max()) + 1e-8)
                heatmap = np.clip(0.60 * hm + 0.40 * lesion_map, 0.0, 1.0)
                heatmap_meta["source"] = "gradcam_lesion_fusion"
            else:
                logger.info("Prediction: gradient heatmap unavailable; using lesion cue fallback.")
                heatmap = lesion_map
                heatmap_meta["source"] = "lesion_color_texture"
                heatmap_meta["fallback"] = True

            heatmap = _focus_heatmap(heatmap, DEFAULT_HEATMAP_FOCUS_PERCENTILE)
            logger.info(
                "After focus: heatmap_shape=%s min=%s max=%s mean=%s",
                heatmap.shape,
                float(np.min(heatmap)),
                float(np.max(heatmap)),
                float(np.mean(heatmap)),
            )
            visualization_rgb = np.clip(image_array * 255.0, 0, 255).astype(np.uint8)
            visual_height, visual_width = visualization_rgb.shape[:2]
            overlay = _overlay_heatmap(
                visualization_rgb,
                heatmap,
                self.heatmap_alpha,
            )
            overlay_base64 = _encode_png(overlay)
            heatmap_meta["input_base64"] = _encode_png(visualization_rgb)
            heatmap_meta["heatmap_base64"] = _encode_png(
                _colorize_heatmap(heatmap, visual_width, visual_height)
            )
            heatmap_meta["transparent_base64"] = _encode_rgba_png(
                _transparent_heatmap_layer(visualization_rgb, heatmap, self.heatmap_alpha)
            )
            heatmap_meta["gray_base64"] = _encode_gray_heatmap(
                _resize_heatmap(heatmap, visual_width, visual_height)
            )
            heatmap_meta["focus"] = _build_focus_metadata(visualization_rgb, heatmap)
            heatmap_meta["output_size"] = [int(visual_width), int(visual_height)]
            heatmap_meta["original_size"] = [int(original_width), int(original_height)]

        return {
            "plant": {
                "index": plant_idx,
                "label": plant_label,
                "confidence": float(plant_probs[plant_idx]),
                "top_k": _top_k(plant_probs, self.plant_labels, k=3),
            },
            "disease": {
                "index": disease_idx,
                "label": disease_label,
                "plant": disease_plant,
                "condition": disease_condition,
                "status": disease_status,
                "confidence": float(disease_probs[disease_idx]),
                "top_k": _top_k(disease_probs, self.disease_labels, k=3),
            },
            "heatmap": {
                "overlay_base64": overlay_base64,
                **heatmap_meta,
            },
            "input": {
                "image_size": list(self.image_size),
            },
            "models": {
                "plant_model_path": str(self.plant_model_path),
                "disease_model_path": str(self.disease_model_path),
                "segmentation_model_dir": str(self.segmentation_model_dir) if self.segmentation_model_dir else None,
            },
        }
