import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRightFromSquare,
  Boxes,

  Building,
  Calendar,
  Car,
  Copy,
  Landmark,
  Loader2,
  MapPin,
  MoveVertical,
  Phone,
  Ruler,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { propertyTypeIcon } from "@/lib/property-type-icons";

import { AppShell } from "@/components/AppShell";
import { AuthGate } from "@/components/AuthGate";
import { FollowUpSection } from "@/components/FollowUpSection";
import { MatchingCustomers } from "@/components/MatchingCustomers";
import { DefaultCover, PhotoGallery } from "@/components/PhotoGallery";
import { CoverSelector } from "@/components/CoverSelector";
import { resolvedCoverPath } from "@/lib/default-covers";
import { PriceHistorySection } from "@/components/PriceHistorySection";
import { PrivatePhotoSection } from "@/components/PrivatePhotoSection";
import { ShareSection } from "@/components/ShareSection";
import { Button } from "@/components/ui/button";
import { fetchBrokers } from "@/lib/brokers";
import { faArea, faDate, faDigits, faPrice } from "@/lib/fa";
import { LAND_CATEGORY_LABELS } from "@/lib/land";
import { useRole } from "@/lib/roles";
import { canManageProperty, canViewPrivateProperty } from "@/lib/property-access";
import {
  deleteProperty,
  fetchPropertyFor,
  isArchived,
  isEmtiazType,
  isLandType,
  isPresaleType,
  neighborhoodLabel,
  OWNERSHIP_LABELS,

  paymentSteps,
  presaleRemaining,
  propertyTypeLabel,
  SELLER_STATUS_LABELS,
  STATUS_LABELS,
  TRANSACTION_LABELS,
  updatePropertyOwnership,
  updatePropertyStatus,
  type OwnershipType,
  type PropertyStatus,
} from "@/lib/properties";


export const Route = createFileRoute("/listings/$id")({
  /** Optional broker context so «برگشت» returns to that broker's file list. */
  validateSearch: (search: Record<string, unknown>): { broker?: string } =>
    typeof search["broker"] === "string" && search["broker"]
      ? { broker: search["broker"] }
      : {},
  head: () => ({
    meta: [
      { title: "جزئیات ملک | املاک صدرا" },
      {
        name: "description",
        content: "مشاهده کامل مشخصات ملک، تصاویر، امکانات و اطلاعات تماس مالک.",
      },
      { property: "og:title", content: "جزئیات ملک" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        property: "og:description",
        content: "مشخصات کامل فایل ملکی همراه با تصاویر و اطلاعات مالک.",
      },
    ],
  }),
  component: DetailRoute,
  errorComponent: ({ error }) => (
    <div className="p-6 text-center text-sm text-destructive" role="alert">
      {(error as Error).message}
    </div>
  ),
  notFoundComponent: () => <div className="p-6 text-center text-sm">ملک پیدا نشد</div>,
});

function DetailRoute() {
  return <AuthGate>{(userId) => <Detail userId={userId} />}</AuthGate>;
}

function Row({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof MapPin;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-secondary/60 px-3 py-2">
      <Icon className="size-4 text-primary" />
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="ms-auto text-sm font-medium">{value}</span>
    </div>
  );
}

function Detail({ userId }: { userId: string }) {
  const { id } = Route.useParams();
  const { broker: brokerContext } = Route.useSearch();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { isAdmin, isCollaborator, loading: roleLoading } = useRole();

  const { data: property, isLoading, error } = useQuery({
    queryKey: ["property", id, userId, isAdmin ? "admin" : "owner-shared"],
    queryFn: () => fetchPropertyFor(id, isAdmin, userId),
    enabled: !roleLoading && (isAdmin || isCollaborator),
  });

  const { data: brokers } = useQuery({
    queryKey: ["brokers"],
    queryFn: fetchBrokers,
    enabled: isAdmin,
  });
  const broker = brokers?.find((item) => item.id === property?.broker_id) ?? null;

  const statusChange = useMutation({
    mutationFn: (status: PropertyStatus) => updatePropertyStatus(id, status),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["property", id] });
      await queryClient.invalidateQueries({ queryKey: ["properties"] });
      toast.success("وضعیت ملک به‌روزرسانی شد");
    },
    onError: () => toast.error("تغییر وضعیت ناموفق بود"),
  });

  const ownershipChange = useMutation({
    mutationFn: (ownership: OwnershipType) => updatePropertyOwnership(id, ownership),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["property", id] });
      await queryClient.invalidateQueries({ queryKey: ["properties"] });
      toast.success("نوع ملک به‌روزرسانی شد");
    },
    onError: () => toast.error("تغییر نوع ملک ناموفق بود"),
  });

  const removal = useMutation({
    mutationFn: () => {
      if (!isAdmin) throw new Error("دسترسی مجاز نیست");
      return deleteProperty(id);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["properties"] });
      toast.success("ملک حذف شد");
      router.navigate({ to: "/listings" });
    },
    onError: () => toast.error("حذف ناموفق بود"),
  });

  if (isLoading || roleLoading) {
    return (
      <AppShell title="جزئیات ملک">
        <div className="flex justify-center py-16">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      </AppShell>
    );
  }

  if (error || !property || !(isAdmin || isCollaborator)) return <AppShell title="جزئیات ملک"><p role="alert" className="text-destructive">{error instanceof Error ? error.message : "دسترسی مجاز نیست"}</p></AppShell>;
  const access = { userId, isAdmin };
  const canManage = canManageProperty(access, property);
  const canViewPrivate = canViewPrivateProperty(access, property);
  const safeBrokerContext = isAdmin ? brokerContext : undefined;

  return (
    <AppShell
      title={property.title}
      subtitle={`${property.file_code !== null ? `کد فایل ${faDigits(property.file_code)} • ` : ""}${STATUS_LABELS[property.status]}`}
    >
      <div className="space-y-4">
        <Button
          type="button"
          variant="secondary"
          className="h-11 w-full justify-start gap-2"
          onClick={() =>
            safeBrokerContext
              ? router.navigate({ to: "/brokers/$id", params: { id: safeBrokerContext } })
              : router.navigate({ to: "/listings" })
          }
        >
          <ArrowRight className="size-4" />
          {safeBrokerContext ? "برگشت به فایل‌های همین دلال" : "بازگشت به املاک"}
        </Button>
        {resolvedCoverPath(property) ? null : (
          <DefaultCover type={property.property_type} className="h-44 w-full rounded-2xl" />
        )}
        <PhotoGallery
          paths={(() => {
            const c = resolvedCoverPath(property);
            return c ? [c, ...property.photos.filter((p) => p !== c)] : property.photos;
          })()}
          alt={property.title}
        />
        {canManage ? <CoverSelector property={property} canManage={canManage} /> : null}
        {isAdmin ? <PrivatePhotoSection property={property} /> : null}
        {!isAdmin && canViewPrivate && property.private_photos.length ? (
          <section className="space-y-2"><h2 className="text-sm font-bold">عکس‌های خصوصی ملک</h2><PhotoGallery paths={property.private_photos} alt="عکس خصوصی ملک" /></section>
        ) : null}


        <section className="surface-card space-y-2 p-4">
          <p className="text-lg font-bold text-primary">
            {isEmtiazType(property.property_type)
              ? `${faPrice(property.price)} — قیمت فروش امتیاز`
              : property.transaction_type === "sale"
                ? faPrice(property.price)
                : `${faPrice(property.deposit)} رهن`}
          </p>
          {property.transaction_type !== "sale" ? (
            <p className="text-sm text-muted-foreground">
              اجاره ماهانه: {faPrice(property.monthly_rent)}
            </p>
          ) : null}
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-4" />
            {property.city}
            {property.phase ? ` — ${property.phase}` : ""}
            {property.neighborhood ? ` — ${neighborhoodLabel(property.neighborhood)}` : ""}
            {property.street ? ` — ${property.street}` : ""}
            {canViewPrivate && property.address ? ` — ${property.address}` : ""}
          </p>
        </section>

        {isEmtiazType(property.property_type) ? (
          <section className="surface-card space-y-2 p-4">
            <h2 className="text-sm font-bold">مبالغ امتیاز</h2>
            <Row icon={Landmark} label="قیمت فروش امتیاز" value={faPrice(property.price)} />
            <Row
              icon={Landmark}
              label="قیمت واریزی"
              value={faPrice(property.deposited_amount)}
            />
            {property.company_payable_amount ? (
              <Row
                icon={Landmark}
                label="مبلغ قابل پرداخت به شرکت"
                value={faPrice(property.company_payable_amount)}
              />
            ) : null}
            {property.company_payment_terms ? (
              <p className="text-sm leading-7 text-muted-foreground">
                شرایط پرداخت به شرکت: {property.company_payment_terms}
              </p>
            ) : null}
          </section>
        ) : null}

        {isPresaleType(property.property_type) ? (
          <section className="surface-card space-y-2 p-4">
            <h2 className="text-sm font-bold">برنامه پرداخت</h2>
            <Row icon={Landmark} label="قیمت کل" value={faPrice(property.price)} />
            {property.unit_number ? (
              <Row
                icon={Building}
                label="شماره واحد"
                value={faDigits(property.unit_number)}
              />
            ) : null}
            {paymentSteps(property.payment_plan).map((step, index) => (
              <Row
                key={index}
                icon={Calendar}
                label={step.title || `مرحله ${faDigits(index + 1)}`}
                value={`${faPrice(step.amount)}${step.note ? ` — ${step.note}` : ""}`}
              />
            ))}
            <Row
              icon={Landmark}
              label="باقی‌مانده"
              value={faPrice(
                presaleRemaining(property.price, paymentSteps(property.payment_plan)),
              )}
            />
            {property.payment_terms ? (
              <p className="text-sm leading-7 text-muted-foreground">
                شرایط پرداخت: {property.payment_terms}
              </p>
            ) : null}
          </section>
        ) : null}


        {/* null/absent seller_status = unknown: no badge, nothing inferred. */}
        {property.seller_status === "available" || property.seller_status === "unavailable" ? (
          <div className="flex">
            <span
              className={
                property.seller_status === "available"
                  ? "rounded-full bg-success/15 px-3 py-1 text-xs font-semibold text-success"
                  : "rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground"
              }
            >
              {SELLER_STATUS_LABELS[property.seller_status]}
            </span>
          </div>
        ) : null}

        <section className="grid gap-2">
          <Row
            icon={Landmark}
            label="نوع ملک"
            value={
              property.ownership_type
                ? OWNERSHIP_LABELS[property.ownership_type]
                : "تعیین نشده"
            }
          />
          <Row
            icon={propertyTypeIcon(property.property_type)}
            label="کاربری"
            value={`${propertyTypeLabel(property.property_type)} • ${TRANSACTION_LABELS[property.transaction_type]}`}
          />

          {isLandType(property.property_type) && property.land_category ? (
            <Row
              icon={MapPin}
              label="دسته زمین"
              value={LAND_CATEGORY_LABELS[property.land_category] ?? property.land_category}
            />
          ) : null}
          {isLandType(property.property_type) && property.land_zone ? (
            <Row icon={MapPin} label="محدوده" value={property.land_zone} />
          ) : null}
          {isLandType(property.property_type) && property.plot_number ? (
            <Row icon={Landmark} label="پلاک" value={faDigits(property.plot_number)} />
          ) : null}

          <Row icon={Ruler} label="متراژ" value={faArea(property.area)} />
          {property.bedrooms !== null ? (
            <Row icon={Boxes} label="اتاق خواب" value={faDigits(property.bedrooms)} />
          ) : null}
          {property.floor !== null ? (
            <Row icon={MoveVertical} label="طبقه" value={faDigits(property.floor)} />
          ) : null}
          {property.total_floors !== null ? (
            <Row icon={Building} label="کل طبقات" value={faDigits(property.total_floors)} />
          ) : null}
          {property.building_age !== null ? (
            <Row
              icon={Calendar}
              label="سن بنا"
              value={`${faDigits(property.building_age)} سال`}
            />
          ) : null}
          <Row
            icon={Car}
            label="امکانات"
            value={
              [
                property.parking ? "پارکینگ" : null,
                property.elevator ? "آسانسور" : null,
                property.storage ? "انباری" : null,
              ]
                .filter(Boolean)
                .join(" • ") || "—"
            }
          />
          {/* File age is internal: a collaborator must not judge a file as
              "old, probably sold" — they should ask for a fresh price instead. */}
          {isAdmin ? (
            <Row icon={Calendar} label="تاریخ ثبت" value={faDate(property.created_at)} />
          ) : null}
        </section>

        {property.description ? (
          <section className="surface-card p-4">
            <h2 className="text-sm font-bold">توضیحات</h2>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">
              {property.description}
            </p>
          </section>
        ) : null}

        {canViewPrivate && property.notes ? (
          <section className="surface-card p-4">
            <h2 className="text-sm font-bold">یادداشت داخلی</h2>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">{property.notes}</p>
          </section>
        ) : null}

        {canViewPrivate ? (
        <section className="surface-card space-y-3 p-4">
          <h2 className="text-sm font-bold">مالک</h2>
          <p className="flex items-center gap-2 text-sm">
            <User className="size-4 text-primary" />
            {property.owner_name || "—"}
          </p>
          {property.owner_phone ? (
            <a
              href={`tel:${property.owner_phone}`}
              className="flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-sm font-semibold text-primary"
            >
              <Phone className="size-4" />
              <span dir="ltr">{faDigits(property.owner_phone)}</span>
              <ArrowUpRightFromSquare className="ms-auto size-3.5" />
            </a>
          ) : null}
          {property.owner_phone ? (
            <Button
              type="button"
              variant="outline"
              className="h-10 w-full"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(property.owner_phone ?? "");
                  toast.success("شماره کپی شد");
                } catch {
                  toast.error("کپی ناموفق بود");
                }
              }}
            >
              <Copy className="size-4" />
              کپی شماره مالک
            </Button>
          ) : null}
        </section>
        ) : null}

        {isAdmin ? (
        <section className="surface-card space-y-3 p-4">
          <h2 className="text-sm font-bold">منبع فایل</h2>
          {broker ? (
            <>
              <p className="flex items-center gap-2 text-sm">
                <Users className="size-4 text-primary" />
                {broker.name}
                {broker.agency ? (
                  <span className="text-xs text-muted-foreground">({broker.agency})</span>
                ) : null}
              </p>
              {broker.phone ? (
                <a
                  href={`tel:${broker.phone}`}
                  className="flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-sm font-semibold text-primary"
                >
                  <Phone className="size-4" />
                  <span dir="ltr">{faDigits(broker.phone)}</span>
                  <ArrowUpRightFromSquare className="ms-auto size-3.5" />
                </a>
              ) : null}
              <Button asChild variant="secondary" className="h-10 w-full">
                <Link to="/brokers/$id" params={{ id: broker.id }}>
                  مشاهده صفحه این دلال
                </Link>
              </Button>
            </>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Users className="size-4" />
              فایل شخصی
            </p>
          )}
        </section>
        ) : null}

        {isAdmin ? <ShareSection propertyId={property.id} /> : null}

        {isAdmin ? <MatchingCustomers property={property} /> : null}

        {canViewPrivate ? (
          <PriceHistorySection property={property} userId={userId} canEdit={canViewPrivate} />
        ) : null}

        {isAdmin ? (
          <FollowUpSection propertyId={property.id} userId={userId} canEdit={isAdmin} />
        ) : null}

        {canManage ? (
          <section className="surface-card space-y-3 p-4">
            <h2 className="text-sm font-bold">نوع ملک (ملکی / اوقاف)</h2>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(OWNERSHIP_LABELS) as OwnershipType[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  disabled={ownershipChange.isPending}
                  onClick={() => ownershipChange.mutate(key)}
                  className={`h-10 rounded-xl border text-xs font-medium transition-colors ${
                    property.ownership_type === key
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  {OWNERSHIP_LABELS[key]}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {canManage ? (
          <section className="surface-card space-y-3 p-4">
            <h2 className="text-sm font-bold">تغییر وضعیت</h2>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(STATUS_LABELS) as PropertyStatus[]).filter((key) => isAdmin || key !== "archived").map((key) => (
                <button
                  key={key}
                  type="button"
                  disabled={statusChange.isPending}
                  onClick={() => statusChange.mutate(key)}
                  className={`h-10 rounded-xl border text-xs font-medium transition-colors ${
                    property.status === key
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  {STATUS_LABELS[key]}
                </button>
              ))}
            </div>
            {isAdmin ? isArchived(property) ? (
              <>
                <p className="rounded-xl bg-secondary/60 p-3 text-[11px] leading-5 text-muted-foreground">
                  این فایل بایگانی شده است؛ همه اطلاعات، تصاویر، قیمت‌ها و تاریخچه آن حفظ شده
                  است.
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  className="h-11 w-full"
                  disabled={statusChange.isPending}
                  onClick={() => statusChange.mutate("active")}
                >
                  بازگشت به فایل‌های فعال
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="secondary"
                className="h-11 w-full"
                disabled={statusChange.isPending}
                onClick={() => statusChange.mutate("archived")}
              >
                انتقال به بایگانی (بدون حذف اطلاعات)
              </Button>
            ) : null}
          </section>
        ) : null}

        {canManage ? (
          <div className="flex gap-2">
            <Button asChild className="h-11 flex-1">
              <Link
                to="/listings/$id/edit"
                params={{ id: property.id }}
                {...(safeBrokerContext ? { search: { broker: safeBrokerContext } } : {})}
              >
                ویرایش
              </Link>
            </Button>
            {isAdmin ? <Button
              variant="destructive"
              className="h-11"
              disabled={removal.isPending}
              onClick={() => {
                if (window.confirm("این ملک همراه با تاریخچه پیگیری‌هایش حذف شود؟")) removal.mutate();
              }}
            >
              {removal.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
            </Button> : null}
          </div>
        ) : (
          <p className="rounded-xl bg-secondary/60 p-3 text-center text-xs text-muted-foreground">
            شما به‌عنوان همکار این فایل را مشاهده می‌کنید؛ اطلاعات مالک، دلال و تصاویر خصوصی نمایش
            داده نمی‌شود.
          </p>
        )}
      </div>
    </AppShell>
  );
}
