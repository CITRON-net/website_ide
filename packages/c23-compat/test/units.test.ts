// Fast checks that need no compiler: units, inventory and generated headers
// agree. `pnpm check` runs the toolchain checks.
import { describe, expect, it } from "vitest";
import { INVENTORY } from "../inventory.ts";
import { overlayHeaders } from "../scripts/overlay.ts";
import { loadUnits, type Unit } from "../scripts/units.ts";

const units = loadUnits();
const items = new Map(INVENTORY.map((item) => [item.id, item]));
const text = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes);

const fakeUnit = (id: string, parts: Partial<Unit>): Unit => ({
  id,
  dir: id,
  title: id,
  reference: "test",
  provides: ["test"],
  headers: new Map(),
  extends: new Map(),
  sources: new Map(),
  test: { source: "", expected: "" },
  failTests: new Map(),
  ...parts,
});

describe("inventory", () => {
  it("has unique item IDs", () => {
    expect(items.size).toBe(INVENTORY.length);
  });

  it("gives every gap a unit, a planned task or a note", () => {
    const provided = new Set(units.flatMap((unit) => unit.provides));
    const unplanned = INVENTORY.filter(
      (item) =>
        item.upstream !== "provided" &&
        !provided.has(item.id) &&
        item.plan === undefined &&
        item.note === undefined,
    );
    expect(unplanned.map((item) => item.id)).toEqual([]);
  });
});

describe("units", () => {
  it("provide only inventory items that the C library lacks, each once", () => {
    const seen = new Set<string>();
    for (const unit of units) {
      for (const id of unit.provides) {
        expect(items.get(id)?.upstream, `${unit.id}: ${id}`).toMatch(/^(missing|hidden|unlinked)$/);
        expect(seen.has(id), `${id} provided twice`).toBe(false);
        seen.add(id);
      }
    }
  });

  it("each have a test and something to add", () => {
    for (const unit of units) {
      expect(unit.test.expected.length, unit.id).toBeGreaterThan(0);
      expect(unit.headers.size + unit.extends.size, unit.id).toBeGreaterThan(0);
    }
  });

  it("mark every file that ends up in programs as MIT-0", () => {
    for (const unit of units) {
      for (const source of [
        ...unit.headers.values(),
        ...unit.extends.values(),
        ...unit.sources.values(),
      ]) {
        expect(source, unit.id).toContain("SPDX-License-Identifier: MIT-0");
      }
    }
  });
});

describe("overlay headers", () => {
  it("wrap an extended header and include each unit's additions in unit order", () => {
    const files = overlayHeaders([
      fakeUnit("a", { extends: new Map([["string.h", "/* a */"]]) }),
      fakeUnit("b", { extends: new Map([["string.h", "/* b */"]]) }),
    ]);
    const wrapper = text(files.get("c23-compat/include/string.h"));
    expect(wrapper).toContain("#include_next <string.h>");
    expect(wrapper.indexOf("__citron_c23compat/a/string.h")).toBeLessThan(
      wrapper.indexOf("__citron_c23compat/b/string.h"),
    );
    expect(text(files.get("c23-compat/include/__citron_c23compat/b/string.h"))).toBe("/* b */");
  });

  it("only add declarations for C23 and later", () => {
    const files = overlayHeaders([fakeUnit("a", { extends: new Map([["time.h", ""]]) })]);
    expect(text(files.get("c23-compat/include/time.h"))).toMatch(
      /#if defined\(__STDC_VERSION__\) && __STDC_VERSION__ >= 202311L\n#include <__citron_c23compat\/a\/time\.h>\n#endif/,
    );
  });

  it("refuse a header that two units both create, or that one creates and another extends", () => {
    const creates = fakeUnit("a", { headers: new Map([["stdbit.h", ""]]) });
    expect(() =>
      overlayHeaders([creates, fakeUnit("b", { headers: new Map([["stdbit.h", ""]]) })]),
    ).toThrow(/both a and b/);
    expect(() =>
      overlayHeaders([creates, fakeUnit("b", { extends: new Map([["stdbit.h", ""]]) })]),
    ).toThrow(/both new \(a\) and extended/);
  });
});
