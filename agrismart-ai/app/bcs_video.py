from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
import timm
import torch
import torch.nn as nn
from PIL import Image
from torchvision import models, transforms
from ultralytics import YOLO


BCS_CLASSES = {
    0: {"name": "BCS 2 (Thin)", "abbr": "BCS2", "label": "Thin", "color": (0, 136, 255)},
    1: {"name": "BCS 3 (Ideal)", "abbr": "BCS3", "label": "Ideal", "color": (0, 204, 0)},
    2: {"name": "BCS 4 (Fat)", "abbr": "BCS4", "label": "Fat", "color": (0, 255, 255)},
    3: {"name": "BCS 5 (Very Fat)", "abbr": "BCS5", "label": "Very Fat", "color": (255, 0, 170)},
}

DEFAULT_ANIMAL_CLASSES = ["chicken", "cow", "goat", "horse", "sheep"]
DEFAULT_BREED_CLASSES = [
    "BRAHMA",
    "HOSTINE_CROSS",
    "LOCAL",
    "MIR_KADIM",
    "PABNA_BREED",
    "RED_CHITTAGONG",
    "SAHIWAL",
    "SINDHI",
]


def _safe_load_json(path: Optional[Path]) -> Dict[str, Any]:
    if path is None or not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _extract_state_dict(checkpoint: Any) -> Dict[str, torch.Tensor]:
    if isinstance(checkpoint, dict):
        for key in ("state_dict", "model_state_dict", "model"):
            value = checkpoint.get(key)
            if isinstance(value, dict):
                return value
        if checkpoint and all(torch.is_tensor(v) for v in checkpoint.values()):
            return checkpoint
    raise RuntimeError("Unsupported checkpoint format")


class BCSModelVisionTransformer(nn.Module):
    def __init__(self, num_classes: int = 4) -> None:
        super().__init__()
        self.backbone = timm.create_model(
            "vit_small_patch16_224",
            pretrained=False,
            num_classes=num_classes,
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.backbone(x)


class MultiTaskModelDenseNet121(nn.Module):
    def __init__(self, num_bcs_classes: int = 4, num_breed_classes: int = 8) -> None:
        super().__init__()
        backbone = models.densenet121(weights=None)
        in_features = backbone.classifier.in_features
        backbone.classifier = nn.Identity()

        self.backbone = backbone
        self.shared = nn.Sequential(
            nn.Dropout(0.3),
            nn.Linear(in_features, 512),
            nn.ReLU(),
            nn.Dropout(0.2),
        )
        self.bcs_head = nn.Linear(512, num_bcs_classes)
        self.breed_head = nn.Linear(512, num_breed_classes)
        self.age_head = nn.Linear(512, 1)

    def forward(self, x: torch.Tensor) -> Dict[str, torch.Tensor]:
        features = self.backbone(x)
        if isinstance(features, (tuple, list)):
            features = features[0]

        shared_features = self.shared(features)
        return {
            "bcs": self.bcs_head(shared_features),
            "breed": self.breed_head(shared_features),
            "age": self.age_head(shared_features).squeeze(1),
        }


class BCSVideoAnalyzer:
    def __init__(
        self,
        bcs_model_path: Path,
        detector_model: str = "models/yolov8n.pt",
        animal_classifier_path: Optional[Path] = None,
        multitask_model_path: Optional[Path] = None,
        multitask_label_map_path: Optional[Path] = None,
    ) -> None:
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.detector = YOLO(detector_model)
        self.transform = transforms.Compose(
            [
                transforms.Resize((224, 224)),
                transforms.ToTensor(),
                transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
            ]
        )

        # Keep detector focused on livestock-like classes to reduce false positives and latency.
        self.animal_detector_classes: set[int] = {14, 17, 18, 19}
        self.detector_classes: List[int] = sorted(self.animal_detector_classes)
        self.min_detection_area_ratio: float = 0.0015
        self.animal_classes: List[str] = list(DEFAULT_ANIMAL_CLASSES)
        self.multitask_bcs_classes: List[str] = ["BCS_0", "BCS_1", "BCS_2", "BCS_3"]
        self.multitask_breed_classes: List[str] = list(DEFAULT_BREED_CLASSES)

        label_map = _safe_load_json(multitask_label_map_path)
        mapped_bcs = label_map.get("bcs_class_names")
        if isinstance(mapped_bcs, list) and mapped_bcs:
            self.multitask_bcs_classes = [str(v) for v in mapped_bcs]

        mapped_breeds = label_map.get("breed_class_names")
        if isinstance(mapped_breeds, list) and mapped_breeds:
            self.multitask_breed_classes = [str(v) for v in mapped_breeds]

        self.bcs_model = BCSModelVisionTransformer(num_classes=4)
        bcs_state = _extract_state_dict(torch.load(str(bcs_model_path), map_location=self.device, weights_only=False))
        self.bcs_model.load_state_dict(bcs_state, strict=False)
        self.bcs_model.to(self.device)
        self.bcs_model.eval()

        self.animal_model: Optional[nn.Module] = None
        if animal_classifier_path is not None and animal_classifier_path.exists():
            self._load_animal_classifier(animal_classifier_path)

        self.multitask_model: Optional[MultiTaskModelDenseNet121] = None
        if multitask_model_path is not None and multitask_model_path.exists():
            self._load_multitask_model(multitask_model_path)

    def _build_animal_classifier(self, num_classes: int) -> nn.Module:
        model = timm.create_model("efficientnet_b3", pretrained=False)
        num_features = model.classifier.in_features
        model.classifier = nn.Sequential(
            nn.Dropout(0.4),
            nn.Linear(num_features, 512),
            nn.ReLU(),
            nn.Dropout(0.3),
            nn.Linear(512, num_classes),
        )
        return model

    def _load_animal_classifier(self, checkpoint_path: Path) -> None:
        checkpoint = torch.load(str(checkpoint_path), map_location=self.device, weights_only=False)

        state_source: Any = checkpoint
        if isinstance(checkpoint, dict) and isinstance(checkpoint.get("model_state_dict"), dict):
            state_source = checkpoint["model_state_dict"]

        if isinstance(checkpoint, dict):
            class_names = checkpoint.get("class_names")
            if isinstance(class_names, list) and class_names:
                self.animal_classes = [str(v).lower() for v in class_names]

        num_classes = len(self.animal_classes)
        if isinstance(checkpoint, dict):
            num_classes = int(checkpoint.get("num_classes", num_classes))

        if num_classes > len(self.animal_classes):
            extra = [f"class_{idx}" for idx in range(len(self.animal_classes), num_classes)]
            self.animal_classes.extend(extra)

        model = self._build_animal_classifier(num_classes=num_classes)
        model.load_state_dict(_extract_state_dict(state_source), strict=False)
        model.to(self.device)
        model.eval()
        self.animal_model = model

    def _load_multitask_model(self, checkpoint_path: Path) -> None:
        model = MultiTaskModelDenseNet121(
            num_bcs_classes=max(1, len(self.multitask_bcs_classes)),
            num_breed_classes=max(1, len(self.multitask_breed_classes)),
        )
        model.load_state_dict(
            _extract_state_dict(torch.load(str(checkpoint_path), map_location=self.device, weights_only=False)),
            strict=False,
        )
        model.to(self.device)
        model.eval()
        self.multitask_model = model

    @staticmethod
    def _bbox_iou(box_a: np.ndarray, box_b: np.ndarray) -> float:
        ax1, ay1, ax2, ay2 = box_a
        bx1, by1, bx2, by2 = box_b

        inter_x1 = max(ax1, bx1)
        inter_y1 = max(ay1, by1)
        inter_x2 = min(ax2, bx2)
        inter_y2 = min(ay2, by2)

        inter_w = max(0.0, inter_x2 - inter_x1)
        inter_h = max(0.0, inter_y2 - inter_y1)
        inter_area = inter_w * inter_h

        area_a = max(0.0, (ax2 - ax1)) * max(0.0, (ay2 - ay1))
        area_b = max(0.0, (bx2 - bx1)) * max(0.0, (by2 - by1))
        union = area_a + area_b - inter_area
        if union <= 0:
            return 0.0
        return float(inter_area / union)

    @staticmethod
    def _animal_color(label: str) -> Tuple[int, int, int]:
        palette = {
            "cow": (0, 200, 0),
            "goat": (0, 165, 255),
            "horse": (220, 220, 0),
            "sheep": (255, 120, 0),
            "chicken": (0, 120, 255),
            "unknown": (180, 180, 180),
        }
        return palette.get(str(label).lower(), (180, 180, 180))

    @staticmethod
    def _pretty_label(value: str) -> str:
        return str(value).replace("_", " ").strip()

    def _sanitize_bbox(self, frame_bgr: np.ndarray, box_xyxy: np.ndarray) -> Optional[Tuple[int, int, int, int]]:
        x1, y1, x2, y2 = [int(v) for v in box_xyxy]
        h, w = frame_bgr.shape[:2]

        x1 = max(0, min(x1, w - 1))
        x2 = max(1, min(x2, w))
        y1 = max(0, min(y1, h - 1))
        y2 = max(1, min(y2, h))

        if x2 <= x1 or y2 <= y1:
            return None
        return (x1, y1, x2, y2)

    def _crop_from_bbox(self, frame_bgr: np.ndarray, box_xyxy: np.ndarray) -> Optional[np.ndarray]:
        bbox = self._sanitize_bbox(frame_bgr, box_xyxy)
        if bbox is None:
            return None
        x1, y1, x2, y2 = bbox
        crop = frame_bgr[y1:y2, x1:x2]
        if crop.size == 0:
            return None
        return crop

    def _predict_animal_type(
        self,
        frame_bgr: np.ndarray,
        box_xyxy: np.ndarray,
        detector_class_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        if self.animal_model is None:
            fallback = "cow" if detector_class_id == 19 else "unknown"
            return {
                "class_id": self.animal_classes.index("cow") if fallback == "cow" and "cow" in self.animal_classes else -1,
                "label": fallback,
                "confidence": 0.0,
                "color": self._animal_color(fallback),
                "source": "detector_fallback",
            }

        crop = self._crop_from_bbox(frame_bgr, box_xyxy)
        if crop is None:
            return {
                "class_id": -1,
                "label": "unknown",
                "confidence": 0.0,
                "color": self._animal_color("unknown"),
                "source": "animal_classifier",
            }

        image = Image.fromarray(cv2.cvtColor(crop, cv2.COLOR_BGR2RGB))
        tensor = self.transform(image).unsqueeze(0).to(self.device)

        with torch.no_grad():
            logits = self.animal_model(tensor)
            if isinstance(logits, (tuple, list)):
                logits = logits[0]
            probs = torch.softmax(logits, dim=1)[0]
            class_id = int(torch.argmax(probs).item())
            confidence = float(probs[class_id].item())

        label = self.animal_classes[class_id] if 0 <= class_id < len(self.animal_classes) else f"class_{class_id}"
        label = str(label).lower()
        return {
            "class_id": class_id,
            "label": label,
            "confidence": confidence,
            "color": self._animal_color(label),
            "source": "animal_classifier",
        }

    def _predict_bcs_legacy(self, frame_bgr: np.ndarray, box_xyxy: np.ndarray) -> Dict[str, Any]:
        crop = self._crop_from_bbox(frame_bgr, box_xyxy)
        if crop is None:
            info = BCS_CLASSES[1]
            return {
                "bcs_class_id": 1,
                "bcs_confidence": 0.0,
                "bcs_name": info["name"],
                "bcs_abbr": info["abbr"],
                "bcs_label": info["label"],
                "bcs_color": info["color"],
                "source": "vit_fallback",
            }

        image = Image.fromarray(cv2.cvtColor(crop, cv2.COLOR_BGR2RGB))
        tensor = self.transform(image).unsqueeze(0).to(self.device)

        with torch.no_grad():
            logits = self.bcs_model(tensor)
            probs = torch.softmax(logits, dim=1)[0]
            class_id = int(torch.argmax(probs).item())
            confidence = float(probs[class_id].item())

        info = BCS_CLASSES.get(class_id, BCS_CLASSES[1])
        return {
            "bcs_class_id": class_id,
            "bcs_confidence": confidence,
            "bcs_name": info["name"],
            "bcs_abbr": info["abbr"],
            "bcs_label": info["label"],
            "bcs_color": info["color"],
            "source": "vit_fallback",
        }

    def _predict_cow_multitask(self, frame_bgr: np.ndarray, box_xyxy: np.ndarray) -> Dict[str, Any]:
        if self.multitask_model is None:
            return self._predict_bcs_legacy(frame_bgr, box_xyxy)

        crop = self._crop_from_bbox(frame_bgr, box_xyxy)
        if crop is None:
            return self._predict_bcs_legacy(frame_bgr, box_xyxy)

        image = Image.fromarray(cv2.cvtColor(crop, cv2.COLOR_BGR2RGB))
        tensor = self.transform(image).unsqueeze(0).to(self.device)

        with torch.no_grad():
            outputs = self.multitask_model(tensor)
            bcs_probs = torch.softmax(outputs["bcs"], dim=1)[0]
            breed_probs = torch.softmax(outputs["breed"], dim=1)[0]

            bcs_class_id = int(torch.argmax(bcs_probs).item())
            bcs_confidence = float(bcs_probs[bcs_class_id].item())

            breed_class_id = int(torch.argmax(breed_probs).item())
            breed_confidence = float(breed_probs[breed_class_id].item())

            age_years = float(outputs["age"][0].item())
            age_years = float(max(0.0, min(age_years, 30.0)))

        bcs_info = BCS_CLASSES.get(bcs_class_id, BCS_CLASSES[1])
        bcs_name = (
            self.multitask_bcs_classes[bcs_class_id]
            if 0 <= bcs_class_id < len(self.multitask_bcs_classes)
            else f"BCS_{bcs_class_id}"
        )
        breed_name = (
            self.multitask_breed_classes[breed_class_id]
            if 0 <= breed_class_id < len(self.multitask_breed_classes)
            else f"BREED_{breed_class_id}"
        )

        return {
            "bcs_class_id": bcs_class_id,
            "bcs_class_name": bcs_name,
            "bcs_confidence": bcs_confidence,
            "bcs_name": bcs_info["name"],
            "bcs_abbr": bcs_info["abbr"],
            "bcs_label": bcs_info["label"],
            "bcs_color": bcs_info["color"],
            "breed_class_id": breed_class_id,
            "breed_code": breed_name,
            "breed_label": self._pretty_label(breed_name),
            "breed_confidence": breed_confidence,
            "age_years": age_years,
            "source": "multitask_densenet",
        }

    def analyze_video(
        self,
        input_video_path: Path,
        output_video_path: Path,
        frame_stride: int = 10,
        conf: float = 0.25,
        iou: float = 0.5,
        animal_refresh_frames: Optional[int] = None,
        cow_refresh_frames: Optional[int] = None,
    ) -> Dict[str, Any]:
        cap = cv2.VideoCapture(str(input_video_path))
        if not cap.isOpened():
            raise RuntimeError(f"Could not open video: {input_video_path}")

        fps = cap.get(cv2.CAP_PROP_FPS)
        if not fps or fps <= 0:
            fps = 25.0

        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

        out = None
        for codec in ("avc1", "H264", "mp4v"):
            fourcc = cv2.VideoWriter_fourcc(*codec)
            candidate = cv2.VideoWriter(str(output_video_path), fourcc, fps, (width, height))
            if candidate.isOpened():
                out = candidate
                break
            candidate.release()

        if out is None:
            raise RuntimeError("Could not create output video writer with supported codecs")

        frame_index = 0
        predictions: List[Dict[str, Any]] = []
        track_latest: Dict[int, Dict[str, Any]] = {}
        tracks: Dict[int, Dict[str, Any]] = {}
        next_track_id = 1
        animal_refresh_interval = (
            max(1, int(animal_refresh_frames))
            if animal_refresh_frames is not None
            else max(2, int(frame_stride) * 3)
        )
        cow_refresh_interval = (
            max(1, int(cow_refresh_frames))
            if cow_refresh_frames is not None
            else max(3, int(frame_stride) * 4)
        )

        while True:
            ok, frame = cap.read()
            if not ok:
                break

            frame_index += 1
            should_infer = frame_index % max(1, frame_stride) == 0

            if should_infer:
                results = self.detector.predict(
                    frame,
                    conf=conf,
                    iou=iou,
                    classes=self.detector_classes,
                    verbose=False,
                )

                if results and len(results) > 0 and results[0].boxes is not None:
                    boxes = results[0].boxes
                    detections: List[Tuple[np.ndarray, int, float]] = []

                    for det_index in range(len(boxes)):
                        cls_id = int(boxes.cls[det_index].item()) if boxes.cls is not None else -1
                        if cls_id not in self.animal_detector_classes:
                            continue

                        raw_xyxy = boxes.xyxy[det_index].cpu().numpy()
                        bbox = self._sanitize_bbox(frame, raw_xyxy)
                        if bbox is None:
                            continue

                        x1, y1, x2, y2 = bbox
                        box_area = float(max(1, x2 - x1) * max(1, y2 - y1))
                        frame_area = float(max(1, width * height))
                        if (box_area / frame_area) < self.min_detection_area_ratio:
                            continue

                        xyxy = np.asarray([x1, y1, x2, y2], dtype=np.float32)
                        det_conf = float(boxes.conf[det_index].item()) if boxes.conf is not None else 0.0
                        detections.append((xyxy, cls_id, det_conf))

                    assigned_track_ids: set[int] = set()

                    for xyxy, detector_cls_id, detector_conf in detections:
                        best_track_id = None
                        best_iou = 0.0
                        for track_id, track in tracks.items():
                            if track.get("last_seen", -10_000) < frame_index - 20:
                                continue
                            if track_id in assigned_track_ids:
                                continue
                            iou_score = self._bbox_iou(
                                np.asarray(track["bbox"], dtype=np.float32),
                                np.asarray(xyxy, dtype=np.float32),
                            )
                            if iou_score > best_iou:
                                best_iou = iou_score
                                best_track_id = track_id

                        if best_track_id is None or best_iou < 0.35:
                            best_track_id = next_track_id
                            next_track_id += 1

                        track_state = tracks.get(best_track_id, {})
                        track_state["bbox"] = [float(v) for v in xyxy]
                        track_state["last_seen"] = frame_index
                        assigned_track_ids.add(best_track_id)

                        cached_animal = track_state.get("animal")
                        should_refresh_animal = (
                            cached_animal is None
                            or int(frame_index - int(track_state.get("animal_frame", -10_000))) >= animal_refresh_interval
                        )
                        if should_refresh_animal:
                            cached_animal = self._predict_animal_type(frame, xyxy, detector_class_id=detector_cls_id)
                            track_state["animal"] = cached_animal
                            track_state["animal_frame"] = frame_index

                        animal = cached_animal or {
                            "class_id": -1,
                            "label": "unknown",
                            "confidence": 0.0,
                            "color": self._animal_color("unknown"),
                        }
                        animal_type = str(animal.get("label", "unknown")).lower()
                        record: Dict[str, Any] = {
                            "track_id": best_track_id,
                            "bbox": [int(v) for v in xyxy],
                            "frame": frame_index,
                            "detector_class_id": detector_cls_id,
                            "detector_confidence": float(detector_conf),
                            "animal_type": animal_type,
                            "animal_confidence": float(animal.get("confidence", 0.0)),
                            "animal_color": tuple(int(c) for c in animal.get("color", (180, 180, 180))),
                        }

                        if animal_type == "cow":
                            cached_cow = track_state.get("cow_attrs")
                            should_refresh_cow = (
                                cached_cow is None
                                or int(frame_index - int(track_state.get("cow_frame", -10_000))) >= cow_refresh_interval
                            )
                            if should_refresh_cow:
                                cached_cow = self._predict_cow_multitask(frame, xyxy)
                                track_state["cow_attrs"] = cached_cow
                                track_state["cow_frame"] = frame_index

                            if isinstance(cached_cow, dict):
                                record.update(cached_cow)

                            record["class_id"] = int(record.get("bcs_class_id", 1))
                            record["confidence"] = float(record.get("bcs_confidence", 0.0))
                            record["abbr"] = str(record.get("bcs_abbr", BCS_CLASSES[1]["abbr"]))
                            record["label"] = str(record.get("bcs_label", BCS_CLASSES[1]["label"]))
                            record["name"] = str(record.get("bcs_name", BCS_CLASSES[1]["name"]))
                            record["color"] = tuple(int(c) for c in record.get("bcs_color", BCS_CLASSES[1]["color"]))
                        else:
                            record["class_id"] = None
                            record["confidence"] = float(record.get("animal_confidence", 0.0))
                            record["abbr"] = str(record["animal_type"]).upper()
                            record["label"] = str(record["animal_type"])
                            record["name"] = str(record["animal_type"])
                            record["color"] = tuple(int(c) for c in record.get("animal_color", (180, 180, 180)))

                        tracks[best_track_id] = track_state
                        track_latest[best_track_id] = record
                        predictions.append(record)

                    stale_ids = [
                        track_id
                        for track_id, track in tracks.items()
                        if track.get("last_seen", -10_000) < frame_index - 45
                    ]
                    for track_id in stale_ids:
                        tracks.pop(track_id, None)
                        track_latest.pop(track_id, None)

            for track_id, item in track_latest.items():
                bbox = item.get("bbox")
                color = tuple(int(c) for c in item.get("color", (200, 200, 200)))
                if bbox and len(bbox) == 4:
                    x1, y1, x2, y2 = bbox
                    cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)

                animal_type = str(item.get("animal_type", "unknown"))
                line = f"ID {track_id} | {animal_type}"
                if animal_type.lower() == "cow":
                    if item.get("bcs_label"):
                        line += f" | {item['bcs_label']}"
                    elif item.get("bcs_abbr"):
                        line += f" | {item['bcs_abbr']}"
                    if item.get("breed_label"):
                        line += f" | {item['breed_label']}"
                    if item.get("age_years") is not None:
                        line += f" | {float(item['age_years']):.1f}y"

                text_x = 16
                text_y = 28 + (track_id % 12) * 24
                if bbox and len(bbox) == 4:
                    text_x = max(8, int(bbox[0]))
                    text_y = max(20, int(bbox[1]) - 8)

                cv2.putText(
                    frame,
                    line,
                    (text_x, text_y),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.55,
                    color,
                    2,
                )

            cv2.putText(
                frame,
                f"Frame {frame_index}/{max(total_frames, 1)}",
                (16, height - 16),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.55,
                (235, 235, 235),
                1,
            )
            out.write(frame)

        cap.release()
        out.release()

        if not predictions:
            return {
                "status": "ok",
                "tracked_animals": 0,
                "tracked_cows": 0,
                "dominant_animal_type": None,
                "dominant_animal_confidence": 0.0,
                "dominant_bcs": None,
                "dominant_bcs_classification": None,
                "dominant_confidence": 0.0,
                "distribution": {},
                "animal_distribution": {},
                "cow_breed_distribution": {},
                "dominant_breed": None,
                "dominant_breed_confidence": 0.0,
                "avg_age_years": None,
                "age_years_range": None,
                "tracks": [],
                "total_frames": total_frames,
                "processed_frames": frame_index,
            }

        latest_by_track: Dict[int, Dict[str, Any]] = {}
        for item in predictions:
            latest_by_track[int(item["track_id"])] = item

        animal_counts: Dict[str, int] = {}
        animal_conf: Dict[str, List[float]] = {}
        for item in predictions:
            animal = str(item.get("animal_type", "unknown")).lower()
            animal_counts[animal] = animal_counts.get(animal, 0) + 1
            animal_conf.setdefault(animal, []).append(float(item.get("animal_confidence", 0.0)))

        dominant_animal_type = max(animal_counts.items(), key=lambda x: x[1])[0] if animal_counts else None
        dominant_animal_confidence = (
            float(np.mean(animal_conf[dominant_animal_type]))
            if dominant_animal_type and animal_conf.get(dominant_animal_type)
            else 0.0
        )
        animal_distribution = {
            animal: {
                "count": count,
                "avg_confidence": float(np.mean(animal_conf.get(animal, [0.0]))),
            }
            for animal, count in sorted(animal_counts.items(), key=lambda x: x[0])
        }

        cow_predictions = [
            item
            for item in predictions
            if str(item.get("animal_type", "")).lower() == "cow" and item.get("bcs_class_id") is not None
        ]

        class_counts: Dict[int, int] = {}
        class_conf: Dict[int, List[float]] = {}
        breed_counts: Dict[str, int] = {}
        breed_conf: Dict[str, List[float]] = {}
        ages: List[float] = []

        for item in cow_predictions:
            class_id = int(item["bcs_class_id"])
            class_counts[class_id] = class_counts.get(class_id, 0) + 1
            class_conf.setdefault(class_id, []).append(float(item.get("bcs_confidence", 0.0)))

            breed = str(item.get("breed_label") or "unknown")
            breed_counts[breed] = breed_counts.get(breed, 0) + 1
            breed_conf.setdefault(breed, []).append(float(item.get("breed_confidence", 0.0)))

            age = item.get("age_years")
            if age is not None:
                try:
                    ages.append(float(age))
                except Exception:
                    pass

        dominant_bcs = None
        dominant_bcs_classification = None
        dominant_label = None
        dominant_confidence = 0.0
        distribution: Dict[str, Dict[str, Any]] = {}
        if class_counts:
            dominant_class = max(class_counts.items(), key=lambda x: x[1])[0]
            dominant_confidence = float(np.mean(class_conf.get(dominant_class, [0.0])))
            dominant_info = BCS_CLASSES.get(dominant_class, BCS_CLASSES[1])
            dominant_bcs = dominant_info["abbr"]
            dominant_bcs_classification = dominant_info["label"]
            dominant_label = dominant_info["name"]
            distribution = {
                BCS_CLASSES.get(class_id, BCS_CLASSES[1])["abbr"]: {
                    "count": count,
                    "avg_confidence": float(np.mean(class_conf.get(class_id, [0.0]))),
                    "label": BCS_CLASSES.get(class_id, BCS_CLASSES[1])["name"],
                    "classification": BCS_CLASSES.get(class_id, BCS_CLASSES[1])["label"],
                }
                for class_id, count in sorted(class_counts.items())
            }

        dominant_breed = max(breed_counts.items(), key=lambda x: x[1])[0] if breed_counts else None
        dominant_breed_confidence = (
            float(np.mean(breed_conf.get(dominant_breed, [0.0]))) if dominant_breed else 0.0
        )
        cow_breed_distribution = {
            breed: {
                "count": count,
                "avg_confidence": float(np.mean(breed_conf.get(breed, [0.0]))),
            }
            for breed, count in sorted(breed_counts.items(), key=lambda x: x[0])
        }

        avg_age_years = float(np.mean(ages)) if ages else None
        age_years_range = (
            {
                "min": float(np.min(ages)),
                "max": float(np.max(ages)),
            }
            if ages
            else None
        )

        tracks_summary: List[Dict[str, Any]] = []
        for track_id, item in sorted(latest_by_track.items(), key=lambda x: x[0]):
            entry: Dict[str, Any] = {
                "track_id": int(track_id),
                "animal_type": str(item.get("animal_type", "unknown")),
                "animal_confidence": float(item.get("animal_confidence", 0.0)),
            }
            if str(item.get("animal_type", "")).lower() == "cow":
                entry.update(
                    {
                        "bcs": item.get("bcs_abbr"),
                        "bcs_classification": item.get("bcs_label"),
                        "bcs_name": item.get("bcs_name"),
                        "bcs_confidence": float(item.get("bcs_confidence", 0.0)),
                        "breed": item.get("breed_label"),
                        "breed_confidence": float(item.get("breed_confidence", 0.0)),
                        "age_years": float(item["age_years"]) if item.get("age_years") is not None else None,
                    }
                )
            tracks_summary.append(entry)

        tracked_animals = len({int(p["track_id"]) for p in predictions})
        tracked_cows = len(
            {
                int(p["track_id"])
                for p in predictions
                if str(p.get("animal_type", "")).lower() == "cow"
            }
        )

        return {
            "status": "ok",
            "tracked_animals": tracked_animals,
            "tracked_cows": tracked_cows,
            "dominant_animal_type": dominant_animal_type,
            "dominant_animal_confidence": dominant_animal_confidence,
            "dominant_bcs": dominant_bcs,
            "dominant_bcs_classification": dominant_bcs_classification,
            "dominant_label": dominant_label,
            "dominant_confidence": dominant_confidence,
            "distribution": distribution,
            "animal_distribution": animal_distribution,
            "cow_breed_distribution": cow_breed_distribution,
            "dominant_breed": dominant_breed,
            "dominant_breed_confidence": dominant_breed_confidence,
            "avg_age_years": avg_age_years,
            "age_years_range": age_years_range,
            "tracks": tracks_summary,
            "total_frames": total_frames,
            "processed_frames": frame_index,
        }
