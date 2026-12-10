// Written, not run: requires the Postgres container (coc_db), which was down when this was authored.
import { beforeEach, describe, expect, it } from "vitest";
import { GET as getProfile } from "@/app/api/users/[id]/route";
import { actAs, call, createUser, createVehicle, resetState } from "../support/harness";

describe("own PRIVATE vehicles in the profile list (real Postgres)", () => {
  beforeEach(resetState);

  it("shows PRIVATE vehicles to their owner only", async () => {
    const owner = await createUser();
    const other = await createUser();
    const publicVehicle = await createVehicle(owner, { visibility: "PUBLIC" });
    const privateVehicle = await createVehicle(owner, { visibility: "PRIVATE" });
    const params = { id: owner.id };

    actAs(owner);
    const own = await call(getProfile, { params });
    expect(own.status).toBe(200);
    expect(own.body.vehicles.map((v: { id: string }) => v.id).sort()).toEqual([publicVehicle.id, privateVehicle.id].sort());
    expect(own.body.stats.vehicleCount).toBe(2);

    actAs(other);
    const asOther = await call(getProfile, { params });
    expect(asOther.body.vehicles.map((v: { id: string }) => v.id)).toEqual([publicVehicle.id]);

    actAs(null);
    const anon = await call(getProfile, { params });
    expect(anon.body.vehicles.map((v: { id: string }) => v.id)).toEqual([publicVehicle.id]);
    expect(anon.body.stats.vehicleCount).toBe(1);
  });
});
