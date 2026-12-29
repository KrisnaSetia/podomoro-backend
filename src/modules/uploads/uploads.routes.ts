import crypto from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { supabaseAdmin } from "../../config/supabase";
import { requireRole } from "../../middlewares/requireRole";
import { verifyAppAuth } from "../../middlewares/verifyAppAuth";
import { AppError } from "../../utils/appError";
import { sendSuccess } from "../../utils/response";
import { env } from "../../config/env";

const MAX_BYTES = 200 * 1024; // 200 KB
const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const BUCKET = env.SUPABASE_STORAGE_BUCKET;
const folderSchema = z.enum(["logos", "products"]).default("products");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES },
});

export const uploadsRouter = Router();

uploadsRouter.post(
  "/image",
  verifyAppAuth,
  requireRole("owner", "admin"),
  (req, res, next) => {
    upload.single("file")(req, res, (err) => {
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        return next(
          new AppError(
            400,
            "VALIDATION_ERROR",
            "Ukuran gambar maksimal 200 KB.",
          ),
        );
      }
      if (err) return next(err);
      next();
    });
  },
  async (req, res) => {
    const file = req.file;
    if (!file)
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "File gambar wajib diunggah.",
      );

    const ext = MIME_TO_EXT[file.mimetype];
    if (!ext) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Format gambar harus JPG, PNG, atau WEBP.",
      );
    }

    const folder = folderSchema.parse(req.body?.folder);
    const path = `${req.auth!.storeId}/${folder}/${crypto.randomUUID()}.${ext}`;

    const { error } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(path, file.buffer, { contentType: file.mimetype, upsert: false });

    if (error) {
      throw new AppError(
        500,
        "INTERNAL_ERROR",
        `Gagal mengunggah gambar: ${error.message}`,
      );
    }

    const { data } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path);
    sendSuccess(res, { url: data.publicUrl }, 201);
  },
);

export function extractStorageObjectPath(
  storeId: string,
  folder: "logos" | "products",
  imageUrl: string | null | undefined,
): string | null {
  if (!imageUrl) return null;
  try {
    const parsed = new URL(imageUrl);
    const supabaseOrigin = new URL(env.SUPABASE_URL).origin;
    if (parsed.origin !== supabaseOrigin) return null;
    const prefix = `/storage/v1/object/public/${BUCKET}/`;
    if (!parsed.pathname.startsWith(prefix)) return null;
    const objectPath = decodeURIComponent(parsed.pathname.slice(prefix.length));
    const expectedPrefix = `${storeId}/${folder}/`;
    if (!objectPath.startsWith(expectedPrefix) || objectPath.includes("..")) {
      return null;
    }
    return objectPath;
  } catch {
    return null;
  }
}

export async function removeStoredImage(
  storeId: string,
  folder: "logos" | "products",
  imageUrl: string | null | undefined,
): Promise<void> {
  const objectPath = extractStorageObjectPath(storeId, folder, imageUrl);
  if (!objectPath) return;
  try {
    await supabaseAdmin.storage.from(BUCKET).remove([objectPath]);
  } catch {
    // Best-effort cleanup: jangan gagalkan operasi DB yang sudah commit.
  }
}
