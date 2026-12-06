import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { DefaultCover, usePhotoUrls } from "@/components/PhotoGallery";
import { resolvedCoverPath } from "@/lib/default-covers";
import { fetchPhotoVisibility, setPropertyCover, type Property } from "@/lib/properties";

/** Admin/owner: choose the category default or one public-listing photo as the cover. */
export function CoverSelector({ property, canManage }: { property: Property; canManage: boolean }) {
  const qc = useQueryClient();
  const current = resolvedCoverPath(property);
  const { data: visibility } = useQuery({
    queryKey: ["photo-visibility", property.photos],
    queryFn: () => fetchPhotoVisibility(property.photos),
    enabled: canManage && property.photos.length > 0,
  });
  // Only photos explicitly marked public_listing are offered; private/OCR and
  // unclassified images can never become a cover.
  const selectable = property.photos.filter(
    (p) => visibility?.[p] === "public_listing" && !property.private_photos.includes(p),
  );
  const { data: urls } = usePhotoUrls(selectable);
  const save = useMutation({
    mutationFn: (path: string | null) => {
      if (!canManage) throw new Error("دسترسی مجاز نیست");
      return setPropertyCover(property, path);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["property", property.id] });
      await qc.invalidateQueries({ queryKey: ["properties"] });
      toast.success("تصویر اصلی ذخیره شد");
    },
    onError: () => toast.error("ذخیره تصویر اصلی ناموفق بود"),
  });

  const tile = (selected: boolean, label: string, onClick: () => void, child: React.ReactNode, key: string) => (
    <Button variant="ghost"
      key={key}
      type="button"
      disabled={!canManage || save.isPending}
      onClick={onClick}
      aria-label={label}
      aria-pressed={selected}
      className={`relative h-20 shrink-0 overflow-hidden rounded-lg border-2 p-0 ${selected ? "border-primary" : "border-transparent"}`}
    >
      {child}
      {selected ? (
        <span className="absolute end-1 top-1 rounded-full bg-primary p-0.5 text-primary-foreground">
          <Check className="size-3" />
        </span>
      ) : null}
    </Button>
  );

  if (!canManage) return null;
  return (
    <section className="surface-card space-y-2 p-4">
      <h2 className="text-sm font-bold">تصویر اصلی</h2>
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {tile(current === null, "تصویر پیش‌فرض دسته‌بندی", () => save.mutate(null),
          <DefaultCover type={property.property_type} className="size-20" />, "default")}
        {selectable.map((path, i) =>
          tile(current === path, `عکس ${i + 1}`, () => save.mutate(path),
            urls?.[i] ? <img src={urls[i]} alt="" className="size-20 object-cover" /> : <div className="size-20 animate-pulse bg-secondary" />,
            path),
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">اضافه شدن عکس جدید تصویر اصلی را تغییر نمی‌دهد.</p>
    </section>
  );
}
