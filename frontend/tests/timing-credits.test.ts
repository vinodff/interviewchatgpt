import { describe, expect, it } from "vitest";
import { userShape, type UserRow } from "../lib/supabase-server";

describe("plan minutes and free trial timing calculation", () => {
  const makeMockDb = (secondsUsed: number) => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { seconds: secondsUsed } }),
          }),
        }),
      }),
    }),
  });

  it("gives brand new free user 5 free minutes", async () => {
    const mockDb = makeMockDb(0);
    const row: UserRow = {
      id: "usr_1",
      email: "test@example.com",
      name: "Test User",
      plan: "free",
      github_username: "",
      github_verified_id: null,
      github_verified_username: "",
      profile: {},
      preferences: {},
      stripe_customer_id: null,
      cf_customer_id: null,
      credit_seconds: 0,
    };

    const user = await userShape(mockDb as unknown as Parameters<typeof userShape>[0], row);
    expect(user.minute_limit).toBe(5);
    expect(user.minutes_used).toBe(0);
    expect((user.minute_limit as number) - user.minutes_used).toBe(5);
    expect(user.credit_minutes_remaining).toBe(5);
  });

  it("shows 0 minutes remaining after user uses the 5 free minutes", async () => {
    const mockDb = makeMockDb(300); // 5 minutes used
    const row: UserRow = {
      id: "usr_1",
      email: "test@example.com",
      name: "Test User",
      plan: "free",
      github_username: "",
      github_verified_id: null,
      github_verified_username: "",
      profile: {},
      preferences: {},
      stripe_customer_id: null,
      cf_customer_id: null,
      credit_seconds: 0,
    };

    const user = await userShape(mockDb as unknown as Parameters<typeof userShape>[0], row);
    expect(user.minute_limit).toBe(5);
    expect(user.minutes_used).toBe(5);
    expect((user.minute_limit as number) - user.minutes_used).toBe(0);
    expect(user.credit_minutes_remaining).toBe(0);
  });

  it("adds the full 20 minutes for Starter plan (total 25m), so after 5 free minutes the user gets 20m remaining", async () => {
    const mockDb = makeMockDb(300); // 5 minutes used during free trial
    const row: UserRow = {
      id: "usr_1",
      email: "test@example.com",
      name: "Test User",
      plan: "starter",
      github_username: "",
      github_verified_id: null,
      github_verified_username: "",
      profile: {},
      preferences: {},
      stripe_customer_id: null,
      cf_customer_id: null,
      credit_seconds: 1200, // 20 minutes purchased
    };

    const user = await userShape(mockDb as unknown as Parameters<typeof userShape>[0], row);
    // Total limit = 5 free + 20 purchased = 25
    expect(user.minute_limit).toBe(25);
    expect(user.minutes_used).toBe(5);
    // Remaining is 22 - 2 = 20 (NOT 18!)
    expect((user.minute_limit as number) - user.minutes_used).toBe(20);
    expect(user.credit_minutes_remaining).toBe(20);
  });

  it("adds the full 60 minutes for Pro plan (total 65m), so after 5 free minutes the user gets 60m remaining", async () => {
    const mockDb = makeMockDb(300); // 5 minutes used during free trial
    const row: UserRow = {
      id: "usr_1",
      email: "test@example.com",
      name: "Test User",
      plan: "pro",
      github_username: "",
      github_verified_id: null,
      github_verified_username: "",
      profile: {},
      preferences: {},
      stripe_customer_id: null,
      cf_customer_id: null,
      credit_seconds: 3600, // 60 minutes purchased
    };

    const user = await userShape(mockDb as unknown as Parameters<typeof userShape>[0], row);
    expect(user.minute_limit).toBe(65);
    expect(user.minutes_used).toBe(5);
    expect((user.minute_limit as number) - user.minutes_used).toBe(60);
    expect(user.credit_minutes_remaining).toBe(60);
  });

  it("adds the full 150 minutes for Value plan (total 155m), so after 5 free minutes the user gets 150m remaining", async () => {
    const mockDb = makeMockDb(300); // 5 minutes used during free trial
    const row: UserRow = {
      id: "usr_1",
      email: "test@example.com",
      name: "Test User",
      plan: "value",
      github_username: "",
      github_verified_id: null,
      github_verified_username: "",
      profile: {},
      preferences: {},
      stripe_customer_id: null,
      cf_customer_id: null,
      credit_seconds: 9000, // 150 minutes purchased
    };

    const user = await userShape(mockDb as unknown as Parameters<typeof userShape>[0], row);
    expect(user.minute_limit).toBe(155);
    expect(user.minutes_used).toBe(5);
    expect((user.minute_limit as number) - user.minutes_used).toBe(150);
    expect(user.credit_minutes_remaining).toBe(150);
  });

  it("preserves unused free minutes if user purchases before using them (total 25m remaining)", async () => {
    const mockDb = makeMockDb(0); // 0 minutes used
    const row: UserRow = {
      id: "usr_1",
      email: "test@example.com",
      name: "Test User",
      plan: "starter",
      github_username: "",
      github_verified_id: null,
      github_verified_username: "",
      profile: {},
      preferences: {},
      stripe_customer_id: null,
      cf_customer_id: null,
      credit_seconds: 1200, // 20 minutes purchased
    };

    const user = await userShape(mockDb as unknown as Parameters<typeof userShape>[0], row);
    expect(user.minute_limit).toBe(25);
    expect(user.minutes_used).toBe(0);
    expect((user.minute_limit as number) - user.minutes_used).toBe(25);
    expect(user.credit_minutes_remaining).toBe(25);
  });
});
