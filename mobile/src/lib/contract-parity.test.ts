import { buildVehicleInput, emptyVehicleFields, type VehicleFormFields } from "./vehicle-form";
import { REPORT_REASON_MAX, REPORT_REASON_MIN } from "./report-form";
import { validateEventDraft } from "./event-form";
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
