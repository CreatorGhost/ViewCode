import { describe, expect, it } from "vite-plus/test";

import { matchesSlashSkillQuery, scoreSlashSkillQuery } from "./composerSlashSkillSearch";

const browserSkill = {
  name: "browser",
  path: "/skills/browser/SKILL.md",
  enabled: true,
  shortDescription: "Open and control the in-app browser",
};

describe("matchesSlashSkillQuery", () => {
  it("matches the rendered skill prefix", () => {
    expect(matchesSlashSkillQuery(browserSkill, "skill")).toBe(true);
    expect(matchesSlashSkillQuery(browserSkill, "skill:brow")).toBe(true);
  });

  it("fuzzy-matches skill names and display names, ranking prefix matches first", () => {
    const skill = {
      name: "deploy-prod",
      path: "/tmp/deploy-prod/SKILL.md",
      enabled: true,
      displayName: "Ship Production",
    };

    expect(scoreSlashSkillQuery(skill, "dpl")).not.toBeNull();
    expect(scoreSlashSkillQuery(skill, "shpp")).not.toBeNull();
    expect(scoreSlashSkillQuery(skill, "deploy")).toBeLessThan(scoreSlashSkillQuery(skill, "dpl")!);
  });
});
