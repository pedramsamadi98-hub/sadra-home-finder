import { beforeEach, describe, expect, mock, test } from "bun:test";
import { canManageProperty, canSetPropertyStatus, canViewPrivateProperty, canReadOwnPhoto, ownPrivatePaths } from "./property-access";

const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
let admin = false;
let active = true;
let currentUser = owner;
let directError = null;
let invisible = false;
let metadata = [];
let writes = [];
let rpcCalls = [];
let signed = [];
const row = () => ({ id: "property-1", user_id: owner, status: "active", broker_id: "existing-broker", photos: [], private_photos: [], owner_name: "Private owner", notes: "Private note" });
let property = row();
const client = {
  auth: { getUser: async () => ({ data: { user: currentUser ? { id: currentUser } : null }, error: null }) },
  from(table) {
    let operation = "select";
    let payload;
    const result = () => ({ data: table === "photo_visibility" ? metadata : table === "properties" ? [property] : [], error: directError });
    const q = {
      select() { return q; }, eq() { return q; }, in() { return q; }, order() { return q; },
      insert(value) { operation = "insert"; payload = value; return q; },
      update(value) { operation = "update"; payload = value; return q; },
      delete() { operation = "delete"; return q; },
      async maybeSingle() { return { data: invisible ? null : property, error: directError }; },
      async single() { writes.push({ table, operation, payload }); return { data: { id: property.id }, error: null }; },
      then(resolve, reject) {
        if (operation !== "select") writes.push({ table, operation, payload });
        return Promise.resolve(result()).then(resolve, reject);
      },
    };
    return q;
  },
  async rpc(name, args) {
    rpcCalls.push({ name, args });
    return { data: name === "shared_properties" ? [property] : "event-1", error: null };
  },
  storage: { from() { return { async createSignedUrls(paths) {
    signed.push(...paths);
    return { data: paths.map((path) => ({ path, signedUrl: `signed:${path}` })), error: null };
  } }; } },
};
mock.module("@/integrations/supabase/client", () => ({ supabase: client }));
mock.module("@/lib/roles", () => ({ fetchMyAccess: async () => ({ role: admin ? "admin" : "collaborator", isActive: active }) }));
const { emptyProperty, createProperty, updateProperty, fetchPropertyFor, setPropertyCover, updatePropertyStatus, addManualPriceEvent, deletePriceEvent, signedPhotoUrls, fetchPriceEvents, uploadPhotos } = await import("./properties");

beforeEach(() => {
  admin = false; active = true; currentUser = owner; directError = null; invisible = false;
  metadata = []; writes = []; rpcCalls = []; signed = []; property = row();
});

describe("collaborator property rules", () => {
  test("missing access fails closed", () => expect(canManageProperty(null, property)).toBe(false));
  test("owner edits own property", () => expect(canManageProperty({ userId: owner, isAdmin: false }, property)).toBe(true));
  test("non-owner cannot edit", () => expect(canManageProperty({ userId: other, isAdmin: false }, property)).toBe(false));
  test("admin manages another creator's property", () => expect(canManageProperty({ userId: other, isAdmin: true }, property)).toBe(true));
  test("owner sees own private fields", () => expect(canViewPrivateProperty({ userId: owner, isAdmin: false }, property)).toBe(true));
  test("non-owner cannot view private fields", () => expect(canViewPrivateProperty({ userId: other, isAdmin: false }, property)).toBe(false));
  for (const status of ["active", "sold", "rented"]) test(`owner can set ${status}`, () => expect(canSetPropertyStatus({ userId: owner, isAdmin: false }, property, status)).toBe(true));
  test("owner cannot archive", () => expect(canSetPropertyStatus({ userId: owner, isAdmin: false }, property, "archived")).toBe(false));
  test("owner cannot restore archived", () => expect(canSetPropertyStatus({ userId: owner, isAdmin: false }, { ...property, status: "archived" }, "active")).toBe(false));
  test("admin can restore archived", () => expect(canSetPropertyStatus({ userId: other, isAdmin: true }, { ...property, status: "archived" }, "active")).toBe(true));
  test("create strips spoofed ownership and binds authenticated ID", async () => {
    await createProperty({ ...emptyProperty, user_id: other }, owner);
    expect(writes[0].payload.user_id).toBe(owner);
  });
  test("create rejects mismatched user ID", async () => expect(createProperty(emptyProperty, other)).rejects.toThrow());
  test("create rejects broker assignment", async () => expect(createProperty({ ...emptyProperty, broker_id: "broker" }, owner)).rejects.toThrow());
  test("admin creation preserves broker assignment", async () => {
    admin = true; await createProperty({ ...emptyProperty, broker_id: "broker" }, owner);
    expect(writes[0].payload.broker_id).toBe("broker");
  });
  test("collaborator update omits broker and user ID without clearing existing broker", async () => {
    await updateProperty(property.id, { ...emptyProperty, broker_id: null, user_id: other });
    expect(writes[0].payload).not.toHaveProperty("broker_id");
    expect(writes[0].payload).not.toHaveProperty("user_id");
    expect(property.broker_id).toBe("existing-broker");
  });
  test("admin editing retains broker controls", async () => {
    admin = true; await updateProperty(property.id, { ...emptyProperty, broker_id: "new-broker" });
    expect(writes[0].payload.broker_id).toBe("new-broker");
  });
  test("direct-query errors never invoke shared fallback", async () => {
    directError = new Error("read failed");
    await expect(fetchPropertyFor(property.id, false, owner)).rejects.toThrow("read failed");
    expect(rpcCalls).toEqual([]);
  });
  test("invisible property uses sanitized shared fallback", async () => {
    invisible = true; const result = await fetchPropertyFor(property.id, false, owner);
    expect(result.owner_name).toBeNull(); expect(result.user_id).toBeNull(); expect(result.notes).toBeNull();
  });
  test("owner direct read preserves private information", async () => {
    const result = await fetchPropertyFor(property.id, false, owner);
    expect(result.owner_name).toBe("Private owner");
  });
  test("cover rejects non-public photos", async () => {
    property.photos = [`${owner}/public/photo.jpg`];
    metadata = [{ storage_path: property.photos[0], visibility: "private_ocr", user_id: owner, property_id: property.id }];
    await expect(setPropertyCover(property, property.photos[0])).rejects.toThrow();
    expect(writes).toEqual([]);
  });
  test("owner cannot archive through mutation helper", async () => expect(updatePropertyStatus(property.id, "archived")).rejects.toThrow());
  test("owner may read own price history", async () => expect(fetchPriceEvents(property.id)).resolves.toEqual([]));
  test("non-owner price read denied", async () => { currentUser = other; await expect(fetchPriceEvents(property.id)).rejects.toThrow(); });
  test("owner add keeps existing atomic price RPC", async () => {
    await addManualPriceEvent(property.id, { kind: "price", price: 100 });
    expect(rpcCalls[0]).toEqual({ name: "add_property_price_event", args: { _property_id: property.id, _kind: "price", _source: "manual", _price: 100, _verify: true } });
    expect(writes).toEqual([]);
  });
  test("non-owner price add denied", async () => { currentUser = other; await expect(addManualPriceEvent(property.id, { kind: "price", price: 100 })).rejects.toThrow(); expect(rpcCalls).toEqual([]); });
  test("owner price deletion denied", async () => { await expect(deletePriceEvent("event-1")).rejects.toThrow(); expect(writes).toEqual([]); });
  test("admin price deletion allowed", async () => { admin = true; await deletePriceEvent("event-1"); expect(writes[0].operation).toBe("delete"); });
  test("inactive access fails closed", async () => { active = false; await expect(createProperty(emptyProperty, owner)).rejects.toThrow(); });
  test("collaborator OCR upload denied before storage", async () => expect(uploadPhotos([], owner, "private_ocr")).rejects.toThrow());
});

describe("photo privacy", () => {
  const photo = (visibility, uploader = owner, propertyId = null) => ({ storage_path: `${uploader}/private/photo.jpg`, user_id: uploader, property_id: propertyId, visibility });
  test("own pre-property private uploads remain accessible", () => expect(canReadOwnPhoto({ userId: owner, isAdmin: false }, photo("private_property"))).toBe(true));
  test("own public staging uploads accessible", () => expect(canReadOwnPhoto({ userId: owner, isAdmin: false }, { ...photo("public_listing"), storage_path: `${owner}/public/photo.jpg` })).toBe(true));
  test("own OCR remains forbidden", () => expect(canReadOwnPhoto({ userId: owner, isAdmin: false }, photo("private_ocr"))).toBe(false));
  test("unknown private classification fails closed", () => expect(canReadOwnPhoto({ userId: owner, isAdmin: false }, photo("unknown"))).toBe(false));
  test("other uploader's private staging forbidden", () => expect(canReadOwnPhoto({ userId: owner, isAdmin: false }, photo("private_property", other))).toBe(false));
  test("metadata/folder mismatch forbidden", () => expect(canReadOwnPhoto({ userId: owner, isAdmin: false }, { ...photo("private_property"), storage_path: `${other}/private/photo.jpg` })).toBe(false));
  test("wrong property association forbidden", () => {
    const p = photo("private_property", owner, "different-property");
    expect(ownPrivatePaths({ userId: owner, isAdmin: false }, { ...property, private_photos: [p.storage_path] }, [p])).toEqual([]);
  });
  test("signing never requests own OCR, preserves URL alignment", async () => {
    const ocr = photo("private_ocr"); const visible = { ...photo("public_listing"), storage_path: `${owner}/public/visible.jpg` };
    metadata = [ocr, visible];
    expect(await signedPhotoUrls([ocr.storage_path, visible.storage_path])).toEqual(["", `signed:${visible.storage_path}`]);
    expect(signed).toEqual([visible.storage_path]);
  });
  test("hidden OCR links preserved when owner edits", async () => {
    const ocr = photo("private_ocr", owner, property.id); property.private_photos = [ocr.storage_path]; metadata = [ocr];
    await updateProperty(property.id, emptyProperty);
    expect(writes[0].payload.private_photos).toEqual([ocr.storage_path]);
  });
  test("unclassified public-array links preserved when owner edits", async () => {
    property.photos = [`${owner}/public/unclassified.jpg`];
    await updateProperty(property.id, emptyProperty);
    expect(writes[0].payload.photos).toEqual(property.photos);
  });
  test("property owner sees admin-uploaded legitimate private photo", () => {
    const p = photo("private_property", other, property.id);
    expect(ownPrivatePaths({ userId: owner, isAdmin: false }, { ...property, private_photos: [p.storage_path] }, [p])).toEqual([p.storage_path]);
  });
});