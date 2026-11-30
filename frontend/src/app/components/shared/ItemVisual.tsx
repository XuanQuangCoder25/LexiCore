import { useEffect, useState } from "react";
import { optimizeImageUrl } from "../../services/arena-service";
import { ITEM_TYPE_BADGE_CLASS, getItemTypeMeta } from "../../utils/itemTypeMeta";

export function isFramedItemType(type?: string | null): boolean {
  return type === "AVATAR" || type === "COVER_PHOTO";
}

export const ITEM_CONTOUR_SHADOW_SM =
  "drop-shadow-[0_3px_6px_rgba(15,23,42,0.14)] dark:drop-shadow-[0_3px_8px_rgba(0,0,0,0.45)]";

export const ITEM_CONTOUR_SHADOW_MD =
  "drop-shadow-[0_8px_16px_rgba(15,23,42,0.16)] dark:drop-shadow-[0_8px_18px_rgba(0,0,0,0.48)]";

interface ItemTypeBadgeProps {
  type: string;
  className?: string;
}

/** Pill phân loại vật phẩm dùng thống nhất giữa Store, My Items, Modal và Admin */
export function ItemTypeBadge({ type, className = "" }: ItemTypeBadgeProps) {
  const meta = getItemTypeMeta(type);
  return (
    <span className={`${ITEM_TYPE_BADGE_CLASS} ${meta.badgeClass} ${className}`.trim()}>
      {meta.label}
    </span>
  );
}

interface ItemThumbnailProps {
  imageUrl?: string | null;
  name: string;
  type: string;
  width?: number;
  aspectRatio?: "1:1" | "16:9";
  imgClassName?: string;
  extraImgClassName?: string;
  contourSize?: "sm" | "md";
  fallbackIconClassName?: string;
  useTintedFallback?: boolean;
}

/** Hiển thị ảnh vật phẩm kèm fallback Lucide icon (tương tự Streak Freeze) khi URL rỗng hoặc ảnh lỗi/chưa tải */
export function ItemThumbnail({
  imageUrl,
  name,
  type,
  width = 220,
  aspectRatio,
  imgClassName,
  extraImgClassName = "",
  contourSize = "md",
  fallbackIconClassName = "h-10 w-10 text-muted-foreground/35",
  useTintedFallback = false,
}: ItemThumbnailProps) {
  const [hasError, setHasError] = useState(false);
  const isFramed = isFramedItemType(type);
  const resolvedAspect = aspectRatio ?? (type === "COVER_PHOTO" ? "16:9" : "1:1");
  const baseImgClassName =
    imgClassName ??
    (isFramed
      ? "w-full h-full object-cover"
      : `w-full h-full object-contain ${contourSize === "sm" ? ITEM_CONTOUR_SHADOW_SM : ITEM_CONTOUR_SHADOW_MD}`);
  const resolvedImgClassName = extraImgClassName
    ? `${baseImgClassName} ${extraImgClassName}`
    : baseImgClassName;

  useEffect(() => {
    setHasError(false);
  }, [imageUrl]);

  const meta = getItemTypeMeta(type);
  const Icon = meta.icon;

  if (imageUrl && !hasError) {
    return (
      <img
        src={optimizeImageUrl(imageUrl, {
          width,
          aspectRatio: resolvedAspect,
        })}
        alt={name}
        onError={() => setHasError(true)}
        className={resolvedImgClassName}
      />
    );
  }

  if (useTintedFallback && isFramed) {
    return (
      <div className={`w-full h-full flex items-center justify-center border ${meta.badgeClass}`}>
        <Icon className={fallbackIconClassName} />
      </div>
    );
  }

  return <Icon className={fallbackIconClassName} />;
}
