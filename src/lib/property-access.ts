/** UI defense-in-depth only; production must enforce the same rules in the DB. */
export interface PropertyAccess {
  userId: string;
  isAdmin: boolean;
}

export function canManageProperty(
  access: PropertyAccess | null,
  property: { user_id: string | null; status: string },
): boolean {
  return Boolean(access?.userId && (access.isAdmin ||
    (property.user_id === access.userId && property.status !== "archived")));
}

export function canViewPrivateProperty(
  access: PropertyAccess | null,
  property: { user_id: string | null },
): boolean {
  return Boolean(access?.userId && (access.isAdmin || property.user_id === access.userId));
}

export function canSetPropertyStatus(
  access: PropertyAccess | null,
  property: { user_id: string | null; status: string },
  status: string,
): boolean {
  return canManageProperty(access, property) &&
    (access?.isAdmin === true || ["active", "sold", "rented"].includes(status));
}

export interface PhotoMetadata {
  storage_path: string;
  user_id: string;
  property_id: string | null;
  visibility: string;
}

export function canReadOwnPhoto(access: PropertyAccess, photo: PhotoMetadata): boolean {
  return photo.user_id === access.userId &&
    photo.storage_path.split("/")[0] === access.userId &&
    ["public_listing", "private_property"].includes(photo.visibility);
}

/** Only registered, correctly associated private property photos; never OCR. */
export function ownPrivatePaths(
  access: PropertyAccess, property: { id: string; user_id: string | null; private_photos: string[] },
  metadata: PhotoMetadata[],
): string[] {
  if (!canViewPrivateProperty(access, property)) return [];
  return property.private_photos.filter((path) => metadata.some((photo) =>
    photo.storage_path === path && photo.visibility === "private_property" &&
    photo.storage_path.split("/")[0] === photo.user_id &&
    (photo.property_id === property.id || photo.property_id === null)));
}