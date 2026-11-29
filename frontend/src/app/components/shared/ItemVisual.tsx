import { useEffect, useState } from "react";
import { optimizeImageUrl } from "../../services/arena-service";
import { ITEM_TYPE_BADGE_CLASS, getItemTypeMeta } from "../../utils/itemTypeMeta";

interface ItemTypeBadgeProps {
  type: string;
  admin?: boolean;
  className?: string;
}

/** Pill phân loại vật phẩm dùng thống nhất giữa Store, My Items, Modal và Admin */
export function ItemTypeBadge({ type, admin = false, className = "" }: ItemTypeBadgeProps) {
  const meta = getItemTypeMeta(type);
  return (
    <span className={`${ITEM_TYPE_BADGE_CLASS} ${meta.badgeClass} ${className}`.trim()}>
      {admin ? meta.adminLabel : meta.label}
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
  imgClassName = "w-full h-full object-cover",
  fallbackIconClassName = "h-10 w-10 text-muted-foreground/35",
  useTintedFallback = false,
}: ItemThumbnailProps) {
  const [hasError, setHasError] = useState(false);
  const resolvedAspect = aspectRatio ?? (type === "COVER_PHOTO" ? "16:9" : "1:1");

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
        className={imgClassName}
      />
    );
  }

  if (useTintedFallback) {
    return (
      <div className={`w-full h-full flex items-center justify-center border ${meta.badgeClass}`}>
        <Icon className={fallbackIconClassName} />
      </div>
    );
  }

  return <Icon className={fallbackIconClassName} />;
}
