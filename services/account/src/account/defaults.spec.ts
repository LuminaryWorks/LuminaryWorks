import { inviteCodeFor } from "./defaults";

describe("inviteCodeFor", () => {
  it("uses a stable prefix from the subject", () => {
    expect(inviteCodeFor("ab-cd-ef")).toBe("INVABCDEF");
    expect(inviteCodeFor("!!!")).toBe("INVUSER");
  });
});
