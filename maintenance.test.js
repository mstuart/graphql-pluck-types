import test from "ava";
import pluckTypes from "./index.js";

for (const count of [1, 2, 3, 4]) {
  test(`preserves definitions around block quotes after ${count} backslashes`, (t) => {
    const description = `"""keep ${"\\".repeat(count)}""" # fake: String! still description"""`;
    const sdl = `${description} type User { ${description} id: ID! } enum Role { ${description} USER }`;
    t.is(
      pluckTypes(sdl),
      "export interface User {\n\tid: string;\n}\n\nexport enum Role {\n\tUSER = 'USER',\n}\n"
    );
  });
}

for (const expression of [
  "string|number",
  "string & {value: number}",
  "() => string",
  "keyof Record<string, number>",
]) {
  test(`preserves scalar list element precedence for ${expression}`, (t) => {
    const result = pluckTypes("type Query { values: [Value!]! }", {
      scalars: { Value: expression },
    });
    t.is(
      result,
      `export interface Query {\n\tvalues: Array<${expression}>;\n}\n`
    );
  });
}

test("nullable custom scalar expressions preserve their whole type", (t) => {
  const result = pluckTypes(
    "type Query { callback: Callback required: Callback! items: [Callback]! value: Value }",
    {
      scalars: {
        Callback: "() => string",
        Value: "string extends string ? string : number",
      },
    }
  );
  t.is(
    result,
    "export interface Query {\n\tcallback: (() => string) | null;\n\trequired: () => string;\n\titems: Array<(() => string) | null>;\n\tvalue: (string extends string ? string : number) | null;\n}\n"
  );
});

test("input interfaces describe field types without omission or defaults", (t) => {
  const result = pluckTypes(
    'input Preferences { label: String enabled: Boolean! = true mode: String = "auto" }'
  );
  t.is(
    result,
    "export interface Preferences {\n\tlabel: string | null;\n\tenabled: boolean;\n\tmode: string | null;\n}\n"
  );
});

test("accepts whitespace between a type directive marker and its name", (t) => {
  const output = pluckTypes(`
    type Query @
      marker {
      value: String!
    }
  `);

  t.true(output.includes("export interface Query"));
  t.true(output.includes("value: string;"));
});
