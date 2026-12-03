-- Indexes for searchPublicVehicleIds (src/lib/vehicle-queries.ts). The expressions below must stay textually
-- identical to the ones used in that query, otherwise the planner cannot match them to the indexes.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Full-text: one document per vehicle (own fields) and one per timeline event.
CREATE INDEX "Vehicle_search_tsv_idx" ON "Vehicle" USING GIN (
  to_tsvector(
    'simple',
    "manufacturer" || ' ' || "model" || ' ' || "uniqueIdentifier" || ' ' || coalesce("licensePlate", '') || ' ' || coalesce("description", '')
  )
);
CREATE INDEX "VehicleEvent_search_tsv_idx" ON "VehicleEvent" USING GIN (
  to_tsvector('simple', "title" || ' ' || coalesce("details", ''))
);

-- Substring (ILIKE '%term%') matching.
CREATE INDEX "Vehicle_manufacturer_trgm_idx" ON "Vehicle" USING GIN ("manufacturer" gin_trgm_ops);
CREATE INDEX "Vehicle_model_trgm_idx" ON "Vehicle" USING GIN ("model" gin_trgm_ops);
CREATE INDEX "Vehicle_uniqueIdentifier_trgm_idx" ON "Vehicle" USING GIN ("uniqueIdentifier" gin_trgm_ops);
CREATE INDEX "Vehicle_licensePlate_trgm_idx" ON "Vehicle" USING GIN ("licensePlate" gin_trgm_ops);
CREATE INDEX "Vehicle_description_trgm_idx" ON "Vehicle" USING GIN ("description" gin_trgm_ops);
CREATE INDEX "VehicleEvent_title_trgm_idx" ON "VehicleEvent" USING GIN ("title" gin_trgm_ops);
CREATE INDEX "VehicleEvent_details_trgm_idx" ON "VehicleEvent" USING GIN ("details" gin_trgm_ops);
