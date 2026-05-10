from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Tuple

import joblib
import numpy as np
import pandas as pd


FEATURE_COLUMNS = [
    "Crop_Type",
    "Region",
    "Governorate",
    "Soil_Type",
    "Soil_N",
    "Soil_P",
    "Soil_K",
    "Crop_N_Need",
    "Crop_P_Need",
    "Crop_K_Need",
    "Price_per_kg_TND",
    "Application_Method",
    "Temperature",
    "Humidity",
    "Moisture",
]

CROP_NEED_COLUMNS = ["Crop_N_Need", "Crop_P_Need", "Crop_K_Need"]
ENV_COLUMNS = ["Temperature", "Humidity", "Moisture"]

PRICE_FALLBACK_BY_TYPE = {
    "Chemical": 3.03,
    "Liquid": 8.17,
    "Organic": 8.86,
    "Granular": 9.14,
}


class FertilizerRecommender:
    def __init__(self, model_path: Path, encoders_path: Path, data_path: Path) -> None:
        if not model_path.exists():
            raise RuntimeError(f"Fertilizer model file not found: {model_path}")
        if not encoders_path.exists():
            raise RuntimeError(f"Fertilizer encoders file not found: {encoders_path}")
        if not data_path.exists():
            raise RuntimeError(f"Fertilizer data file not found: {data_path}")

        self.model = joblib.load(str(model_path))
        self.encoders: Dict[str, Any] = joblib.load(str(encoders_path))
        self.df = pd.read_csv(str(data_path))

        missing_columns = [col for col in FEATURE_COLUMNS + ["Fertilizer_Type"] if col not in self.df.columns]
        if missing_columns:
            raise RuntimeError(f"Fertilizer dataset missing required columns: {missing_columns}")

        if "Fertilizer_Type" not in self.encoders:
            raise RuntimeError("Label encoders are missing 'Fertilizer_Type'")

        self.global_crop_needs = self._safe_means(CROP_NEED_COLUMNS)
        self.global_env_defaults = self._safe_means(ENV_COLUMNS)
        self.global_price = self._safe_mean("Price_per_kg_TND", fallback=1.0)

        self.crop_need_by_crop = self.df.groupby("Crop_Type")[CROP_NEED_COLUMNS].mean(numeric_only=True)
        self.env_by_crop = self.df.groupby("Crop_Type")[ENV_COLUMNS].mean(numeric_only=True)

        self.common_application_method = self._mode_or_fallback(
            self.df["Application_Method"],
            fallback=self._first_encoder_class("Application_Method", "Soil Application"),
        )

    def _safe_mean(self, column: str, fallback: float) -> float:
        numeric = pd.to_numeric(self.df[column], errors="coerce")
        value = float(numeric.mean()) if len(numeric) else fallback
        if not np.isfinite(value):
            return fallback
        return value

    def _safe_means(self, columns: List[str]) -> Dict[str, float]:
        means: Dict[str, float] = {}
        for column in columns:
            means[column] = self._safe_mean(column, fallback=0.0)
        return means

    @staticmethod
    def _mode_or_fallback(series: pd.Series, fallback: str) -> str:
        if series.empty:
            return fallback
        mode = series.mode(dropna=True)
        if mode.empty:
            return fallback
        return str(mode.iloc[0])

    def _first_encoder_class(self, key: str, fallback: str) -> str:
        encoder = self.encoders.get(key)
        if encoder is None or not hasattr(encoder, "classes_"):
            return fallback
        classes = list(getattr(encoder, "classes_", []))
        return str(classes[0]) if classes else fallback

    def _encoder_classes(self, key: str) -> List[str]:
        encoder = self.encoders.get(key)
        if encoder is None or not hasattr(encoder, "classes_"):
            return []
        return [str(v) for v in list(encoder.classes_)]

    def _encode_with_fallback(self, key: str, value: str, warnings: List[str]) -> Tuple[int, str]:
        encoder = self.encoders.get(key)
        if encoder is None:
            raise RuntimeError(f"Encoder '{key}' is missing from label encoders")

        value_clean = str(value).strip()
        classes = [str(v) for v in list(encoder.classes_)]
        if not classes:
            raise RuntimeError(f"Encoder '{key}' has no classes")

        used_value = value_clean if value_clean in classes else classes[0]
        if used_value != value_clean:
            warnings.append(f"Unknown {key} '{value_clean}', using '{used_value}'")

        encoded = int(encoder.transform([used_value])[0])
        return encoded, used_value

    def _crop_needs_for(self, crop_type: str, warnings: List[str]) -> Dict[str, float]:
        if crop_type in self.crop_need_by_crop.index:
            row = self.crop_need_by_crop.loc[crop_type]
            return {
                "Crop_N_Need": float(row["Crop_N_Need"]),
                "Crop_P_Need": float(row["Crop_P_Need"]),
                "Crop_K_Need": float(row["Crop_K_Need"]),
            }

        warnings.append(f"No crop requirements found for '{crop_type}', using global averages")
        return {
            "Crop_N_Need": float(self.global_crop_needs["Crop_N_Need"]),
            "Crop_P_Need": float(self.global_crop_needs["Crop_P_Need"]),
            "Crop_K_Need": float(self.global_crop_needs["Crop_K_Need"]),
        }

    def _env_defaults_for(self, crop_type: str) -> Dict[str, float]:
        if crop_type in self.env_by_crop.index:
            row = self.env_by_crop.loc[crop_type]
            return {
                "Temperature": float(row["Temperature"]),
                "Humidity": float(row["Humidity"]),
                "Moisture": float(row["Moisture"]),
            }

        return {
            "Temperature": float(self.global_env_defaults["Temperature"]),
            "Humidity": float(self.global_env_defaults["Humidity"]),
            "Moisture": float(self.global_env_defaults["Moisture"]),
        }

    def get_meta(self) -> Dict[str, Any]:
        defaults = {
            "soil_n": round(self._safe_mean("Soil_N", fallback=90.0), 2),
            "soil_p": round(self._safe_mean("Soil_P", fallback=40.0), 2),
            "soil_k": round(self._safe_mean("Soil_K", fallback=120.0), 2),
            "temperature": round(float(self.global_env_defaults["Temperature"]), 2),
            "humidity": round(float(self.global_env_defaults["Humidity"]), 2),
            "moisture": round(float(self.global_env_defaults["Moisture"]), 2),
            "area_hectares": 1.0,
        }

        return {
            "options": {
                "crop_types": self._encoder_classes("Crop_Type"),
                "regions": self._encoder_classes("Region"),
                "governorates": self._encoder_classes("Governorate"),
                "soil_types": self._encoder_classes("Soil_Type"),
                "fertilizer_types": self._encoder_classes("Fertilizer_Type"),
            },
            "defaults": defaults,
            "common_application_method": self.common_application_method,
            "feature_columns": list(FEATURE_COLUMNS),
        }

    def recommend(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        warnings: List[str] = []

        crop_type_input = str(payload.get("crop_type", "")).strip()
        region_input = str(payload.get("region", "")).strip()
        governorate_input = str(payload.get("governorate", "")).strip()
        soil_type_input = str(payload.get("soil_type", "")).strip()

        if not crop_type_input:
            raise ValueError("crop_type is required")
        if not region_input:
            raise ValueError("region is required")
        if not governorate_input:
            raise ValueError("governorate is required")
        if not soil_type_input:
            raise ValueError("soil_type is required")

        crop_type_encoded, crop_type_used = self._encode_with_fallback("Crop_Type", crop_type_input, warnings)
        region_encoded, region_used = self._encode_with_fallback("Region", region_input, warnings)
        governorate_encoded, governorate_used = self._encode_with_fallback("Governorate", governorate_input, warnings)
        soil_type_encoded, soil_type_used = self._encode_with_fallback("Soil_Type", soil_type_input, warnings)

        crop_needs = self._crop_needs_for(crop_type_used, warnings)
        env_defaults = self._env_defaults_for(crop_type_used)

        soil_n = float(payload.get("soil_n", 0.0))
        soil_p = float(payload.get("soil_p", 0.0))
        soil_k = float(payload.get("soil_k", 0.0))

        temperature = float(payload.get("temperature", env_defaults["Temperature"]))
        humidity = float(payload.get("humidity", env_defaults["Humidity"]))
        moisture = float(payload.get("moisture", env_defaults["Moisture"]))

        area_hectares = float(payload.get("area_hectares", 1.0))
        if not np.isfinite(area_hectares) or area_hectares <= 0:
            warnings.append("Invalid area_hectares provided, using 1.0")
            area_hectares = 1.0

        app_method_encoded, app_method_used = self._encode_with_fallback(
            "Application_Method",
            self.common_application_method,
            warnings,
        )

        price_per_kg = float(payload.get("price_per_kg_tnd", self.global_price))
        if not np.isfinite(price_per_kg) or price_per_kg <= 0:
            price_per_kg = self.global_price
            warnings.append("Invalid price_per_kg_tnd provided, using dataset average")

        row = pd.DataFrame(
            {
                "Crop_Type": [crop_type_encoded],
                "Region": [region_encoded],
                "Governorate": [governorate_encoded],
                "Soil_Type": [soil_type_encoded],
                "Soil_N": [soil_n],
                "Soil_P": [soil_p],
                "Soil_K": [soil_k],
                "Crop_N_Need": [crop_needs["Crop_N_Need"]],
                "Crop_P_Need": [crop_needs["Crop_P_Need"]],
                "Crop_K_Need": [crop_needs["Crop_K_Need"]],
                "Price_per_kg_TND": [price_per_kg],
                "Application_Method": [app_method_encoded],
                "Temperature": [temperature],
                "Humidity": [humidity],
                "Moisture": [moisture],
            }
        )[FEATURE_COLUMNS]

        prediction_encoded = int(self.model.predict(row)[0])
        prediction_probabilities = self.model.predict_proba(row)[0]

        fertilizer_encoder = self.encoders["Fertilizer_Type"]
        predicted_type = str(fertilizer_encoder.inverse_transform([prediction_encoded])[0])
        predicted_confidence = float(
            prediction_probabilities[prediction_encoded]
            if prediction_encoded < len(prediction_probabilities)
            else np.max(prediction_probabilities)
        )

        nitrogen_dose = max(0.0, crop_needs["Crop_N_Need"] - soil_n)
        phosphorus_dose = max(0.0, crop_needs["Crop_P_Need"] - soil_p)
        potassium_dose = max(0.0, crop_needs["Crop_K_Need"] - soil_k)
        total_dose_per_ha = float(nitrogen_dose + phosphorus_dose + potassium_dose)

        fertilizer_types = [str(v) for v in list(fertilizer_encoder.classes_)]
        options: List[Dict[str, Any]] = []

        for fertilizer_type in fertilizer_types:
            encoded_idx = int(fertilizer_encoder.transform([fertilizer_type])[0])
            confidence = float(prediction_probabilities[encoded_idx]) if encoded_idx < len(prediction_probabilities) else 0.0

            type_rows = self.df[self.df["Fertilizer_Type"] == fertilizer_type]
            if not type_rows.empty:
                type_price = float(pd.to_numeric(type_rows["Price_per_kg_TND"], errors="coerce").mean())
                app_method = self._mode_or_fallback(type_rows["Application_Method"], self.common_application_method)
            else:
                type_price = float(PRICE_FALLBACK_BY_TYPE.get(fertilizer_type, self.global_price))
                app_method = self.common_application_method

            if not np.isfinite(type_price) or type_price <= 0:
                type_price = float(PRICE_FALLBACK_BY_TYPE.get(fertilizer_type, self.global_price))

            estimated_cost_per_ha = float(total_dose_per_ha * type_price)
            estimated_total_cost = float(estimated_cost_per_ha * area_hectares)

            options.append(
                {
                    "type": fertilizer_type,
                    "confidence": confidence,
                    "application_method": app_method,
                    "price_per_kg_tnd": type_price,
                    "estimated_cost_per_ha_tnd": estimated_cost_per_ha,
                    "estimated_total_cost_tnd": estimated_total_cost,
                    "is_recommended": fertilizer_type == predicted_type,
                }
            )

        options.sort(key=lambda item: (0 if item["is_recommended"] else 1, item["estimated_total_cost_tnd"]))

        recommended = next((item for item in options if item["is_recommended"]), options[0] if options else None)

        return {
            "recommended": {
                "type": predicted_type,
                "confidence": predicted_confidence,
                "application_method": (recommended or {}).get("application_method"),
                "estimated_cost_per_ha_tnd": (recommended or {}).get("estimated_cost_per_ha_tnd"),
                "estimated_total_cost_tnd": (recommended or {}).get("estimated_total_cost_tnd"),
            },
            "dosage": {
                "nitrogen_kg_ha": float(nitrogen_dose),
                "phosphorus_kg_ha": float(phosphorus_dose),
                "potassium_kg_ha": float(potassium_dose),
                "total_kg_ha": float(total_dose_per_ha),
                "total_kg_for_area": float(total_dose_per_ha * area_hectares),
            },
            "crop_requirements": {
                "nitrogen": float(crop_needs["Crop_N_Need"]),
                "phosphorus": float(crop_needs["Crop_P_Need"]),
                "potassium": float(crop_needs["Crop_K_Need"]),
            },
            "options": options,
            "inputs_used": {
                "crop_type": crop_type_used,
                "region": region_used,
                "governorate": governorate_used,
                "soil_type": soil_type_used,
                "soil_n": float(soil_n),
                "soil_p": float(soil_p),
                "soil_k": float(soil_k),
                "temperature": float(temperature),
                "humidity": float(humidity),
                "moisture": float(moisture),
                "area_hectares": float(area_hectares),
                "application_method": app_method_used,
            },
            "warnings": warnings,
        }
