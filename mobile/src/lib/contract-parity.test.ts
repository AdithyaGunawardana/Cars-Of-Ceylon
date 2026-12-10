import { buildVehicleInput, emptyVehicleFields, type VehicleFormFields } from "./vehicle-form";
import { REPORT_REASON_MAX, REPORT_REASON_MIN } from "./report-form";
import { validateEventDraft, SOURCE_URL_MAX } from "./event-form";
import { MODERATION_REASON_MAX, MODERATION_REASON_MIN } from "./moderation-form";
import { BIO_MAX, CAPTION_MAX, NAME_MAX, NAME_MIN, PASSWORD_MAX, PASSWORD_MIN } from "./account-form";
import { USER_SEARCH_MAX_QUERY, USER_SEARCH_MIN_QUERY } from "./user-search";
import { BODY_TYPES, FUEL_TYPES, TRANSMISSIONS } from "./types";

// @types/node is not a mobile dependency, so declare the few Node globals this test needs.
declare const __dirname: string;
declare const require: (id: string) => any;
const { readFileSync } = require("fs") as { readFileSync: (path: string, encoding: string) => string };
const { resolve } = require("path") as { resolve: (...parts: string[]) => string };

// Drift guard: mobile cannot import web code, so these tests read the web contract SOURCE as text and check that the
// numeric limits mobile enforces are the ones the web zod schemas declare. If a web limit changes, this fails.

const webLib = resolve(__dirname, "../../../web/src/lib");
const read = (file: string) => readFileSync(resolve(webLib, file), "utf8");
const vehicleContracts = read("contracts/vehicle-contracts.ts");
const reportContracts = read("contracts/report-contracts.ts");
const attributes = read("vehicle-attributes.ts");
const moderationContracts = read("contracts/moderation-contracts.ts");
const userContracts = read("contracts/user-contracts.ts");
const photoContracts = read("contracts/photo-contracts.ts");
const registerRoute = read("../app/api/auth/register/route.ts");

/** Returns the zod chain text of `field:` inside the named schema's source. */
function chain(source: string, schema: string, field: string): string {
  const start = source.indexOf(`export const ${schema}`);
  expect(start).toBeGreaterThan(-1);
  const match = new RegExp(`\\b${field}:\\s*([^\\n]*)`).exec(source.slice(start));
  expect(match).not.toBeNull();
  return match![1];
}

function limits(zodChain: string) {
  const num = (name: string) => {
    const m = new RegExp(`\\.${name}\\(([\\d_]+)\\)`).exec(zodChain);
    return m ? Number(m[1].replace(/_/g, "")) : undefined;
  };
  return { min: num("min"), max: num("max") };
}

const valid: VehicleFormFields = { ...emptyVehicleFields, uniqueIdentifier: "CHS-1001", manufacturer: "Austin", model: "A40", year: "1960" };
const ok = (override: Partial<VehicleFormFields>) => buildVehicleInput({ ...valid, ...override }).ok;

describe("vehicle form limits mirror createVehicleRequestSchema", () => {
  const c = (field: string) => limits(chain(vehicleContracts, "createVehicleRequestSchema", field));

  it("uniqueIdentifier 2-40", () => {
    expect(c("uniqueIdentifier")).toEqual({ min: 2, max: 40 });
    expect(ok({ uniqueIdentifier: "ab" })).toBe(true);
    expect(ok({ uniqueIdentifier: "a" })).toBe(false);
    expect(ok({ uniqueIdentifier: "x".repeat(40) })).toBe(true);
    expect(ok({ uniqueIdentifier: "x".repeat(41) })).toBe(false);
  });

  it("licensePlate 2-20, optional", () => {
    expect(c("licensePlate")).toEqual({ min: 2, max: 20 });
    expect(ok({ licensePlate: "" })).toBe(true);
    expect(ok({ licensePlate: "a" })).toBe(false);
    expect(ok({ licensePlate: "x".repeat(20) })).toBe(true);
    expect(ok({ licensePlate: "x".repeat(21) })).toBe(false);
  });

  it("manufacturer 2-80 and model 1-80", () => {
    expect(c("manufacturer")).toEqual({ min: 2, max: 80 });
    expect(c("model")).toEqual({ min: 1, max: 80 });
    expect(ok({ manufacturer: "x".repeat(81) })).toBe(false);
    expect(ok({ manufacturer: "x" })).toBe(false);
    expect(ok({ model: "x".repeat(80) })).toBe(true);
    expect(ok({ model: "x".repeat(81) })).toBe(false);
    expect(ok({ model: "" })).toBe(false);
  });

  it("year is an integer 1886-2100", () => {
    expect(c("year")).toEqual({ min: 1886, max: 2100 });
    expect(ok({ year: "1885" })).toBe(false);
    expect(ok({ year: "1886" })).toBe(true);
    expect(ok({ year: "2100" })).toBe(true);
    expect(ok({ year: "2101" })).toBe(false);
    expect(ok({ year: "1960.5" })).toBe(false);
  });

  it("description max 5000", () => {
    expect(c("description")).toEqual({ min: undefined, max: 5000 });
    expect(ok({ description: "x".repeat(5000) })).toBe(true);
    expect(ok({ description: "x".repeat(5001) })).toBe(false);
  });

  it("attribute limits match vehicleAttributesSchema", () => {
    const a = (field: string) => limits(chain(attributes, "vehicleAttributesSchema", field));
    expect(a("color")).toEqual({ min: 1, max: 40 });
    expect(a("engineCc")).toEqual({ min: 1, max: 20000 });
    expect(a("odometerKm")).toEqual({ min: 0, max: 5_000_000 });
    expect(ok({ color: "x".repeat(41) })).toBe(false);
    expect(ok({ engineCc: "20001" })).toBe(false);
    expect(ok({ odometerKm: "5000001" })).toBe(false);
  });

  it("enum options equal the web lists", () => {
    const list = (name: string) => {
      const m = new RegExp(`export const ${name} = \\[([^\\]]*)\\]`).exec(attributes);
      return [...m![1].matchAll(/"([A-Z_]+)"/g)].map((x) => x[1]);
    };
    expect([...FUEL_TYPES]).toEqual(list("FUEL_TYPES"));
    expect([...TRANSMISSIONS]).toEqual(list("TRANSMISSIONS"));
    expect([...BODY_TYPES]).toEqual(list("BODY_TYPES"));
  });
});

describe("report reason mirrors createReportRequestSchema", () => {
  it("reason 5-2000", () => {
    const l = limits(chain(reportContracts, "createReportRequestSchema", "reason"));
    expect(l).toEqual({ min: REPORT_REASON_MIN, max: REPORT_REASON_MAX });
  });
});

describe("event draft mirrors createVehicleEventRequestSchema", () => {
  it("title 2-140 and details max 5000", () => {
    expect(limits(chain(vehicleContracts, "createVehicleEventRequestSchema", "title"))).toEqual({ min: 2, max: 140 });
    expect(limits(chain(vehicleContracts, "createVehicleEventRequestSchema", "details"))).toEqual({ min: undefined, max: 5000 });
    const draft = { type: "NOTE", title: "ab", details: "", sourceUrl: "" };
    expect(validateEventDraft({ ...draft, title: "a" })).not.toBeNull();
    expect(validateEventDraft({ ...draft, title: "x".repeat(141) })).not.toBeNull();
    expect(validateEventDraft({ ...draft, details: "x".repeat(5001) })).not.toBeNull();
  });
});

describe("T100 limits mirror web contracts", () => {
  it("event sourceUrl max 500 (httpUrlSchema)", () => {
    const start = vehicleContracts.indexOf("export const httpUrlSchema");
    expect(start).toBeGreaterThan(-1);
    const block = vehicleContracts.slice(start, vehicleContracts.indexOf(";", start));
    expect(limits(block.replace(/\s+/g, ""))).toEqual({ min: undefined, max: SOURCE_URL_MAX });
  });

  it("moderation reason 3-1000", () => {
    const m = /const reason = ([^\n]*)/.exec(moderationContracts);
    expect(m).not.toBeNull();
    expect(limits(m![1])).toEqual({ min: MODERATION_REASON_MIN, max: MODERATION_REASON_MAX });
  });

  it("name 2-100 and bio max 500 (updateAccountSchema), register name and password", () => {
    expect(limits(chain(userContracts, "updateAccountSchema", "name"))).toEqual({ min: NAME_MIN, max: NAME_MAX });
    expect(limits(chain(userContracts, "updateAccountSchema", "bio"))).toEqual({ min: undefined, max: BIO_MAX });
    const registerStart = registerRoute.indexOf("const registerSchema");
    expect(limits(/name:\s*([^\n]*)/.exec(registerRoute.slice(registerStart))![1])).toEqual({ min: NAME_MIN, max: NAME_MAX });
  });

  it("password 8-128 (changePassword, register, reset)", () => {
    expect(limits(chain(userContracts, "changePasswordSchema", "newPassword"))).toEqual({ min: PASSWORD_MIN, max: PASSWORD_MAX });
    expect(limits(chain(userContracts, "resetPasswordSchema", "password"))).toEqual({ min: PASSWORD_MIN, max: PASSWORD_MAX });
    const start = registerRoute.indexOf("const registerSchema");
    expect(start).toBeGreaterThan(-1);
    const m = /password:\s*([^\n]*)/.exec(registerRoute.slice(start));
    expect(limits(m![1])).toEqual({ min: PASSWORD_MIN, max: PASSWORD_MAX });
  });

  it("photo caption max 500 (finalize and update)", () => {
    expect(limits(chain(photoContracts, "photoFinalizeRequestSchema", "caption"))).toEqual({ min: undefined, max: CAPTION_MAX });
    expect(limits(chain(photoContracts, "updatePhotoRequestSchema", "caption"))).toEqual({ min: undefined, max: CAPTION_MAX });
  });
});

describe("people search limits mirror user-contracts", () => {
  it("query length constants match", () => {
    expect(userContracts).toMatch(/USER_SEARCH_MIN_QUERY = 2;/);
    expect(userContracts).toMatch(/USER_SEARCH_MAX_QUERY = 100;/);
    expect(USER_SEARCH_MIN_QUERY).toBe(2);
    expect(USER_SEARCH_MAX_QUERY).toBe(100);
  });
});
