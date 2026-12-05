import { defineHandler } from "void";
import { OgImageResponse } from "void/image";
import {
  PREVIEW_IMAGE_RENDER_OPTIONS,
  previewImageCard,
} from "@/features/site-metadata/preview-image-card";

export const GET = defineHandler(
  () => new OgImageResponse(previewImageCard(), PREVIEW_IMAGE_RENDER_OPTIONS)
);
