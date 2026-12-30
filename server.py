"""
TwoStock — Servidor FastAPI + Uvicorn integrado con el sitio web lector de PDFs.

Instalación de dependencias:
    pip install fastapi uvicorn pydantic

Ejecución (desarrollo con recarga automática):
    uvicorn server:app --host 0.0.0.0 --port 8000 --reload

Ejecución directa:
    python server.py

Notas:
- Si existe la carpeta compilada `./dist` (generada con `npm run build`), este servidor
  también sirve el frontend web completo en http://localhost:8000/
- Endpoints disponibles:
    GET  /health
    POST /api/generate-py
    GET  /api/download/{filename}
"""

from __future__ import annotations

import os
import pprint
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, ValidationError

BASE_DIR = Path(__file__).resolve().parent
DIST_DIR = BASE_DIR / "dist"
EXPORTS_DIR = BASE_DIR / "exports"
EXPORTS_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_EXPORT_FILENAME = "publications_export.py"
SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.py$")
MAX_BODY_BYTES = 10 * 1024 * 1024
MAX_ITEMS = 10_000


def normalize_key_ascii(key: str) -> str:
    """Normaliza una clave de diccionario a ASCII en minúsculas y snake_case."""
    decomposed = unicodedata.normalize("NFKD", key)
    ascii_only = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", ascii_only).strip("_").lower()
    return cleaned or "campo"


def normalize_dict_keys_ascii(value: Any) -> Any:
    """Normaliza recursivamente las claves de diccionarios a ASCII preservando los valores."""
    if isinstance(value, dict):
        return {normalize_key_ascii(str(k)): normalize_dict_keys_ascii(v) for k, v in value.items()}
    if isinstance(value, list):
        return [normalize_dict_keys_ascii(item) for item in value]
    return value


def sanitize_filename(raw_name: str | None, marca: str | None = None) -> str:
    """Devuelve un nombre de archivo .py seguro sin rutas ni caracteres peligrosos."""
    if raw_name:
        base = Path(raw_name).name.strip()
        if not base.endswith(".py"):
            base = f"{base}.py"
        ascii_base = unicodedata.normalize("NFKD", base)
        ascii_base = "".join(ch for ch in ascii_base if not unicodedata.combining(ch))
        ascii_base = re.sub(r"[^A-Za-z0-9._-]+", "_", ascii_base).strip("._-")
        if not ascii_base.endswith(".py"):
            ascii_base = f"{ascii_base}.py"
        if SAFE_FILENAME_RE.match(ascii_base):
            return ascii_base

    if marca:
        slug = normalize_key_ascii(marca)
        candidate = f"publications_{slug}.py"
        if SAFE_FILENAME_RE.match(candidate):
            return candidate

    return DEFAULT_EXPORT_FILENAME


class PublicationItem(BaseModel):
    """Modelo flexible para cada publicación (permite campos extra sin fallar)."""

    model_config = ConfigDict(extra="allow")

    id: str | int | None = None
    titulo: str | None = None
    title: str | None = None
    item: str | None = None
    sku: str | None = None
    codigo: str | None = None
    marca: str | None = None
    categoria: str | None = None
    category: str | None = None
    subcategoria: str | None = None
    descripcion: str | None = None
    description: str | None = None
    precio: float | int | str | None = None
    price: float | int | str | None = None
    precio_1_dolares: float | None = None
    precio_2_bolivares: float | None = None
    precio_usd_venta: float | None = None
    precio_bs_venta: float | None = None
    existencia: str | int | None = None
    carpeta_unificada: str | None = None
    imagenes: list[Any] = Field(default_factory=list)
    images: list[Any] = Field(default_factory=list)
    fotos: list[Any] = Field(default_factory=list)
    error: str | None = None


class GeneratePyRequest(BaseModel):
    """Esquema validado del cuerpo JSON para POST /api/generate-py."""

    model_config = ConfigDict(extra="allow")

    items: list[PublicationItem] = Field(..., max_length=MAX_ITEMS, description="Lista de publicaciones")
    filename: str | None = None
    marca: str | None = None
    fecha_catalogo: str | None = None
    factor_venta: float | None = None


def build_python_module(
    records: list[dict[str, Any]],
    *,
    marca: str | None = None,
    fecha_catalogo: str | None = None,
    factor_venta: float | None = None,
) -> str:
    """Genera un archivo Python válido y legible con PUBLICATIONS = [...]."""
    generated_at = datetime.now(timezone.utc).isoformat()
    metadata_str = pprint.pformat(
        {
            "fecha_catalogo": fecha_catalogo,
            "generado": generated_at,
            "marca": marca,
            "factor_venta": factor_venta,
            "total": len(records),
        },
        indent=2,
        width=100,
        sort_dicts=False,
    )
    formatted_items = pprint.pformat(records, indent=2, width=100, sort_dicts=False)

    header_lines = [
        "# -*- coding: utf-8 -*-",
        '"""',
        "Archivo generado automáticamente por TwoStock (server.py).",
        f"Generado: {generated_at}",
        f"Total de publicaciones: {len(records)}",
        '"""',
        "",
        f"METADATA = {metadata_str}",
        "",
        f"PUBLICATIONS = {formatted_items}",
        "",
    ]
    return "\n".join(header_lines)


def _extract_normalized_items_payload(raw_body: Any) -> dict[str, Any]:
    """
    Acepta tanto una lista JSON `[...]` como un objeto con 'items', 'ítems' o 'catalogo'
    en la raíz, y normaliza las claves a ASCII para validar con Pydantic.
    """
    if isinstance(raw_body, list):
        return {"items": normalize_dict_keys_ascii(raw_body)}

    if not isinstance(raw_body, dict):
        raise HTTPException(
            status_code=400,
            detail="El cuerpo JSON debe ser una lista [...] o un objeto con la clave 'items' o 'ítems'.",
        )

    normalized = normalize_dict_keys_ascii(raw_body)

    if "items" not in normalized:
        if "catalogo" in normalized and isinstance(normalized["catalogo"], list):
            normalized["items"] = normalized["catalogo"]
        else:
            raise HTTPException(
                status_code=422,
                detail="Falta la lista de publicaciones en la clave 'items' o 'ítems'.",
            )

    if not isinstance(normalized["items"], list):
        raise HTTPException(
            status_code=422,
            detail="La clave 'items' / 'ítems' debe ser una lista JSON.",
        )

    return normalized


app = FastAPI(
    title="TwoStock PDF & Export API",
    version="1.0.0",
    description="API FastAPI para validar publicaciones de repuestos y generar módulos Python exportables.",
)

_default_origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
]
_env_origins = os.getenv("TWOSTOCK_ALLOWED_ORIGINS", "")
ALLOWED_ORIGINS = [o.strip() for o in _env_origins.split(",") if o.strip()] or _default_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.get("/health")
def health() -> dict[str, Any]:
    """Comprueba que el servicio está activo."""
    return {
        "status": "ok",
        "service": "twostock-server",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.post("/api/generate-py")
async def generate_py(request: Request) -> JSONResponse:
    """
    Recibe un JSON con `items` o `ítems`, valida con Pydantic, genera el archivo .py
    con `PUBLICATIONS = [...]` y devuelve código + URL de descarga.
    """
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > MAX_BODY_BYTES:
                raise HTTPException(status_code=413, detail="El cuerpo JSON excede el límite de 10 MB.")
        except ValueError:
            raise HTTPException(status_code=400, detail="Encabezado Content-Length inválido.")

    body_bytes = await request.body()
    if len(body_bytes) > MAX_BODY_BYTES:
        raise HTTPException(status_code=413, detail="El cuerpo JSON excede el límite de 10 MB.")

    try:
        import json

        raw_body = json.loads(body_bytes.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"JSON inválido: {exc}") from exc

    normalized_body = _extract_normalized_items_payload(raw_body)

    try:
        payload = GeneratePyRequest.model_validate(normalized_body)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors()) from exc

    records = [item.model_dump(exclude_none=True) for item in payload.items]
    filename = sanitize_filename(payload.filename, payload.marca)
    python_code = build_python_module(
        records,
        marca=payload.marca,
        fecha_catalogo=payload.fecha_catalogo,
        factor_venta=payload.factor_venta,
    )

    output_path = (EXPORTS_DIR / filename).resolve()
    if output_path.parent != EXPORTS_DIR.resolve():
        raise HTTPException(status_code=400, detail="Nombre de archivo no permitido.")

    output_path.write_text(python_code, encoding="utf-8")

    return JSONResponse(
        content={
            "filename": filename,
            "count": len(records),
            "download_url": f"/api/download/{filename}",
            "python_code": python_code,
        }
    )


@app.get("/api/download/{filename}")
def download_py(filename: str) -> FileResponse:
    """Descarga de forma segura un archivo .py previamente generado."""
    clean_name = Path(filename).name
    if clean_name != filename or not SAFE_FILENAME_RE.match(clean_name):
        raise HTTPException(status_code=400, detail="Nombre de archivo inválido.")

    target_path = (EXPORTS_DIR / clean_name).resolve()
    if target_path.parent != EXPORTS_DIR.resolve() or not target_path.is_file():
        raise HTTPException(status_code=404, detail="Archivo no encontrado.")

    return FileResponse(
        path=target_path,
        media_type="text/x-python; charset=utf-8",
        filename=clean_name,
    )


# Integración con el frontend compilado (dist/) si existe
if DIST_DIR.is_dir():
    assets_dir = DIST_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_frontend(full_path: str) -> FileResponse:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Ruta API no encontrada.")

        requested = (DIST_DIR / full_path).resolve()
        if (
            full_path
            and requested.is_file()
            and DIST_DIR.resolve() in requested.parents
        ):
            return FileResponse(requested)

        index_file = DIST_DIR / "index.html"
        if index_file.is_file():
            return FileResponse(index_file)
        raise HTTPException(status_code=404, detail="Frontend no compilado. Ejecuta npm run build.")


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("TWOSTOCK_HOST", "127.0.0.1")
    port = int(os.getenv("TWOSTOCK_PORT", "8000"))
    reload_enabled = os.getenv("TWOSTOCK_RELOAD", "0") == "1"
    uvicorn.run("server:app", host=host, port=port, reload=reload_enabled)
