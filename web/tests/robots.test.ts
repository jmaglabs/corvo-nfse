import { expect, it } from "vitest";
import robots from "@/app/robots";

it("keeps every crawler out of a private instance", () => {
  expect(robots()).toEqual({ rules: [{ userAgent: "*", disallow: "/" }] });
});
