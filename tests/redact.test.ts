import { describe, expect, it } from "vitest";
import {
  maskContacts,
  maskNumbers,
  maskTerms,
  parseSensitiveTerms,
  redactModelText,
  redactPass1,
  redactPass2,
} from "../core/redact";

describe("maskContacts", () => {
  it("masks emails", () => {
    expect(maskContacts("write to jo.smith+test@mail.example.com today")).toBe("write to [EMAIL] today");
  });

  it("masks phone numbers in common shapes", () => {
    for (const phone of ["415-555-0142", "(415) 555-0142", "415.555.0142", "+1 415 555 0142", "4155550142", "555-0142"]) {
      expect(maskContacts(`call ${phone} now`)).toBe("call [PHONE] now");
    }
  });

  it("does not treat years or year ranges as phones", () => {
    expect(maskContacts("from 2019 to 2021")).toBe("from 2019 to 2021");
    expect(maskContacts("in 2019-2021 we grew")).toBe("in 2019-2021 we grew");
  });
});

describe("maskTerms", () => {
  it("masks terms case-insensitively as whole words, longest first", () => {
    const terms = ["Project Falcon", "Falcon", "zephyr"];
    expect(maskTerms("project falcon and Falcon and ZEPHYR", terms)).toBe("[TERM] and [TERM] and [TERM]");
  });

  it("does not mask inside other words", () => {
    expect(maskTerms("falconry is fun", ["falcon"])).toBe("falconry is fun");
  });

  it("escapes regex characters in terms", () => {
    expect(maskTerms("we used C++ (v2) here", ["C++ (v2)"])).toBe("we used [TERM] here");
  });

  it("does nothing with no terms", () => {
    expect(maskTerms("plain text", [])).toBe("plain text");
  });
});

describe("parseSensitiveTerms", () => {
  it("splits on commas and newlines and trims", () => {
    expect(parseSensitiveTerms(" Alpha, Beta Team ,\nGamma,, ")).toEqual(["Alpha", "Beta Team", "Gamma"]);
    expect(parseSensitiveTerms(undefined)).toEqual([]);
  });
});

describe("maskNumbers", () => {
  const cases: [string, string][] = [
    ["revenue grew $1.2M", "revenue grew [NUM$]"],
    ["a $300k budget", "a [NUM$] budget"],
    ["$ 2.5 million saved", "[NUM$] saved"],
    ["2 million dollars", "[NUM$]"],
    ["two million dollars", "[NUM$]"],
    ["conversion up 40%", "conversion up [NUM%]"],
    ["a 20-30% lift", "a [NUM%] lift"],
    ["12.5 percent fewer tickets", "[NUM%] fewer tickets"],
    ["forty percent of users", "[NUM%] of users"],
    ["1,200 merchants", "[NUM] merchants"],
    ["10k signups", "[NUM] signups"],
    ["3x faster", "[NUM] faster"],
    ["in 2021", "in [NUM]"],
    ["from 2019 to 2021", "from [NUM] to [NUM]"],
  ];
  it.each(cases)("%s", (input, expected) => {
    expect(maskNumbers(input)).toBe(expected);
  });

  it("leaves digits inside words like B2B", () => {
    expect(maskNumbers("our B2B and P2P flows")).toBe("our B2B and P2P flows");
  });

  it("does not re-mask existing placeholders", () => {
    const once = maskNumbers("up 40% to $3M across 7 teams");
    expect(maskNumbers(once)).toBe(once);
    expect(once).toBe("up [NUM%] to [NUM$] across [NUM] teams");
  });
});

describe("redactPass1", () => {
  it("masks contacts before numbers, so phone digits are not split into [NUM]", () => {
    expect(redactPass1("call 415-555-0142 about the 15% drop", [])).toBe("call [PHONE] about the [NUM%] drop");
  });

  it("masks terms and leaves no digits", () => {
    const out = redactPass1("At Acme Robotics, Project Falcon cut churn 18% and saved $40k, 2 weeks early.", [
      "Acme Robotics",
      "Project Falcon",
    ]);
    expect(out).toBe("At [TERM], [TERM] cut churn [NUM%] and saved [NUM$], [NUM] weeks early.");
    expect(out).not.toMatch(/\d/);
  });
});

describe("redactPass2", () => {
  it("masks full names, name parts and possessives", () => {
    const out = redactPass2("Dana Whitfield said no. Later Dana's manager and Whitfield agreed.", ["Dana Whitfield"]);
    expect(out).toBe("[PERSON] said no. Later [PERSON]'s manager and [PERSON] agreed.");
  });

  it("matches full names case-insensitively", () => {
    expect(redactPass2("then priya sharma joined", ["Priya Sharma"])).toBe("then [PERSON] joined");
  });

  it("only masks capitalized name parts, so common words survive", () => {
    expect(redactPass2("Will Ortega said we will ship. Will agreed.", ["Will Ortega"])).toBe(
      "[PERSON] said we will ship. [PERSON] agreed.",
    );
  });

  it("does nothing with no names", () => {
    expect(redactPass2("no names here", [])).toBe("no names here");
  });
});

describe("redactModelText", () => {
  it("masks names, contacts and terms, but keeps delivery numbers", () => {
    const out = redactModelText(
      "Name Dana's call at Acme Robotics and aim for about 2 minutes. Mail dana@example.com.",
      ["Dana"],
      ["Acme Robotics"],
    );
    expect(out).toBe("Name [PERSON]'s call at [TERM] and aim for about 2 minutes. Mail [EMAIL].");
  });
});
